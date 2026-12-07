/** Shown while a platform page reads its data; the health checks alone can take up to two seconds. */
export default function PlatformLoading() {
  return (
    <div aria-busy="true" aria-label="Loading" className="grid gap-5">
      <div className="-mx-8 -mt-6 mb-2 h-[72px] border-b bg-card" />
      <div className="grid grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((i) => <div key={i} className="h-[118px] animate-pulse rounded-xl border bg-card" />)}
      </div>
      <div className="h-[300px] animate-pulse rounded-xl border bg-card" />
    </div>
  );
}
