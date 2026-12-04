import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { deleteApp, initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { readDashboardHistoryDocuments } from "./history-query";

const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST;

if (!emulatorHost) {
  test("dashboard history pagination uses a valid Firestore order (requires Firestore Emulator)", {
    skip: "FIRESTORE_EMULATOR_HOST is not configured.",
  }, () => {});
} else {
  const app = initializeApp({ projectId: "demo-tgsoft" }, `dashboard-query-test-${randomUUID()}`);
  const db = getFirestore(app);
  const history = db.collection("subscription_history");
  const prefix = `dashboard-query-${randomUUID()}`;
  const start = new Date("2030-01-01T00:00:00.000Z");
  const expectedIds = Array.from({ length: 501 }, (_, index) =>
    `${prefix}-${String(index).padStart(3, "0")}`,
  );

  after(async () => {
    for (let offset = 0; offset < expectedIds.length; offset += 500) {
      const batch = db.batch();
      for (const id of expectedIds.slice(offset, offset + 500)) {
        batch.delete(history.doc(id));
      }
      await batch.commit();
    }
    await deleteApp(app);
  });

  test("dashboard history range query paginates by timestamp and document ID", async () => {
    for (let offset = 0; offset < expectedIds.length; offset += 500) {
      const batch = db.batch();
      for (const [index, id] of expectedIds.slice(offset, offset + 500).entries()) {
        const absoluteIndex = offset + index;
        batch.set(history.doc(id), {
          timestamp: Timestamp.fromDate(new Date(start.getTime() + absoluteIndex * 1000)),
          action: "test",
        });
      }
      await batch.commit();
    }

    const records = await readDashboardHistoryDocuments(
      history
        .where("timestamp", ">=", Timestamp.fromDate(start))
        .where("timestamp", "<", Timestamp.fromDate(new Date(start.getTime() + 501_000)))
        .select("action", "timestamp"),
    );

    assert.deepEqual(records.map((record) => record.id), expectedIds);
  });
}
