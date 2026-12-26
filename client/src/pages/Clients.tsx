import { useClients, useDeleteClient, useStories, useConvertToLead } from "@/lib/queries";
import { useAuth, useIsFounder, useCanViewFinance, useCanManageTeam } from "@/lib/auth";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Plus, MoreHorizontal, Loader2, Trash2, Receipt, X, Pencil, ArrowRightLeft } from "lucide-react";
import { Link, useLocation, useSearch } from "wouter";
import { cn } from "@/lib/utils";
import { useState, useMemo } from "react";
import { computeProgress, type ProgressBreakdown } from "@shared/progress";
import { CreateClientModal } from "@/components/CreateClientModal";
import { EditClientModal } from "@/components/EditClientModal";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

type ClientData = {
  id: string;
  name: string;
  ownerId: string;
  industry: string;
  stage: string;
  averageProgress: string | number;
  progressBreakdown?: ProgressBreakdown;
  expectedRevenue: string | number;
  revenueTotal: string | number;
  createdAt: string;
  updatedAt: string;
  notes?: string | null;
  contactName?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  proposalFileName?: string | null;
  proposalFileData?: string | null;
};

function getClientProgress(client: ClientData, stories: any[]): ProgressBreakdown {
  if (client.progressBreakdown && typeof client.progressBreakdown.percent === "number") {
    return client.progressBreakdown;
  }
  const clientStories = stories.filter((s) => s.clientId === client.id);
  return computeProgress(clientStories);
}

function getHealthScore(client: ClientData, stories: any[]): { score: number; label: string; color: string } {
  const prog = getClientProgress(client, stories);
  const progressScore = prog.total > 0 ? (prog.percent / 100) * 40 : 20;

  const expected = Number(client.expectedRevenue || 0);
  const received = Number(client.revenueTotal || 0);
  const revenueScore = expected > 0 ? Math.min((received / expected) * 40, 40) : 20;

  const stageScore = client.stage === 'Hot' ? 20 : client.stage === 'Warm' ? 15 : client.stage === 'Cold' ? 8 : client.stage === 'Hold' ? 10 : 0;

  const total_score = Math.round(progressScore + revenueScore + stageScore);
  if (client.stage === 'Dropped') return { score: 0, label: 'Inactive', color: 'bg-muted text-muted-foreground' };
  if (client.stage === 'Hold') return { score: total_score, label: 'On Hold', color: 'bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300' };
  if (total_score >= 65) return { score: total_score, label: 'Healthy', color: 'bg-green-100 dark:bg-green-500/20 text-green-700 dark:text-green-300' };
  if (total_score >= 35) return { score: total_score, label: 'At Risk', color: 'bg-yellow-100 dark:bg-yellow-500/20 text-yellow-700 dark:text-yellow-300' };
  return { score: total_score, label: 'Critical', color: 'bg-red-100 dark:bg-red-500/20 text-red-700 dark:text-red-300' };
}

