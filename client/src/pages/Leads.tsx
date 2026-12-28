import { useState, useRef, useEffect, useMemo } from "react";
import { useLocation, useSearch } from "wouter";
import { DragDropContext, Droppable, Draggable, DropResult } from "@hello-pangea/dnd";
import { useLeads, useCreateLead, useUpdateLead, useDeleteLead, useStories } from "@/lib/queries";
import { LeadNotes } from "@/components/LeadNotes";
import { ConvertLeadDialog } from "@/components/ConvertLeadDialog";
import { INDUSTRIES } from "@/lib/leads";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent } from "@/components/ui/card";
import { Plus, MoreHorizontal, Trash2, Pencil, Loader2, Trophy, IndianRupee, ArrowRightLeft, MessageSquare, List, LayoutGrid, Mail, Phone, User, ListTodo } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

const LEAD_STAGES = ['New', 'Contacted', 'Proposal Sent', 'Negotiation', 'Hold', 'Won', 'Lost'] as const;
type LeadStage = typeof LEAD_STAGES[number];


/** A tappable number; if the field holds several, the first one is dialled. */
const telHref = (phone: string) => `tel:${phone.split(/[,/;|]/)[0].replace(/[^\d+]/g, "")}`;

const STAGE_DOT: Record<LeadStage, string> = {
  New: "bg-blue-500", Contacted: "bg-purple-500", "Proposal Sent": "bg-orange-500", Negotiation: "bg-yellow-500", Hold: "bg-amber-500", Won: "bg-green-500", Lost: "bg-gray-400",
};

const STAGE_HEADER_COLORS: Record<LeadStage, string> = {
  New: "border-t-blue-500",
  Contacted: "border-t-purple-500",
  "Proposal Sent": "border-t-orange-500",
  Negotiation: "border-t-yellow-500",
  Hold: "border-t-amber-500",
  Won: "border-t-green-500",
  Lost: "border-t-gray-400",
};

type Lead = {
  id: string;
  name: string;
  contactName?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  industry?: string | null;
  stage: string;
  estimatedValue?: string | number | null;
  notes?: string | null;
  updatedAt?: string | Date;
  createdAt?: string | Date;
};

type LeadForm = {
  name: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  industry: string;
  stage: LeadStage;
  estimatedValue: string;
  notes: string;
};

const defaultForm: LeadForm = {
  name: "",
  contactName: "",
  contactEmail: "",
  contactPhone: "",
  industry: "",
  stage: "New",
  estimatedValue: "",
  notes: "",
};

