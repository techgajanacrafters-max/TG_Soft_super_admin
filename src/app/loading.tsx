import { Loading } from "@/components/ui/Loading";

export default function ApplicationLoading() {
  return (
    <div className="flex min-h-svh items-center justify-center" aria-busy="true">
      <Loading label="Loading application" />
    </div>
  );
}
