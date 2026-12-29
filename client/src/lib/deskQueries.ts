import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { DeskLeadRow, DeskActivityRow, ParsedLead } from "@shared/leadDesk";

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  const r = await fetch(url, { method, credentials: "include", headers: body === undefined ? undefined : { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await r.json().catch(() => null);
  if (!r.ok) { const e: any = new Error(data?.error || "Request failed"); e.existingId = data?.existingId; throw e; }
  return r.status === 204 ? (null as T) : (data as T);
}

/** A lead as the desk shows it (dates arrive as text). */
export type DeskLead = DeskLeadRow & {
  phoneKey: string; altPhone: string | null; email: string | null; company: string | null; campaign: string | null; formAnswers: string | null;
  createdAt: string; createdBy?: string | null; // the day it first went into the CRM, and who put it in: neither ever changes
  assignedAt?: string | null; connectedCount: number; nextAction: string | null; wonAt: string | null; updatedAt: string;
  demoAt: string | null; demoById: string | null; demoByName: string | null; demoEventLink: string | null; nextStep: string | null; attemptsSinceConnect: number; demoConfirmedAt?: string | null;
};
export type DeskActivity = DeskActivityRow & { id: string; note: string | null; temperatureAfter: string | null; nextFollowUpAt: string | null; source: string; demoAt?: string | null; nextStep?: string | null };

export function useDeskLeads(enabled = true) {
  return useQuery<DeskLead[]>({ queryKey: ["desk", "leads"], queryFn: () => call("GET", "/api/desk/leads"), enabled, staleTime: 15_000, refetchInterval: 30_000 });
}
export function useDeskLead(id: string | null | undefined) {
  return useQuery<{ lead: DeskLead; activities: DeskActivity[] }>({ queryKey: ["desk", "lead", id], queryFn: () => call("GET", `/api/desk/leads/${id}`), enabled: !!id });
}
export function useDeskActivity(from: string, to: string, enabled = true) {
  return useQuery<(DeskActivity & { leadName: string })[]>({ queryKey: ["desk", "activity", from, to], queryFn: () => call("GET", `/api/desk/activity?from=${from}&to=${to}`), enabled, staleTime: 10_000, refetchInterval: 20_000 });
}
export function useDeskImports(enabled = true) {
  return useQuery<any[]>({ queryKey: ["desk", "imports"], queryFn: () => call("GET", "/api/desk/imports"), enabled });
}

const useInvalidate = () => { const qc = useQueryClient(); return () => qc.invalidateQueries({ queryKey: ["desk"] }); };

export function useLogActivity(leadId: string) {
  const qc = useQueryClient();
  // The saved entry comes back in the answer: put it straight into the screens instead of downloading every lead again (each trip to the database is slow from here)
  return useMutation({
    mutationFn: (body: Record<string, unknown>) => call<{ lead: DeskLead; activity: DeskActivity; calendar?: { status: string; message?: string } }>("POST", `/api/desk/leads/${leadId}/activity`, body),
    onSuccess: ({ lead, activity }) => {
      qc.setQueryData<DeskLead[]>(["desk", "leads"], (old) => (Array.isArray(old) ? old.map((l) => (l.id === lead.id ? { ...l, ...lead } : l)) : old));
      qc.setQueryData<{ lead: DeskLead; activities: DeskActivity[] }>(["desk", "lead", leadId], (old) => (old ? { lead: { ...old.lead, ...lead }, activities: [activity, ...(old.activities ?? [])] } : old));
      qc.invalidateQueries({ queryKey: ["desk"], refetchType: "none" });
    },
  });
}
export function useUndoActivity(leadId: string) {
  const done = useInvalidate();
  return useMutation({ mutationFn: () => call<{ lead: DeskLead; calendar?: { status: string; message?: string } }>("POST", `/api/desk/leads/${leadId}/undo`, {}), onSuccess: done });
}
export function useCreateDeskLead() {
  const done = useInvalidate();
  return useMutation({ mutationFn: (body: Record<string, unknown>) => call<DeskLead>("POST", "/api/desk/leads", body), onSuccess: done });
}
export function useUpdateDeskLead(leadId: string) {
  const done = useInvalidate();
  return useMutation({ mutationFn: (body: Record<string, unknown>) => call<DeskLead>("PATCH", `/api/desk/leads/${leadId}`, body), onSuccess: done });
}
export function useCalendarStatus(enabled = true) {
  return useQuery<{ connected: boolean }>({ queryKey: ["desk", "calendar"], queryFn: () => call("GET", "/api/desk/calendar"), enabled, staleTime: 300_000 });
}
export function useAssignLeads() {
  const done = useInvalidate();
  return useMutation({ mutationFn: (v: { ids: string[]; ownerId?: string | null; ownerIds?: string[]; counts?: number[] }) => call<{ changed: number; per?: { ownerId: string; count: number }[] }>("POST", "/api/desk/assign", v), onSuccess: done });
}
export function useDeleteDeskLead() {
  const done = useInvalidate();
  return useMutation({ mutationFn: (id: string) => call("DELETE", `/api/desk/leads/${id}`), onSuccess: done });
}
export type ImportResult = { rows: number; added: number; duplicates: number; skipped: number; dryRun?: boolean; report?: { row: number; result: string; name: string }[] };
export function useImportDeskLeads() {
  const done = useInvalidate();
  return useMutation({
    mutationFn: (v: { leads: ParsedLead[]; fileName?: string; mode: "file" | "paste"; dryRun: boolean }) => call<ImportResult>("POST", "/api/desk/import", v),
    onSuccess: (_d, v) => { if (!v.dryRun) done(); },
  });
}

export type BinLead = DeskLead & { deletedAt: string; deletedByName: string | null };
export function useDeskBin(enabled = true) {
  return useQuery<BinLead[]>({ queryKey: ["desk", "bin"], queryFn: () => call("GET", "/api/desk/bin"), enabled });
}
export function useTrashLeads() {
  const done = useInvalidate();
  return useMutation({ mutationFn: (ids: string[]) => call<{ moved: number }>("POST", "/api/desk/trash", { ids }), onSuccess: done });
}
export function useRestoreLeads() {
  const done = useInvalidate();
  return useMutation({ mutationFn: (ids: string[]) => call<{ restored: number }>("POST", "/api/desk/restore", { ids }), onSuccess: done });
}
export function usePurgeLeads() {
  const done = useInvalidate();
  return useMutation({ mutationFn: (ids: string[]) => call<{ removed: number }>("POST", "/api/desk/purge", { ids }), onSuccess: done });
}
export function useConfirmDemo() {
  const done = useInvalidate();
  return useMutation({ mutationFn: (v: { id: string; confirmed: boolean }) => call<DeskLead>("POST", `/api/desk/leads/${v.id}/demo-confirm`, { confirmed: v.confirmed }), onSuccess: done });
}
