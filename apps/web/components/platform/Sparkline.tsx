/** A month's daily values as a small line. Grey and flat when nothing was spent. */
export function Sparkline({ values, label, width: W = 72, height: H = 22, fluid = false }: { values: number[]; label: string; width?: number; height?: number; /** Stretch to the container's width; the drawing width then only sets the line's proportions. */ fluid?: boolean }) {
  const max = Math.max(...values, 0);
  const x = (i: number) => (values.length > 1 ? 1 + (i * (W - 2)) / (values.length - 1) : W / 2);
  const points = values.map((v, i) => `${x(i).toFixed(1)},${(max ? H - 2 - (v / max) * (H - 4) : H - 2).toFixed(1)}`).join(" ");
  return (
    <svg role="img" aria-label={label} width={fluid ? "100%" : W} height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio={fluid ? "none" : undefined} fill="none" className={max ? "text-primary" : "text-slate-300"}>
      <polyline points={points} stroke="currentColor" strokeWidth={1.6} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
