import { OwnerProfileClient } from "@/components/admin/OwnerProfileClient";

export default async function OwnerProfilePage({
  params,
}: {
  params: Promise<{ uid: string }>;
}) {
  const { uid } = await params;
  return <OwnerProfileClient uid={uid} />;
}
