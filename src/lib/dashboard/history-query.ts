import {
  FieldPath,
  type DocumentData,
  type Query,
  type QueryDocumentSnapshot,
} from "firebase-admin/firestore";

const MAX_DASHBOARD_RECORDS = 10_000;
const PAGE_SIZE = 500;

export async function readDashboardHistoryDocuments(
  query: Query<DocumentData>,
): Promise<QueryDocumentSnapshot<DocumentData>[]> {
  const documents: QueryDocumentSnapshot<DocumentData>[] = [];
  let pageQuery = query.orderBy("timestamp")
    .orderBy(FieldPath.documentId())
    .limit(PAGE_SIZE);

  while (true) {
    const page = await pageQuery.get();
    documents.push(...page.docs);
    if (documents.length > MAX_DASHBOARD_RECORDS) {
      throw new Error(
        `Subscription activity exceeds the supported ${MAX_DASHBOARD_RECORDS} dashboard records.`,
      );
    }
    if (page.size < PAGE_SIZE) return documents;
    pageQuery = query.orderBy("timestamp")
      .orderBy(FieldPath.documentId())
      .startAfter(page.docs[page.docs.length - 1])
      .limit(PAGE_SIZE);
  }
}