export default function Clients() {
  const { data: clients = [], isLoading } = useClients();
  const { data: stories = [] } = useStories();
  const { mutate: deleteClient } = useDeleteClient();
  const { mutate: convertToLead } = useConvertToLead();
  const canManageTeam = useCanManageTeam();
  const isFounder = useIsFounder();
  const canViewFinance = useCanViewFinance();
  const CLIENT_STAGES = ['Hot', 'Warm', 'Cold', 'Hold', 'Dropped'] as const;

  const [, setLocation] = useLocation();
  const searchString = useSearch();
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [clientToEdit, setClientToEdit] = useState<ClientData | null>(null);
  const [clientToDelete, setClientToDelete] = useState<string | null>(null);
  const [clientToConvert, setClientToConvert] = useState<string | null>(null);

  const activeTab = useMemo(() => {
    const params = new URLSearchParams(searchString);
    const st = params.get('stage');
    if (st && ['Hot', 'Warm', 'Cold', 'Hold', 'Dropped'].includes(st)) return st;
    return 'Hot';
  }, [searchString]);
  
  const filteredClients = useMemo(() => {
    return clients.filter((c: ClientData) => c.stage === activeTab);
  }, [clients, activeTab]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-[50vh]">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight">Clients</h1>
        </div>
        <div className="flex w-full sm:w-auto flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
          {(
            <Button
              className="w-full sm:w-auto gap-2"
              onClick={() => setIsCreateOpen(true)}
              data-testid="button-new-client"
            >
              <Plus className="h-4 w-4" />
              New Client
            </Button>
          )}
        </div>
      </div>

      {/* Tabs System */}
      <Tabs value={activeTab} onValueChange={(val) => setLocation(`/clients?stage=${val}`)} className="w-full space-y-6">
        <div className="flex items-center justify-between border-b pb-2">
          <TabsList className="h-auto max-w-full justify-start overflow-x-auto">
            {CLIENT_STAGES.map((s) => {
              const count = clients.filter((c: any) => c.stage === s).length;
              return (
                <TabsTrigger key={s} value={s} className="shrink-0 gap-1.5 px-2 sm:px-3 text-xs sm:text-sm font-medium">
                  {s}
                  <Badge variant="secondary" className="h-5 px-1.5 py-0 text-xs text-muted-foreground font-normal">
                    {count}
                  </Badge>
                </TabsTrigger>
              );
            })}
          </TabsList>
        </div>

        {CLIENT_STAGES.map((s) => (
          <TabsContent key={s} value={s} className="space-y-4 outline-none">
            {filteredClients.length === 0 ? (
              <div className="text-center py-16 rounded-xl border border-dashed">
                <p className="text-muted-foreground">No {s.toLowerCase()} clients found.</p>
              </div>
            ) : (
              // Container queries: the row follows the space left beside the sidebar, not the window
              <div className="@container flex flex-col gap-3 w-full">
                {filteredClients.map((client: ClientData) => {
                  const progress = getClientProgress(client, stories);
                  const health = getHealthScore(client, stories);
                  const seg = (n: number) => (progress.total > 0 ? `${(n / progress.total) * 100}%` : "0%");
                  const breakdownParts = [
                    progress.counts.done ? `${progress.counts.done} Done` : "",
                    progress.counts.review ? `${progress.counts.review} Review` : "",
                    progress.counts.inProgress ? `${progress.counts.inProgress} In Prog` : "",
                    progress.counts.blocked ? `${progress.counts.blocked} Blocked` : "",
                    progress.counts.todo ? `${progress.counts.todo} To Do` : "",
                  ].filter(Boolean);
                  return (
                    <div key={client.id} className="w-full">
                      <Card className="w-full shadow-none">
                        {/* Phone: name, revenue, progress, then badges and actions */}
                        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 p-4 @2xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] @2xl:gap-y-3 @5xl:grid-cols-[minmax(0,1.3fr)_10rem_minmax(0,1fr)_minmax(0,1fr)_auto]">

                          {/* Client Identity & Industry */}
                          <div className="col-span-2 min-w-0 @2xl:row-start-1 @5xl:col-span-1 @5xl:col-start-1">
                            <h3 className="font-semibold text-base text-foreground truncate">
                              <Link href={`/clients/${client.id}`} className="block truncate py-1 -my-1">{client.name}</Link>
                            </h3>
                            <p className="text-xs text-muted-foreground truncate">{client.industry}</p>
                          </div>

                          {/* Stage & Health Badges */}
                          <div className="col-start-1 flex flex-wrap items-center gap-2 @max-2xl:order-1 @2xl:col-start-3 @2xl:row-start-2 @2xl:justify-end @5xl:col-start-2 @5xl:row-start-1 @5xl:justify-start">
                            <Badge variant="outline" className={cn("border-0 text-xs px-2 py-0.5 rounded-full", health.color)}>
                              {health.label}
                            </Badge>
                            <Badge variant="outline" className={cn(
                              "border-0 text-xs px-2 py-0.5 rounded-full",
                              client.stage === 'Hot' ? "bg-red-500/10 text-red-600 dark:text-red-300" :
                              client.stage === 'Warm' ? "bg-orange-500/10 text-orange-600 dark:text-orange-300" :
                              client.stage === 'Dropped' ? "bg-gray-500/10 text-foreground/80" :
                              "bg-blue-500/10 text-blue-600 dark:text-blue-300"
                            )}>
                              {client.stage}
                            </Badge>
                          </div>

                          {/* Commercials Section (Collected vs Expected) */}
                          {canViewFinance && (
                            <div className="col-span-2 min-w-0 space-y-1 @2xl:col-span-1 @2xl:col-start-1 @2xl:row-start-2 @5xl:col-start-3 @5xl:row-start-1">
                              <div className="flex flex-wrap items-center justify-between gap-x-2 text-xs">
                                <span className="text-muted-foreground flex items-center gap-1">
                                  <Receipt className="h-3.5 w-3.5" />
                                  Revenue Collected
                                </span>
                                <span className="font-semibold tabular-nums">
                                  ₹{Number(client.revenueTotal).toLocaleString('en-IN')}
                                  {Number(client.expectedRevenue) > 0 && (
                                    <span className="text-muted-foreground font-normal"> / ₹{Number(client.expectedRevenue).toLocaleString('en-IN')}</span>
                                  )}
                                </span>
                              </div>
                              {Number(client.expectedRevenue) > 0 ? (
                                <div className="flex items-center gap-2">
                                  <div className="h-1.5 flex-1 bg-muted rounded-full overflow-hidden">
                                    <div
                                      className="h-full bg-green-500 transition-all duration-500"
                                      style={{ width: `${Math.min((Number(client.revenueTotal) / Number(client.expectedRevenue)) * 100, 100)}%` }}
                                    />
                                  </div>
                                  <span className="text-xs text-muted-foreground tabular-nums">
                                    {((Number(client.revenueTotal) / Number(client.expectedRevenue)) * 100).toFixed(0)}%
                                  </span>
                                </div>
                              ) : (
                                <div className="text-xs text-muted-foreground">No target set</div>
                              )}
                            </div>
                          )}

                          {/* Project Progress */}
                          <div className={cn(
                            "col-span-2 min-w-0 space-y-1 @2xl:row-start-2 @5xl:row-start-1",
                            canViewFinance ? "@2xl:col-span-1 @2xl:col-start-2 @5xl:col-start-4" : "@2xl:col-start-1 @5xl:col-start-3"
                          )} data-testid={`client-progress-${client.id}`}>
                            <div className="flex justify-between text-xs text-muted-foreground">
                              <span>Project Progress</span>
                              <span className={cn("font-semibold tabular-nums", progress.percent >= 80 ? "text-emerald-600 dark:text-emerald-400" : "text-foreground")}>
                                {progress.percent}%
                              </span>
                            </div>
                            <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden flex" title={breakdownParts.length ? breakdownParts.join(" · ") : "No stories yet"}>
                              {progress.counts.done > 0 && <div className="h-full bg-emerald-500 transition-all duration-500" style={{ width: seg(progress.counts.done) }} />}
                              {progress.counts.review > 0 && <div className="h-full bg-violet-500 transition-all duration-500" style={{ width: seg(progress.counts.review) }} />}
                              {progress.counts.inProgress > 0 && <div className="h-full bg-blue-500 transition-all duration-500" style={{ width: seg(progress.counts.inProgress) }} />}
                              {progress.counts.blocked > 0 && <div className="h-full bg-red-500 transition-all duration-500" style={{ width: seg(progress.counts.blocked) }} />}
                            </div>
                            <p className="text-xs text-muted-foreground truncate">
                              {progress.total > 0 ? breakdownParts.join(" · ") : "No stories yet"}
                            </p>
                          </div>

                          {/* Quick details action & dropdown */}
                          <div className="col-start-2 flex items-center justify-end gap-1 @max-2xl:order-1 @2xl:col-start-3 @2xl:row-start-1 @5xl:col-start-5">
                            <Button asChild variant="ghost" size="sm" className="h-10 sm:h-9 text-xs">
                              <Link href={`/clients/${client.id}`}>View Details</Link>
                            </Button>
                            {(
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-10 w-10 shrink-0"
                                    onClick={(e) => e.stopPropagation()}
                                    data-testid={`button-client-menu-${client.id}`}
                                    aria-label={`Actions for ${client.name}`}
                                  >
                                    <MoreHorizontal className="h-4 w-4" />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="macos-panel">
                                  {(
                                    <DropdownMenuItem
                                      className="cursor-pointer"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setClientToConvert(client.id);
                                      }}
                                      data-testid={`button-convert-client-${client.id}`}
                                    >
                                      <ArrowRightLeft className="h-4 w-4 mr-2" />
                                      Convert to Lead
                                    </DropdownMenuItem>
                                  )}
                                  <DropdownMenuItem
                                    className="cursor-pointer"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setClientToEdit(client);
                                    }}
                                    data-testid={`button-edit-client-${client.id}`}
                                  >
                                    <Pencil className="h-4 w-4 mr-2" />
                                    Edit Client
                                  </DropdownMenuItem>
                                  {isFounder && (
                                  <DropdownMenuItem
                                    className="text-destructive focus:text-destructive cursor-pointer"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setClientToDelete(client.id);
                                    }}
                                    data-testid={`button-delete-client-${client.id}`}
                                  >
                                    <Trash2 className="h-4 w-4 mr-2" />
                                    Delete Client
                                  </DropdownMenuItem>
                                  )}
                                </DropdownMenuContent>
                              </DropdownMenu>
                            )}
                          </div>

                        </div>
                      </Card>
                    </div>
                  );
                })}
              </div>
            )}
          </TabsContent>
        ))}
      </Tabs>

      <AlertDialog open={!!clientToDelete} onOpenChange={(open) => !open && setClientToDelete(null)}>
        <AlertDialogContent className="macos-panel">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Client</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete this client? This will also delete all stories and comments associated with this client. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (clientToDelete) {
                  deleteClient(clientToDelete);
                  setClientToDelete(null);
                }
              }}
              data-testid="button-confirm-delete-client"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!clientToConvert} onOpenChange={(open) => !open && setClientToConvert(null)}>
        <AlertDialogContent className="macos-panel">
          <AlertDialogHeader>
            <AlertDialogTitle>Convert Client to Lead</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to convert this client back to a lead? Converting will delete the client and all associated stories, tasks, comments, and invoices. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-primary text-primary-foreground hover:bg-primary/95"
              onClick={() => {
                if (clientToConvert) {
                  convertToLead(clientToConvert);
                  setClientToConvert(null);
                }
              }}
              data-testid="button-confirm-convert-client"
            >
              Convert to Lead
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <CreateClientModal
        open={isCreateOpen}
        onOpenChange={setIsCreateOpen}
        onCreated={(stage) => setLocation(`/clients?stage=${stage}`)}
      />

      <EditClientModal
        open={!!clientToEdit}
        onOpenChange={(open) => !open && setClientToEdit(null)}
        client={clientToEdit}
      />
    </div>
  );
}
