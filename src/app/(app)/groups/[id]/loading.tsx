export default function ChannelLoading() {
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_18rem]" aria-busy="true" aria-label="Loading channel">
      <div className="grid gap-4">
        <div className="skeleton h-8 w-1/2" />
        <div className="skeleton h-24 w-full" />
        <div className="skeleton h-80 w-full" />
      </div>
      <div className="skeleton h-64 w-full" />
    </div>
  );
}
