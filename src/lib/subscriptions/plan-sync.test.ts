import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { Timestamp, getFirestore } from "firebase-admin/firestore";
import { deleteApp, initializeApp } from "firebase-admin/app";
import { syncPlanSubscriptions } from "./plan-sync";

const app = initializeApp({ projectId: "demo-tgsoft-plan-sync-test" });
const db = getFirestore(app);

after(async () => {
  await deleteApp(app);
});

test("plan synchronization updates snapshots and history idempotently", async () => {
  const planId = "plan-3";
  const planVersion = 2;
  const revisionId = `revision-${randomUUID()}`;
  const ownerUid = `owner-${randomUUID()}`;
  const shopId = `shop-${randomUUID()}`;
  const planSnapshot = {
    name: "Updated plan",
    description: "Updated plan description",
    priceAmount: 25,
    currencyCode: "USD",
    durationDays: 30,
    active: true,
    features: ["Feature"],
    limits: {
      employees: 4,
      products: 20,
      monthlyInvoices: 100,
      storage: null,
    },
  };
  const planRef = db.collection("super_admin_subscription_plans").doc(planId);
  const subscriptionRef = db.collection("subscriptions").doc(ownerUid);

  await db.collection("business_owners").doc(ownerUid).set({ uid: ownerUid, shopId });
  await subscriptionRef.set({
    ownerUid,
    shopId,
    planId,
    planSnapshot: {
      id: planId,
      ...planSnapshot,
      limits: { ...planSnapshot.limits, employees: 2 },
    },
    planSnapshotVersion: 1,
    status: "active",
    expiresAt: Timestamp.fromDate(new Date("2027-01-01T00:00:00Z")),
    version: 3,
    paymentReference: "preserve-this",
  });
  await planRef.set({
    version: planVersion,
    latestRevisionId: revisionId,
    subscriptionSync: { version: planVersion, status: "pending" },
  });
  await planRef.collection("revisions").doc(revisionId).set({
    version: planVersion,
    planSnapshot,
    recordedByUid: "super-admin-test",
    subscriptionSync: { version: planVersion, status: "pending" },
  });

  try {
    await syncPlanSubscriptions(db, planId, planVersion, revisionId);
    const saved = await subscriptionRef.get();
    assert.equal(saved.get("planSnapshotVersion"), planVersion);
    assert.equal(saved.get("version"), 4);
    assert.equal(saved.get("paymentReference"), "preserve-this");
    assert.equal(saved.get("planSnapshot.limits.employees"), 4);

    const history = await db.collection("subscription_history")
      .where("ownerUid", "==", ownerUid)
      .get();
    assert.equal(history.size, 1);
    assert.equal(history.docs[0].get("action"), "plan_configuration_updated");

    await syncPlanSubscriptions(db, planId, planVersion, revisionId);
    assert.equal(
      (await db.collection("subscription_history").where("ownerUid", "==", ownerUid).get()).size,
      1,
    );
    assert.equal((await planRef.get()).get("subscriptionSync.status"), "complete");
  } finally {
    await db.recursiveDelete(subscriptionRef);
    await db.recursiveDelete(db.collection("business_owners").doc(ownerUid));
    await db.recursiveDelete(planRef);
    const history = await db.collection("subscription_history")
      .where("ownerUid", "==", ownerUid)
      .get();
    await Promise.all(history.docs.map((document) => document.ref.delete()));
  }
});