export default function Leads() {
  const { data: leadsData, isLoading } = useLeads();
  // A fresh `[]` default every render would retrigger the sync effect below forever while loading
  const leads = useMemo(() => (leadsData ?? []) as Lead[], [leadsData]);
  const { mutate: createLead, isPending: isCreating } = useCreateLead();
  const { mutate: updateLead, isPending: isUpdating } = useUpdateLead();
  const { mutate: deleteLead } = useDeleteLead();
  const [, setLocation] = useLocation();
  const search = useSearch();
  // Open and overdue tasks per lead (the ones this person can see, same as on the boards)
  const { data: stories = [] } = useStories();
  const tasksByLead = useMemo(() => {
    const m: Record<string, { total: number; open: number; overdue: number }> = {};
    for (const s of stories as any[]) {
      if (!s.leadId) continue;
      const c = (m[s.leadId] ??= { total: 0, open: 0, overdue: 0 });
      c.total++;
      if (s.status !== 'Done') { c.open++; if (new Date(s.dueDate).getTime() < Date.now()) c.overdue++; }
    }
    return m;
  }, [stories]);
  const taskText = (id: string) => {
    const c = tasksByLead[id];
    if (!c) return "Add tasks";
    return `${c.open} open task${c.open === 1 ? "" : "s"}${c.overdue ? ` · ${c.overdue} overdue` : ""}`;
  };
  const { toast } = useToast();

  const [isAddOpen, setIsAddOpen] = useState(false);
  const [editingLead, setEditingLead] = useState<Lead | null>(null);
  const [leadToDelete, setLeadToDelete] = useState<Lead | null>(null);
  const [viewMode, setViewMode] = useState<'list' | 'board'>('list');
  const [activeStage, setActiveStage] = useState<LeadStage>('New');

  const [convertingLead, setConvertingLead] = useState<Lead | null>(null);
  const [form, setForm] = useState<LeadForm>(defaultForm);
  const [localLeads, setLocalLeads] = useState<Lead[]>([]);
  const pendingMoves = useRef<Set<string>>(new Set());

  const clickStart = useRef({ x: 0, y: 0, time: 0 });
  const isMouseDownOnCard = useRef(false);

  const handleStart = (clientX: number, clientY: number) => {
    clickStart.current = { x: clientX, y: clientY, time: Date.now() };
    isMouseDownOnCard.current = true;
  };

  const handleEnd = (clientX: number, clientY: number, lead: Lead) => {
    if (!isMouseDownOnCard.current) return;
    isMouseDownOnCard.current = false;

    const deltaX = Math.abs(clientX - clickStart.current.x);
    const deltaY = Math.abs(clientY - clickStart.current.y);
    const deltaTime = Date.now() - clickStart.current.time;
    if (deltaX < 5 && deltaY < 5 && deltaTime < 300) {
      openEditModal(lead);
    }
  };

  useEffect(() => {
    setLocalLeads(prevLocal => {
      return leads.map((lead: Lead) => {
        if (pendingMoves.current.has(lead.id)) {
          const localVersion = prevLocal.find(l => l.id === lead.id);
          if (localVersion) {
            if (localVersion.stage === lead.stage) {
              pendingMoves.current.delete(lead.id);
            }
            return localVersion;
          }
        }
        return lead;
      });
    });
  }, [leads]);

  const leadsByStage = LEAD_STAGES.reduce((acc, stage) => {
    acc[stage] = localLeads.filter((l: Lead) => l.stage === stage);
    return acc;
  }, {} as Record<LeadStage, Lead[]>);

  const onDragEnd = (result: DropResult) => {
    const { destination, source, draggableId } = result;
    if (!destination) return;
    if (destination.droppableId === source.droppableId && destination.index === source.index) return;
    
    const newStage = destination.droppableId as LeadStage;
    pendingMoves.current.add(draggableId);
    
    setLocalLeads(prev => prev.map(l => l.id === draggableId ? { ...l, stage: newStage } : l));
    updateLead({ id: draggableId, data: { stage: newStage } });
    
    toast({
      title: "Status Updated",
      description: `Moved lead to ${newStage}`,
    });
  };

  const openAddModal = () => {
    setForm(defaultForm);
    setEditingLead(null);
    setIsAddOpen(true);
  };

  const openEditModal = (lead: Lead) => {
    setEditingLead(lead);
    setForm({
      name: lead.name,
      contactName: lead.contactName || "",
      contactEmail: lead.contactEmail || "",
      contactPhone: lead.contactPhone || "",
      industry: lead.industry || "",
      stage: (LEAD_STAGES.includes(lead.stage as LeadStage) ? lead.stage : "New") as LeadStage,
      estimatedValue: lead.estimatedValue ? String(lead.estimatedValue) : "",
      notes: lead.notes || "",
    });
    setIsAddOpen(true);
  };

  const handleSubmit = () => {
    if (!form.name.trim()) {
      toast({ title: "Company name is required", variant: "destructive" });
      return;
    }
    const data = {
      name: form.name.trim(),
      contactName: form.contactName || null,
      contactEmail: form.contactEmail || null,
      contactPhone: form.contactPhone || null,
      industry: form.industry || null,
      stage: form.stage,
      estimatedValue: form.estimatedValue ? form.estimatedValue : null,
      notes: form.notes || null,
    };
    if (editingLead) {
      updateLead({ id: editingLead.id, data }, { onSuccess: () => setIsAddOpen(false) });
    } else {
      createLead(data, { onSuccess: () => setIsAddOpen(false) });
    }
  };

  // The lead page's "Edit" opens the same window here: /leads?edit=<id>
  useEffect(() => {
    const id = new URLSearchParams(search).get('edit');
    const lead = id ? leads.find((l) => l.id === id) : undefined;
    if (!lead) return;
    openEditModal(lead);
    setLocation('/leads', { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, leads]);

  const handleDelete = () => {
    if (!leadToDelete) return;
    deleteLead(leadToDelete.id, {
      onSuccess: () => {
        setLeadToDelete(null);
        setEditingLead(null);
        setIsAddOpen(false);
      }
    });
  };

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
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight">Lead Pipeline</h1>
          <p className="text-sm text-muted-foreground mt-1">{leads.length} total leads</p>
        </div>
        <div className="flex w-full sm:w-auto items-center gap-3">
          
          {/* VIEW MODE TOGGLE */}
          <div className="flex border border-border rounded-lg p-0.5 bg-muted/30 shrink-0">
            <Button
              variant={viewMode === 'list' ? 'secondary' : 'ghost'}
              size="sm"
              onClick={() => setViewMode('list')}
              className="h-8 px-3 gap-1.5 text-xs font-medium"
            >
              <List className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">List</span>
            </Button>
            <Button
              variant={viewMode === 'board' ? 'secondary' : 'ghost'}
              size="sm"
              onClick={() => setViewMode('board')}
              className="h-8 px-3 gap-1.5 text-xs font-medium"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Board</span>
            </Button>
          </div>

          {(
            <Button className="gap-2 shrink-0 ml-auto sm:ml-0" onClick={openAddModal}>
              <Plus className="h-4 w-4" />
              Add Lead
            </Button>
          )}
        </div>
      </div>

      {/* RENDER VIEW */}
      {viewMode === 'list' ? (
        <Tabs value={activeStage} onValueChange={(val) => setActiveStage(val as LeadStage)} className="w-full space-y-4">
          <TabsList className="mb-2 bg-muted/40 w-full overflow-x-auto justify-start h-auto p-1 gap-1">
            {LEAD_STAGES.map(stage => {
              const count = leadsByStage[stage]?.length || 0;
              return (
                <TabsTrigger key={stage} value={stage} className="data-[state=active]:bg-background py-1.5 px-3 text-xs sm:text-sm font-medium rounded-md gap-2 shrink-0">
                  <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${STAGE_DOT[stage]}`} aria-hidden />
                  {stage}
                  <Badge variant="secondary" className="h-5 px-1.5 text-xs bg-muted text-muted-foreground font-normal rounded-full">
                    {count}
                  </Badge>
                </TabsTrigger>
              );
            })}
          </TabsList>

          {LEAD_STAGES.map(stage => {
            const stageLeads = leadsByStage[stage] || [];
            return (
              <TabsContent key={stage} value={stage} className="space-y-3 focus-visible:outline-none">
                {stageLeads.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-16 border border-dashed rounded-xl">
                    <Trophy className="h-8 w-8 text-muted-foreground/60 mb-2" />
                    <p className="text-sm font-medium text-muted-foreground">No leads in this stage</p>
                  </div>
                ) : (
                  // Container queries: the row follows the space left beside the sidebar, not the window
                  <div className="@container flex flex-col gap-3 w-full">
                    {stageLeads.map(lead => {
                      return (
                        <Card key={lead.id} className="shadow-none relative overflow-hidden">
                          <span className={`absolute inset-y-0 left-0 w-1 ${STAGE_DOT[stage]}`} aria-hidden />
                          <CardContent className="p-4 grid grid-cols-1 gap-3 @2xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1.4fr)_minmax(0,0.8fr)] @2xl:items-center @2xl:gap-x-4 @6xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1.4fr)_minmax(0,0.7fr)_25rem]">

                            {/* Lead Identity & Industry */}
                            <div className="min-w-0 space-y-1">
                              <div className="flex items-center gap-2 min-w-0">
                                <h3
                                  onClick={() => openEditModal(lead)}
                                  className="font-semibold text-base text-foreground truncate cursor-pointer"
                                >
                                  {lead.name}
                                </h3>
                                {lead.stage === "Won" && (
                                  <Badge variant="outline" className="shrink-0 gap-1 border-0 bg-green-500/10 text-green-700 dark:text-green-300">
                                    <Trophy className="h-3 w-3" />
                                    Won
                                  </Badge>
                                )}
                              </div>
                              {lead.industry && (
                                <p className="text-xs text-muted-foreground truncate">{lead.industry}</p>
                              )}
                            </div>

                            {/* Contact Details */}
                            <div className="min-w-0 space-y-1 text-sm">
                              {lead.contactName && (
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <User className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                                  <span className="truncate">{lead.contactName}</span>
                                </div>
                              )}
                              {lead.contactPhone && (
                                <a href={telHref(lead.contactPhone)} className="flex w-fit max-w-full items-center gap-1.5 py-1 hover:underline">
                                  <Phone className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                                  <span className="truncate">{lead.contactPhone}</span>
                                </a>
                              )}
                              {lead.contactEmail && (
                                <a href={`mailto:${lead.contactEmail}`} className="flex w-fit max-w-full items-center gap-1.5 hover:underline">
                                  <Mail className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                                  <span className="truncate">{lead.contactEmail}</span>
                                </a>
                              )}
                              {lead.updatedAt && (
                                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                  <MessageSquare className="h-3.5 w-3.5 shrink-0" />
                                  <span>Last Contact: {new Date(lead.updatedAt).toLocaleDateString()}</span>
                                </div>
                              )}
                            </div>

                            {/* Estimated Value */}
                            <div className="min-w-0">
                              {lead.estimatedValue ? (
                                <div>
                                  <span className="text-xs text-muted-foreground">Est. Value</span>
                                  <div className="flex items-center text-base font-semibold tabular-nums">
                                    <IndianRupee className="h-4 w-4 mr-0.5 shrink-0" />
                                    {Number(lead.estimatedValue).toLocaleString("en-IN")}
                                  </div>
                                </div>
                              ) : (
                                <div className="text-xs text-muted-foreground">No value set</div>
                              )}
                            </div>

                            {/* Actions: their own line until the row is wide enough to hold them */}
                            <div className="flex flex-wrap items-center gap-2 @2xl:col-span-3 @2xl:justify-end @6xl:col-span-1">
                              <Button
                                variant="outline"
                                size="sm"
                                className={cn("h-10 sm:h-9 text-xs px-3 gap-1.5", tasksByLead[lead.id]?.overdue && "border-destructive/50 text-destructive hover:text-destructive")}
                                onClick={() => setLocation(`/leads/${lead.id}`)}
                                data-testid={`lead-tasks-${lead.id}`}
                              >
                                <ListTodo className="h-3.5 w-3.5" />
                                {taskText(lead.id)}
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-10 sm:h-9 text-xs px-3"
                                onClick={() => openEditModal(lead)}
                              >
                                View Details & Notes
                              </Button>
                              {(
                                <DropdownMenu>
                                  <DropdownMenuTrigger asChild>
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="h-10 w-10 shrink-0 ml-auto @2xl:ml-0"
                                      aria-label={`Actions for ${lead.name}`}
                                    >
                                      <MoreHorizontal className="h-5 w-5" />
                                    </Button>
                                  </DropdownMenuTrigger>
                                  <DropdownMenuContent align="end" className="macos-panel">
                                    <DropdownMenuItem
                                      className="cursor-pointer"
                                      onClick={() => openEditModal(lead)}
                                    >
                                      <Pencil className="h-4 w-4 mr-2" />
                                      Edit
                                    </DropdownMenuItem>
                                    <DropdownMenuItem
                                      className="cursor-pointer"
                                      onClick={() => setConvertingLead(lead)}
                                    >
                                      <ArrowRightLeft className="h-4 w-4 mr-2" />
                                      Convert to Client
                                    </DropdownMenuItem>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem
                                      className="text-destructive focus:text-destructive cursor-pointer"
                                      onClick={() => setLeadToDelete(lead)}
                                    >
                                      <Trash2 className="h-4 w-4 mr-2" />
                                      Delete
                                    </DropdownMenuItem>
                                  </DropdownMenuContent>
                                </DropdownMenu>
                              )}
                            </div>

                          </CardContent>
                        </Card>
                      );
                    })}
                  </div>
                )}
              </TabsContent>
            );
          })}
        </Tabs>
      ) : (
        <DragDropContext onDragEnd={onDragEnd}>
          <div className="flex gap-4 overflow-x-auto pb-6 snap-x snap-mandatory no-scrollbar items-start h-[calc(100vh-190px)] sm:h-[calc(100vh-220px)] min-h-[420px] sm:min-h-[500px]">
            {LEAD_STAGES.map((stage) => {
              const stageLeads = leadsByStage[stage];
              return (
                <div
                  key={stage}
                  className={`min-w-[260px] w-[80vw] sm:w-[280px] flex flex-col snap-center shrink-0 rounded-xl border border-t-4 ${STAGE_HEADER_COLORS[stage]} bg-muted/30 h-full`}
                >
                  {/* Column Header */}
                  <div className="px-4 py-3 flex items-center justify-between shrink-0">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm">{stage}</span>
                      <Badge variant="outline" className="text-xs h-5 px-1.5">
                        {stageLeads.length}
                      </Badge>
                    </div>
                  </div>

                  <Droppable droppableId={stage}>
                    {(provided, snapshot) => (
                      <div
                        {...provided.droppableProps}
                        ref={provided.innerRef}
                        className={cn(
                          "rounded-xl p-2 min-h-[120px] transition-colors flex-1 overflow-y-auto no-scrollbar flex flex-col gap-3",
                          snapshot.isDraggingOver
                            ? "bg-primary/10 ring-2 ring-primary/20"
                            : ""
                        )}
                      >
                        {stageLeads.map((lead: Lead, index: number) => (
                          <Draggable key={lead.id} draggableId={lead.id} index={index}>
                            {(provided, snapshot) => (
                              <div
                                ref={provided.innerRef}
                                {...provided.draggableProps}
                                {...provided.dragHandleProps}
                                style={provided.draggableProps.style}
                                className={cn(
                                  "mb-3 group outline-none",
                                  snapshot.isDragging && "z-50 opacity-95"
                                )}
                                onMouseDown={(e) => {
                                  (provided.dragHandleProps as any)?.onMouseDown?.(e);
                                  handleStart(e.clientX, e.clientY);
                                }}
                                onMouseUp={(e) => {
                                  (provided.dragHandleProps as any)?.onMouseUp?.(e);
                                  handleEnd(e.clientX, e.clientY, lead);
                                }}
                                onTouchStart={(e) => {
                                  (provided.dragHandleProps as any)?.onTouchStart?.(e);
                                  const touch = e.touches[0];
                                  if (touch) handleStart(touch.clientX, touch.clientY);
                                }}
                                onTouchEnd={(e) => {
                                  (provided.dragHandleProps as any)?.onTouchEnd?.(e);
                                  const touch = e.changedTouches[0];
                                  if (touch) handleEnd(touch.clientX, touch.clientY, lead);
                                }}
                              >
                                <div
                                  className={cn(
                                    "rounded-xl border bg-card p-3 space-y-2 relative group/card cursor-grab group-active:cursor-grabbing hover:border-foreground/20 transition-colors",
                                    snapshot.isDragging && "ring-2 ring-primary/30"
                                  )}
                                >
                                  {/* Won celebration badge */}
                                  {lead.stage === "Won" && (
                                    <div className="flex items-center gap-1 text-green-600 dark:text-green-300 text-xs font-semibold mb-1">
                                      <Trophy className="h-3 w-3" />
                                      Won!
                                    </div>
                                  )}

                                  {/* Card header: company + menu */}
                                  <div className="flex items-start justify-between gap-2">
                                    <p className="font-semibold text-sm leading-tight">{lead.name}</p>
                                    {(
                                      <DropdownMenu>
                                        <DropdownMenuTrigger asChild>
                                          <Button
                                            variant="ghost"
                                            size="icon"
                                            className="h-9 w-9 flex-shrink-0 -mt-2 -mr-2"
                                            aria-label={`Actions for ${lead.name}`}
                                            onClick={(e) => e.stopPropagation()}
                                            onMouseDown={(e) => e.stopPropagation()}
                                            onMouseUp={(e) => e.stopPropagation()}
                                            onTouchStart={(e) => e.stopPropagation()}
                                            onTouchEnd={(e) => e.stopPropagation()}
                                          >
                                            <MoreHorizontal className="h-4 w-4" />
                                          </Button>
                                        </DropdownMenuTrigger>
                                        <DropdownMenuContent
                                          align="end"
                                          className="macos-panel"
                                          onClick={(e) => e.stopPropagation()}
                                          onMouseDown={(e) => e.stopPropagation()}
                                          onMouseUp={(e) => e.stopPropagation()}
                                          onTouchStart={(e) => e.stopPropagation()}
                                          onTouchEnd={(e) => e.stopPropagation()}
                                        >
                                          <DropdownMenuItem
                                            className="cursor-pointer"
                                            onClick={(e) => { e.stopPropagation(); openEditModal(lead); }}
                                          >
                                            <Pencil className="h-4 w-4 mr-2" />
                                            Edit
                                          </DropdownMenuItem>
                                          <DropdownMenuItem
                                            className="cursor-pointer"
                                            onClick={(e) => { e.stopPropagation(); setConvertingLead(lead); }}
                                          >
                                            <ArrowRightLeft className="h-4 w-4 mr-2" />
                                            Convert to Client
                                          </DropdownMenuItem>
                                          <DropdownMenuSeparator />
                                          <DropdownMenuItem
                                            className="text-destructive focus:text-destructive cursor-pointer"
                                            onClick={(e) => { e.stopPropagation(); setLeadToDelete(lead); }}
                                          >
                                            <Trash2 className="h-4 w-4 mr-2" />
                                            Delete
                                          </DropdownMenuItem>
                                        </DropdownMenuContent>
                                      </DropdownMenu>
                                    )}
                                  </div>

                                  {/* Contact info */}
                                  {lead.contactName && (
                                    <p className="text-xs text-muted-foreground">{lead.contactName}</p>
                                  )}
                                  {lead.contactEmail && (
                                    <p className="text-xs text-muted-foreground truncate">{lead.contactEmail}</p>
                                  )}

                                  {/* Last Contacted Badge */}
                                  {lead.updatedAt && (
                                    <div className="flex items-center gap-1 mt-1 text-xs text-muted-foreground">
                                      <MessageSquare className="h-3 w-3" />
                                      Last Contacted: {new Date(lead.updatedAt).toLocaleDateString()}
                                    </div>
                                  )}

                                  {/* Tasks before the sale: opens the lead's task board (not the edit window) */}
                                  <button
                                    type="button"
                                    className={cn("flex items-center gap-1.5 text-xs font-medium min-h-[32px] hover:underline", tasksByLead[lead.id]?.overdue ? "text-destructive" : "text-foreground")}
                                    onClick={(e) => { e.stopPropagation(); setLocation(`/leads/${lead.id}`); }}
                                    onMouseDown={(e) => e.stopPropagation()}
                                    onMouseUp={(e) => e.stopPropagation()}
                                    onTouchStart={(e) => e.stopPropagation()}
                                    onTouchEnd={(e) => e.stopPropagation()}
                                    data-testid={`lead-card-tasks-${lead.id}`}
                                  >
                                    <ListTodo className="h-3.5 w-3.5" />
                                    {taskText(lead.id)}
                                  </button>

                                  {/* Bottom row: industry badge + value */}
                                  <div className="flex items-center justify-between gap-2 pt-1">
                                    {lead.industry && (
                                      <Badge
                                        variant="outline"
                                        className="text-xs px-1.5 py-0 border-0 bg-muted text-muted-foreground font-normal"
                                      >
                                        {lead.industry}
                                      </Badge>
                                    )}
                                    {lead.estimatedValue && (
                                      <div className="flex items-center gap-0.5 text-xs font-semibold tabular-nums ml-auto">
                                        <IndianRupee className="h-3 w-3" />
                                        {Number(lead.estimatedValue).toLocaleString("en-IN")}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </div>
                            )}
                          </Draggable>
                        ))}
                        {provided.placeholder}
                      </div>
                    )}
                  </Droppable>
                </div>
              );
            })}
          </div>
        </DragDropContext>
      )}

      {/* Add / Edit Modal */}
      <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
        <DialogContent className="macos-panel sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingLead ? "Edit Lead" : "Add Lead"}</DialogTitle>
            <DialogDescription>
              {editingLead ? "Update lead details and track notes." : "Add a new lead to your pipeline."}
            </DialogDescription>
          </DialogHeader>

          {editingLead ? (
            <Tabs defaultValue="details" className="w-full">
              <TabsList className="grid w-full grid-cols-2 mb-4 bg-white/40 dark:bg-white/[0.05]">
                <TabsTrigger value="details">Details</TabsTrigger>
                <TabsTrigger value="notes">Notes & Comments</TabsTrigger>
              </TabsList>
              
              <TabsContent value="details" className="space-y-4 py-2 max-h-[65vh] overflow-y-auto pr-1">
                <div className="space-y-2">
                  <Label htmlFor="lead-name">Company Name *</Label>
                  <Input
                    id="lead-name"
                    placeholder="Acme Corp"
                    value={form.name}
                    onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="lead-contact-name">Contact Name</Label>
                  <Input
                    id="lead-contact-name"
                    placeholder="Jane Doe"
                    value={form.contactName}
                    onChange={(e) => setForm((p) => ({ ...p, contactName: e.target.value }))}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="lead-contact-email">Contact Email</Label>
                  <Input
                    id="lead-contact-email"
                    type="email"
                    placeholder="jane@acme.com"
                    value={form.contactEmail}
                    onChange={(e) => setForm((p) => ({ ...p, contactEmail: e.target.value }))}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="lead-contact-phone">Contact Phone</Label>
                  <Input
                    id="lead-contact-phone"
                    placeholder="+91 98765 43210"
                    value={form.contactPhone}
                    onChange={(e) => setForm((p) => ({ ...p, contactPhone: e.target.value }))}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="lead-industry">Industry</Label>
                  <select
                    id="lead-industry"
                    className="macos-input w-full h-9 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring"
                    value={form.industry}
                    onChange={(e) => setForm((p) => ({ ...p, industry: e.target.value }))}
                  >
                    <option value="">Select industry</option>
                    {INDUSTRIES.map((ind) => (
                      <option key={ind} value={ind}>{ind}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="lead-stage">Stage</Label>
                  <select
                    id="lead-stage"
                    className="macos-input w-full h-9 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring"
                    value={form.stage}
                    onChange={(e) => setForm((p) => ({ ...p, stage: e.target.value as LeadStage }))}
                  >
                    {LEAD_STAGES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="lead-value">Estimated Value (₹)</Label>
                  <Input
                    id="lead-value"
                    type="number"
                    placeholder="500000"
                    value={form.estimatedValue}
                    onChange={(e) => setForm((p) => ({ ...p, estimatedValue: e.target.value }))}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="lead-notes">Notes</Label>
                  <Textarea
                    id="lead-notes"
                    placeholder="Any additional notes..."
                    value={form.notes}
                    onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                    rows={3}
                  />
                </div>
              </TabsContent>
              
              <TabsContent value="notes">
                <LeadNotes leadId={editingLead.id} />
              </TabsContent>
            </Tabs>
          ) : (
            <div className="space-y-4 py-2 max-h-[65vh] overflow-y-auto pr-1">
              <div className="space-y-2">
                <Label htmlFor="lead-name">Company Name *</Label>
                <Input
                  id="lead-name"
                  placeholder="Acme Corp"
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="lead-contact-name">Contact Name</Label>
                <Input
                  id="lead-contact-name"
                  placeholder="Jane Doe"
                  value={form.contactName}
                  onChange={(e) => setForm((p) => ({ ...p, contactName: e.target.value }))}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="lead-contact-email">Contact Email</Label>
                <Input
                  id="lead-contact-email"
                  type="email"
                  placeholder="jane@acme.com"
                  value={form.contactEmail}
                  onChange={(e) => setForm((p) => ({ ...p, contactEmail: e.target.value }))}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="lead-contact-phone">Contact Phone</Label>
                <Input
                  id="lead-contact-phone"
                  placeholder="+91 98765 43210"
                  value={form.contactPhone}
                  onChange={(e) => setForm((p) => ({ ...p, contactPhone: e.target.value }))}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="lead-industry">Industry</Label>
                <select
                  id="lead-industry"
                  className="macos-input w-full h-9 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring"
                  value={form.industry}
                  onChange={(e) => setForm((p) => ({ ...p, industry: e.target.value }))}
                >
                  <option value="">Select industry</option>
                  {INDUSTRIES.map((ind) => (
                    <option key={ind} value={ind}>{ind}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="lead-stage">Stage</Label>
                <select
                  id="lead-stage"
                  className="macos-input w-full h-9 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring"
                  value={form.stage}
                  onChange={(e) => setForm((p) => ({ ...p, stage: e.target.value as LeadStage }))}
                >
                  {LEAD_STAGES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="lead-value">Estimated Value (₹)</Label>
                <Input
                  id="lead-value"
                  type="number"
                  placeholder="500000"
                  value={form.estimatedValue}
                  onChange={(e) => setForm((p) => ({ ...p, estimatedValue: e.target.value }))}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="lead-notes">Notes</Label>
                <Textarea
                  id="lead-notes"
                  placeholder="Any additional notes..."
                  value={form.notes}
                  onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                  rows={3}
                />
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setIsAddOpen(false)}>Cancel</Button>
            <Button onClick={handleSubmit} disabled={isCreating || isUpdating}>
              {(isCreating || isUpdating) && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              {editingLead ? "Update" : "Add"} Lead
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <AlertDialog open={!!leadToDelete} onOpenChange={(open) => !open && setLeadToDelete(null)}>
        <AlertDialogContent className="macos-panel">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Lead</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete "{leadToDelete?.name}"? This action cannot be undone.
              {leadToDelete && tasksByLead[leadToDelete.id] ? ` Its ${tasksByLead[leadToDelete.id].total} task(s) and their comments are deleted too (founders only). To keep them, move the lead to Lost instead.` : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={handleDelete}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ConvertLeadDialog lead={convertingLead} onClose={() => setConvertingLead(null)} />
    </div>
  );
}
