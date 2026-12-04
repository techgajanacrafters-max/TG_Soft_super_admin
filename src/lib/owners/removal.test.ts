import assert from "node:assert/strict";
import { test } from "node:test";
import { OwnerReferenceDeletionError } from "./removal";

test("owner removal preserves the numeric Firestore permission-denied code", () => {
  const firestoreError = Object.assign(new Error("Permission denied"), {
    code: 7,
  });
  const error = new OwnerReferenceDeletionError(
    "shops/owner-shop",
    firestoreError,
  );

  assert.equal(error.firestoreCode, 7);
  assert.equal(error.firestoreError, firestoreError);
});

test("owner removal normalizes string Firestore permission-denied codes", () => {
  const error = new OwnerReferenceDeletionError(
    "shops/owner-shop",
    Object.assign(new Error("Permission denied"), {
      code: "PERMISSION_DENIED",
    }),
  );

  assert.equal(error.firestoreCode, "permission-denied");
});

test("owner removal extracts permission-denied from message or cause", () => {
  const bulkWriterError = new Error("1 delete failed. The last delete failed with: 7 PERMISSION_DENIED: Missing or insufficient permissions.");
  const error = new OwnerReferenceDeletionError(
    "products/bTzfQHKYqbV4WVQ60z3j",
    bulkWriterError,
  );

  assert.equal(error.firestoreCode, 7);

  const nestedError = new Error("Delete failed");
  (nestedError as unknown as { cause: { code: number } }).cause = { code: 7 };
  const errorWithCause = new OwnerReferenceDeletionError(
    "products/bTzfQHKYqbV4WVQ60z3j",
    nestedError,
  );
  assert.equal(errorWithCause.firestoreCode, 7);
});
