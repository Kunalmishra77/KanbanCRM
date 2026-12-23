import { useMemo, useState } from "react";
import { RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { fmtWhen } from "@/lib/deskFormat";
import { useDeskBin, useRestoreLeads, usePurgeLeads } from "@/lib/deskQueries";

/** The Bin: deleted leads wait here. Restore brings them back with their whole history; only a founder can remove them for good. */
export function DeskBin({ canPurge }: { canPurge: boolean }) {
  const { toast } = useToast();
  const { data: bin = [], isLoading } = useDeskBin(true);
  const restore = useRestoreLeads();
  const purge = usePurgeLeads();
  const [sel, setSel] = useState<Set<string>>(new Set());
  const ids = useMemo(() => Array.from(sel), [sel]);
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allOn = bin.length > 0 && bin.every((l) => sel.has(l.id));
  const fail = (e: Error) => toast({ title: "Could not do that", description: e.message, variant: "destructive" });
  const doRestore = (list: string[]) => restore.mutate(list, { onSuccess: ({ restored }) => { toast({ title: `${restored} lead${restored === 1 ? "" : "s"} restored` }); setSel(new Set()); }, onError: fail });
  const doPurge = () => { if (!window.confirm(`Delete ${ids.length} lead${ids.length === 1 ? "" : "s"} for good, with their whole history? This cannot be undone.`)) return; purge.mutate(ids, { onSuccess: ({ removed }) => { toast({ title: `${removed} removed for good` }); setSel(new Set()); }, onError: fail }); };

  if (isLoading) return <p className="text-sm text-muted-foreground py-6 text-center">Opening the Bin…</p>;
  return (
    <div className="space-y-3" data-testid="desk-bin">
      <p className="text-sm text-muted-foreground">Deleted leads stay here, with their whole history, until a founder empties the Bin. Nothing is lost by deleting.</p>
      {bin.length === 0 ? <p className="rounded-xl border p-8 text-center text-muted-foreground" data-testid="bin-empty">The Bin is empty.</p> : (
        <>
          <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-background/95 p-2.5" data-testid="bin-bar">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5 accent-[hsl(var(--primary))]" checked={allOn} onChange={() => setSel(allOn ? new Set() : new Set(bin.map((l) => l.id)))} data-testid="bin-all" />{sel.size ? `${sel.size} selected` : "Select all"}</label>
            <Button className="min-h-[40px] gap-1.5" disabled={!sel.size || restore.isPending} onClick={() => doRestore(ids)} data-testid="bin-restore"><RotateCcw className="h-4 w-4" />Restore</Button>
            {canPurge && <Button variant="outline" className="min-h-[40px] gap-1.5 text-red-600" disabled={!sel.size || purge.isPending} onClick={doPurge} data-testid="bin-purge"><Trash2 className="h-4 w-4" />Delete for good</Button>}
          </div>
          <ul className="grid gap-2" data-testid="bin-list">
            {bin.map((l) => (
              <li key={l.id} className="flex items-center gap-3 rounded-xl border bg-white/70 dark:bg-white/[0.05] p-3" data-testid={`bin-row-${l.id}`}>
                <input type="checkbox" className="h-5 w-5 shrink-0 accent-[hsl(var(--primary))]" checked={sel.has(l.id)} onChange={() => toggle(l.id)} aria-label={`Select ${l.name}`} />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold truncate">{l.name}</p>
                  <p className="text-xs text-muted-foreground truncate">{l.phone} · {l.status} · was with {l.ownerName || "nobody"}</p>
                  <p className="text-xs text-muted-foreground">Deleted {fmtWhen(l.deletedAt)}{l.deletedByName ? ` by ${l.deletedByName}` : ""}</p>
                </div>
                <Button size="sm" variant="outline" className="min-h-[40px]" onClick={() => doRestore([l.id])} disabled={restore.isPending} data-testid={`bin-restore-${l.id}`}>Restore</Button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
