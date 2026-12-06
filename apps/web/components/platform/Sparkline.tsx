const W = 72;
const H = 22;

/** A month's daily values as a small line. Grey and flat when nothing was spent. */
export function Sparkline({ values, label }: { values: number[]; label: string }) {
  const max = Math.max(...values, 0);
  const x = (i: number) => (values.length > 1 ? 1 + (i * (W - 2)) / (values.length - 1) : W / 2);
  const points = values.map((v, i) => `${x(i).toFixed(1)},${(max ? H - 2 - (v / max) * (H - 4) : H - 2).toFixed(1)}`).join(" ");
  return (
    <svg role="img" aria-label={label} width={W} height={H} viewBox={`0 0 ${W} ${H}`} fill="none" className={max ? "text-primary" : "text-slate-300"}>
      <polyline points={points} stroke="currentColor" strokeWidth={1.6} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
