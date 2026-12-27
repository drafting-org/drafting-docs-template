export default function AdminLoading() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading view"
      className="flex w-full flex-col gap-6 pb-8"
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-2">
          <div className="motion-skeleton h-7 w-48 rounded-lg" />
          <div className="motion-skeleton h-4 w-80 max-w-full rounded-md" />
        </div>
        <div className="motion-skeleton h-9 w-28 rounded-lg" />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="motion-skeleton h-24 rounded-[14px]" />
        <div className="motion-skeleton h-24 rounded-[14px]" />
        <div className="motion-skeleton h-24 rounded-[14px]" />
        <div className="motion-skeleton h-24 rounded-[14px]" />
      </div>

      <div className="motion-skeleton h-80 w-full rounded-[14px]" />
    </div>
  );
}
