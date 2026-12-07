import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

const styled = (Tag: React.ElementType, className: string) => ({ node: _node, ...p }: { node?: unknown }) => <Tag className={className} {...p} />;
// Raw HTML is never rendered and images are dropped: a ticket is read by people who did not write it.
const md: Components = {
  p: styled("p", "my-2 whitespace-pre-wrap first:mt-0 last:mb-0"),
  ul: styled("ul", "my-2 list-disc space-y-1 pl-5"),
  ol: styled("ol", "my-2 list-decimal space-y-1 pl-5"),
  h1: styled("p", "my-2 font-semibold"), h2: styled("p", "my-2 font-semibold"), h3: styled("p", "my-2 font-semibold"), h4: styled("p", "my-2 font-semibold"),
  blockquote: styled("blockquote", "my-2 border-l-2 pl-3 text-muted-foreground"),
  a: ({ node: _node, ...p }) => <a {...p} target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-2" />,
  code: styled("code", "rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]"),
  pre: styled("pre", "my-2 overflow-x-auto rounded-lg border bg-muted/60 p-3 font-mono text-xs leading-relaxed [&_code]:bg-transparent [&_code]:p-0"),
  table: ({ node: _node, ...p }) => <div className="my-2 overflow-x-auto rounded-lg border"><table className="w-full text-xs" {...p} /></div>,
  th: styled("th", "px-2.5 py-1.5 text-left font-medium"),
  td: styled("td", "border-t px-2.5 py-1.5"),
  img: () => null,
};

/** A ticket message: bold, code, lists and links; plain text still keeps its line breaks. */
export function TicketMarkdown({ children }: { children: string }) {
  return <div className="text-sm leading-relaxed [overflow-wrap:anywhere]"><Markdown remarkPlugins={[remarkGfm]} components={md}>{children}</Markdown></div>;
}
