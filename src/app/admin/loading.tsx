import { Loading } from "@/components/ui/Loading";

export default function AdminLoading() {
  return (
    <div className="flex min-h-[calc(100svh-76px)] items-center justify-center" aria-busy="true">
      <Loading label="Loading admin page" />
    </div>
  );
}
