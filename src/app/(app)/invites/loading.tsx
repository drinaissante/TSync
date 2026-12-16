import { ListPageSkeleton } from "@/components/ui/skeletons";

export default function Loading() {
  return (
    <div className="grid gap-6" aria-busy="true" aria-label="Loading invite links">
      <div className="grid gap-2">
        <div className="skeleton h-8 w-52" />
        <div className="skeleton h-4 w-80 max-w-full" />
      </div>
      <ListPageSkeleton rows={3} />
    </div>
  );
}
