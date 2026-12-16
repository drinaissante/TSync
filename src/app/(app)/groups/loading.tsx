import { ListPageSkeleton } from "@/components/ui/skeletons";

export default function Loading() {
  return (
    <div className="grid gap-6" aria-busy="true" aria-label="Loading channels">
      <div className="grid gap-2">
        <div className="skeleton h-8 w-40" />
        <div className="skeleton h-4 w-64" />
      </div>
      <ListPageSkeleton rows={4} />
    </div>
  );
}
