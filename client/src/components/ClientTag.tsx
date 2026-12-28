import { cn } from "@/lib/utils";

// Each client keeps one colour everywhere, so two tasks with the same title are told apart at a glance
const COLOURS = [
  "bg-blue-600", "bg-emerald-600", "bg-violet-600", "bg-amber-600",
  "bg-rose-600", "bg-cyan-700", "bg-fuchsia-600", "bg-lime-700",
];

const colourOf = (id: string) => COLOURS[Array.from(id).reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 0) % COLOURS.length];

/** Who a story is for. Goes above the title wherever a story is listed. */
export function ClientTag({ id, name, className }: { id: string; name: string; className?: string }) {
  const initial = name.replace(/^Lead:\s*/, "").charAt(0).toUpperCase();
  return (
    <span className={cn("flex items-center gap-1.5 min-w-0 text-sm font-semibold text-foreground", className)} title={name} data-testid="client-tag">
      <span aria-hidden="true" className={cn("inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-[11px] font-bold text-white", colourOf(id))}>
        {initial}
      </span>
      <span className="truncate">{name}</span>
    </span>
  );
}
