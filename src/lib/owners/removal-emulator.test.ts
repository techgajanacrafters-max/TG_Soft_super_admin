import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { deleteApp, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import {
  OwnerAccessConflictError,
  updateOwnerAccess,
} from "./access";
import {
  findOwnerDocumentReferences,
  recursivelyDeleteOwnerReferences,
} from "./removal";
import {
  deleteOwnerAuthentication,
  disableOwnerAuthentication,
} from "./removal-auth";
import { OWNER_COLLECTION } from "./schema";

const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST;
const authEmulatorHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;

if (!emulatorHost) {
  test("owner removal preserves other shops (requires Firestore Emulator)", {
    skip: "FIRESTORE_EMULATOR_HOST is not configured.",
  }, () => {});
} else {
  const app = initializeApp(
    { projectId: "demo-tgsoft" },
    `owner-removal-test-${randomUUID()}`,
  );
  const db = getFirestore(app);
  const ownerUid = `owner-${randomUUID()}`;
  const ownerShopId = `shop-${randomUUID()}`;
  const otherUid = `owner-${randomUUID()}`;
  const otherShopId = `shop-${randomUUID()}`;
  const attemptedPinId = createHash("sha256")
    .update(`${ownerUid}\u0000${ownerShopId}`)
    .digest("hex");
  const shopHash = createHash("sha256").update(ownerShopId, "utf8").digest("hex");
  const ownerRef = db.collection(OWNER_COLLECTION).doc(ownerUid);

  after(async () => {
    await db.recursiveDelete(ownerRef);
    await db.recursiveDelete(db.collection(OWNER_COLLECTION).doc(otherUid));
    await deleteApp(app);
  });

  test("owner removal preserves other shops and deletes owner subcollections", async () => {
    const ownerDocuments = [
      [OWNER_COLLECTION, ownerUid, { uid: ownerUid, shopId: ownerShopId }],
      ["subscriptions", ownerUid, { ownerUid, shopId: ownerShopId }],
      ["employees", `employee-${ownerUid}`, { adminId: ownerUid, shopId: ownerShopId }],
      ["products", `product-${ownerUid}`, { shopId: ownerShopId }],
      ["invoices", `invoice-${ownerUid}`, { shopId: ownerShopId }],
      ["bills", `bill-${ownerUid}`, { shopId: ownerShopId }],
      ["purchase_invoices", `purchase-${ownerUid}`, { shopId: ownerShopId }],
      ["attendance_records", `attendance-${ownerUid}`, { adminId: ownerUid, shopId: ownerShopId }],
      ["attendance_active", `active-${ownerUid}`, { adminId: ownerUid, shopId: ownerShopId }],
      ["subscription_history", `history-${ownerUid}`, { ownerUid, shopId: ownerShopId }],
      ["subscription_resource_archives", `${ownerShopId}-product-item`, { shopId: ownerShopId }],
      ["admin_pin_attempts", attemptedPinId, { attempts: 2 }],
      ["admin_pin_secrets", ownerShopId, { version: 2 }],
      ["employee_usage_counters", shopHash, { productCount: 1 }],
      ["resource_usage_counters", shopHash, { productCount: 1 }],
    ] as const;
    const otherDocuments = [
      [OWNER_COLLECTION, otherUid, { uid: otherUid, shopId: otherShopId }],
      ["subscriptions", otherUid, { ownerUid: otherUid, shopId: otherShopId }],
      ["employees", `employee-${otherUid}`, { adminId: otherUid, shopId: otherShopId }],
      ["products", `product-${otherUid}`, { shopId: otherShopId }],
      ["invoices", `invoice-${otherUid}`, { shopId: otherShopId }],
    ] as const;

    try {
      const batch = db.batch();
      for (const [collection, id, data] of [...ownerDocuments, ...otherDocuments]) {
        batch.set(db.collection(collection).doc(id), data);
      }
      batch.set(
        db.collection("shops").doc(ownerShopId).collection("product_identity_keys").doc("key"),
        { shopId: ownerShopId, productId: `product-${ownerUid}` },
      );
      batch.set(ownerRef.collection("owner_settings").doc("private"), { enabled: true });
      await batch.commit();

      const references = await findOwnerDocumentReferences(db, ownerUid, ownerShopId);
      assert(references.some((reference) => reference.path === `shops/${ownerShopId}`));
      assert(references.some((reference) => reference.path === `admin_pin_attempts/${attemptedPinId}`));
      await recursivelyDeleteOwnerReferences(db, references, ownerUid);
      await db.recursiveDelete(ownerRef);

      assert.equal((await ownerRef.get()).exists, false);
      assert.equal((await db.collection("shops").doc(ownerShopId).get()).exists, false);
      assert.equal((await db.collection("admin_pin_attempts").doc(attemptedPinId).get()).exists, false);
      assert.equal((await db.collection("products").doc(`product-${otherUid}`).get()).exists, true);
      assert.equal((await db.collection("employees").doc(`employee-${otherUid}`).get()).exists, true);
      assert.equal((await db.collection(OWNER_COLLECTION).doc(otherUid).get()).exists, true);
      assert.equal((await findOwnerDocumentReferences(db, ownerUid, ownerShopId)).length, 0);
    } finally {
      for (const [collection, id] of [...ownerDocuments, ...otherDocuments]) {
        await db.recursiveDelete(db.collection(collection).doc(id));
      }
      await db.recursiveDelete(db.collection("shops").doc(ownerShopId));
    }
  });

  test("deactivate, activate, and remove affect only the selected owner", {
    skip: !authEmulatorHost
      ? "FIREBASE_AUTH_EMULATOR_HOST is not configured."
      : false,
  }, async () => {
    const auth = getAuth(app);
    const uid = `owner-${randomUUID()}`;
    const shopId = `shop-${randomUUID()}`;
    const ownerRef = db.collection(OWNER_COLLECTION).doc(uid);
    const subscriptionRef = db.collection("subscriptions").doc(uid);
    const productRef = db.collection("products").doc(`product-${uid}`);
    const employeeRef = db.collection("employees").doc(`employee-${uid}`);
    await auth.createUser({
      uid,
      email: `${uid}@example.test`,
      password: randomUUID(),
    });

    try {
      await ownerRef.set({
        uid,
        shopId,
        ownerName: "Lifecycle Owner",
        businessName: "Lifecycle Shop",
        email: `${uid}@example.test`,
        mobileNumber: "+12345678901",
        address: "Test address",
        createdAt: Timestamp.now(),
        accountStatus: "active",
      });
      await subscriptionRef.set({
        ownerUid: uid,
        shopId,
        status: "active",
        expiresAt: Timestamp.fromDate(new Date(Date.now() + 30 * 86_400_000)),
        planId: "test-plan",
      });
      await productRef.set({ shopId, name: "Preserved product" });
      await employeeRef.set({ adminId: uid, shopId, name: "Preserved employee" });
      const ownerDetailsBefore = (await ownerRef.get()).data();
      const subscriptionBefore = (await subscriptionRef.get()).data();
      const productBefore = (await productRef.get()).data();
      const employeeBefore = (await employeeRef.get()).data();

      const inactiveOwner = await updateOwnerAccess(db, auth, uid, "super-admin", "deactivate");
      assert.equal(inactiveOwner.accountStatus, "inactive");
      assert.equal((await auth.getUser(uid)).disabled, true);
      const inactiveOwnerData = (await ownerRef.get()).data();
      assert.equal(inactiveOwnerData?.accessHoldReason, "admin_deactivated");
      for (const field of ["ownerName", "businessName", "email", "mobileNumber", "address", "shopId"]) {
        assert.equal(inactiveOwnerData?.[field], ownerDetailsBefore?.[field]);
      }
      assert.deepEqual((await subscriptionRef.get()).data(), subscriptionBefore);
      assert.deepEqual((await productRef.get()).data(), productBefore);
      assert.deepEqual((await employeeRef.get()).data(), employeeBefore);

      const activeOwner = await updateOwnerAccess(db, auth, uid, "super-admin", "activate");
      assert.equal(activeOwner.accountStatus, "active");
      assert.equal((await auth.getUser(uid)).disabled, false);
      assert.equal((await ownerRef.get()).get("accessHoldReason"), undefined);
      assert.deepEqual((await subscriptionRef.get()).data(), subscriptionBefore);
      assert.deepEqual((await productRef.get()).data(), productBefore);
      assert.deepEqual((await employeeRef.get()).data(), employeeBefore);

      await db.collection("owner_removal_jobs").doc(uid).set({ ownerUid: uid, shopId });
      await assert.rejects(
        updateOwnerAccess(db, auth, uid, "super-admin", "deactivate"),
        OwnerAccessConflictError,
      );
      assert.equal((await auth.getUser(uid)).disabled, false);
      await db.collection("owner_removal_jobs").doc(uid).delete();

      await auth.updateUser(uid, { disabled: true });
      await subscriptionRef.update({ ownerUid: "another-owner" });
      await assert.rejects(
        updateOwnerAccess(db, auth, uid, "super-admin", "activate"),
        OwnerAccessConflictError,
      );
      assert.equal((await auth.getUser(uid)).disabled, true);

      await disableOwnerAuthentication(auth, uid);
      assert.equal((await auth.getUser(uid)).disabled, true);
      await deleteOwnerAuthentication(auth, uid);
      await assert.rejects(auth.getUser(uid), { code: "auth/user-not-found" });
    } finally {
      await auth.deleteUser(uid).catch((error: unknown) => {
        if (!isAuthUserMissing(error)) throw error;
      });
      await Promise.all([
        db.recursiveDelete(ownerRef),
        db.recursiveDelete(subscriptionRef),
        db.recursiveDelete(productRef),
        db.recursiveDelete(employeeRef),
      ]);
    }
  });
}

function isAuthUserMissing(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error &&
    error.code === "auth/user-not-found";
}
