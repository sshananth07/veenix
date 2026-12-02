import { formatDateTime, formatRelative } from "@veenix/shared";

/** "2 hours ago", with the exact Malaysian time on hover. */
export function RelativeTime({ value, className }: { value: Date | string; className?: string }) {
  return <time dateTime={new Date(value).toISOString()} title={formatDateTime(value)} className={className}>{formatRelative(value)}</time>;
}
