import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  assertOwnerReferenceIsIsolated,
  ownerReferenceMatches,
  OwnerRemovalConflictError,
} from "./removal-schema";

describe("owner removal ownership checks", () => {
  it("matches references to the selected UID or Shop ID only", () => {
    assert.equal(ownerReferenceMatches({ ownerUid: "owner-a" }, "owner-a", "shop-a"), true);
    assert.equal(ownerReferenceMatches({ shopId: "shop-a" }, "owner-a", "shop-a"), true);
    assert.equal(ownerReferenceMatches({ shopId: "shop-b" }, "owner-a", "shop-a"), false);
  });

  it("refuses a matched record whose owner identity or shop mapping conflicts", () => {
    assert.throws(
      () => assertOwnerReferenceIsIsolated(
        { ownerUid: "owner-b", shopId: "shop-a" },
        "owner-a",
        "shop-a",
      ),
      OwnerRemovalConflictError,
    );
    assert.throws(
      () => assertOwnerReferenceIsIsolated(
        { uid: "owner-a", shopId: "shop-b" },
        "owner-a",
        "shop-a",
      ),
      OwnerRemovalConflictError,
    );
  });
});
