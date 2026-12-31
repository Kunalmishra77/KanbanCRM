import { KanbanBoard } from "@/components/KanbanBoard";
import { isAssignedTo, assigneeName, assignedByLabel } from "@/lib/assignee";
import { useState, useMemo, useEffect, useRef, Fragment } from "react";
import { Button } from "@/components/ui/button";
import { Plus, Filter, Loader2, X, Search, List, LayoutGrid, Clock, AlertTriangle, CheckCircle2, User, Receipt, Repeat, Trash2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { StoryModal } from "@/components/StoryModal";
import { RepeatingTaskList } from "@/pages/RecurringTasks";
import { CreateStoryModal } from "@/components/CreateStoryModal";
import { useStories, useUpdateStory, useBulkDeleteStories, useClients, useUsers } from "@/lib/queries";
import { storiesAPI } from "@/lib/api";
import { useSearch, useLocation } from "wouter";
import { inBoard, isWaiting, boardOf, BOARDS, type Board } from "@/lib/boards";
import { isAssignedByOther, canDeleteStory } from "@shared/roles";
import { WaitingForYou } from "@/components/WaitingForYou";
import { ClientTag } from "@/components/ClientTag";
import { useIsFounder, useAuth } from "@/lib/auth";
import { perms } from "@shared/roles";
import { MultiPicker } from "@/components/MultiPicker";
import { cn, showInStrip } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { format, differenceInHours, startOfDay, addDays, endOfWeek } from "date-fns";
import { getStoryBottleneck } from "@/lib/bottleneck";
import type { Client, Story } from "@shared/schema";
import { sortStories } from "@/lib/storyOrder";
import { STATUS_HELP, dueWords, preview, columnOf, isBacklog, STATUSES, COLUMNS, type Column } from "@/lib/storyWords";
import { useAttendance } from "@/lib/attendanceQueries";
import { istDate, addDays as addIstDays } from "@shared/istDate";
import { partyId } from "@shared/party";
import { useParties } from "@/lib/parties";

type KanbanStatus = 'To Do' | 'In Progress' | 'Blocked' | 'Review' | 'Done';


type DeadlineStatus = 'done' | 'none' | 'overdue' | 'critical' | 'warning' | 'safe';

function getDeadlineStatus(story: Story): DeadlineStatus {
  if (story.status === 'Done') return 'done';
  if (!story.dueDate) return 'none';
  const now = new Date();
  const due = new Date(story.dueDate);
  const hoursLeft = differenceInHours(due, now);
  if (hoursLeft < 0) return 'overdue';
  if (hoursLeft < 24) return 'critical';
  if (hoursLeft < 48) return 'warning';
  return 'safe';
}

const DEADLINE_STYLES: Record<DeadlineStatus, {
  cardClass: string;
  badge?: { className: string; icon: React.ReactNode; label: string };
  dateClass: string;
  titleClass: string;
}> = {
  done: {
    cardClass: "opacity-70",
    dateClass: "text-muted-foreground",
    titleClass: "line-through text-muted-foreground",
  },
  none: { cardClass: "", dateClass: "text-muted-foreground", titleClass: "" },
  safe: { cardClass: "", dateClass: "text-muted-foreground", titleClass: "" },
  warning: {
    cardClass: "border-l-4 border-l-amber-500",
    badge: {
      className: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
      icon: <Clock className="h-3 w-3 mr-1" />,
      label: "Due Soon",
    },
    dateClass: "text-amber-700 dark:text-amber-300 font-medium",
    titleClass: "",
  },
  critical: {
    cardClass: "border-l-4 border-l-destructive",
    badge: {
      className: "border-destructive/30 bg-destructive/10 text-destructive",
      icon: <AlertTriangle className="h-3 w-3 mr-1" />,
      label: "<24h",
    },
    dateClass: "text-destructive font-medium",
    titleClass: "",
  },
  overdue: {
    cardClass: "border-l-4 border-l-destructive",
    badge: {
      className: "border-destructive/30 bg-destructive/10 text-destructive",
      icon: <AlertTriangle className="h-3 w-3 mr-1" />,
      label: "Overdue",
    },
    dateClass: "text-destructive font-medium",
    titleClass: "",
  },
};


const BOARD_TITLES: Record<string, string> = {
  mine: 'My Work', assigned: 'Assigned to me', given: 'Assigned by me', all: 'Team Board', me: 'All my stories',
};
const SWITCH_LABELS: Record<string, string> = { me: 'All my work', mine: 'Mine', assigned: 'Assigned to me', given: 'Assigned by me', all: 'Team' };
const PAGE = 50;
const BOARD_HELP: Record<string, string> = {
  me: 'Everything that is yours to do.', mine: 'Your own work and the work you have accepted.', assigned: 'New work people gave you. Accept it or decline it.',
  given: 'Work you gave to others, and how far it has got.', all: "Everyone's work.",
};

export default function GlobalKanban() {
  const { data: stories = [], isLoading } = useStories() as { data: Story[]; isLoading: boolean };
  const { data: clients = [] } = useClients() as { data: Client[] };
  const { data: users = [] } = useUsers();
  const { mutate: updateStory } = useUpdateStory();
  const { mutate: bulkDeleteStories, isPending: isBulkDeleting } = useBulkDeleteStories();
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [selecting, setSelecting] = useState(false); // phones: checkboxes show only while selecting
  const { toast } = useToast();
  const isFounder = useIsFounder();
  const { user: me } = useAuth();
  // Founders and the chief of staff see everyone's stories; everyone else only gets their own from the server
  const seesAllStories = perms.viewAllStories(me);
  // A team lead gets their team's stories from the server and may filter them by person
  const myTeam = perms.isTeamLead(me) ? ((me as any)?.team as string | null) || null : null;
  const canPickPeople = seesAllStories || !!myTeam;
  // Which board: My Work (made for myself) | Assigned to me | Assigned by me | Everyone (managers).
  // "me" = everything assigned to me (links from the dashboard's "My work" numbers).
  type BoardView = Board | 'me';
  const [, setLocation] = useLocation();
  const boardFromUrl = (q: URLSearchParams): BoardView => {
    const b = q.get('board') as Board | null;
    if ((b as string) === 'me') return 'me';
    if (b && BOARDS.includes(b) && (b !== 'all' || canPickPeople)) return b;
    if (q.get('mine') === '1') return 'me';
    if (q.get('team') || q.get('assignee') || q.get('scope') || q.get('stage') || q.get('due')) return canPickPeople ? 'all' : 'me';
    return 'me'; // everything I have to do, whoever made it
  };
  const [board, setBoard] = useState<BoardView>(() => boardFromUrl(new URLSearchParams(window.location.search)));
  // Switching boards starts with clean person filters (they differ per board)
  const openBoard = (b: Board | 'me') => { setFilterAssignedBy([]); setFilterAssigneeNames([]); setLocation(`/global-kanban?board=${b}`); };
  const showTeamWork = board === 'all' && canPickPeople;
  // Which filters apply on this board (the same rule decides whether their picker is shown)
  const usesTeams = board === 'all' && seesAllStories;
  const usesPeople = showTeamWork || board === 'given';
  const usesAssignedBy = board !== 'given' && board !== 'assigned';
  // Team filter (founders / chief of staff): Sales, Marketing, ...
  const [filterTeams, setFilterTeams] = useState<string[]>([]);
  const [selectedStory, setSelectedStory] = useState<Story | null>(null);
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  // "repeating" lists the repeating tasks (they used to have their own page; /recurring now points here)
  const [viewMode, setViewMode] = useState<'list' | 'board' | 'repeating'>(() =>
    new URLSearchParams(window.location.search).get('view') === 'repeating' ? 'repeating' : 'list');
  const [activeStatusTab, setActiveStatusTab] = useState<Column>('In Progress');
  useEffect(() => { setSelectedIds(new Set()); }, [board, activeStatusTab]);
  const [limit, setLimit] = useState(PAGE);
  useEffect(() => { setLimit(PAGE); }, [board, activeStatusTab]);
  const toggleSelectStory = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const pickedInitialTab = useRef(false);
  const statusFromUrl = useRef(false);

  // Clients and leads: a story belongs to one of them
  const { parties, of: partyOf } = useParties();
  const clientMap = useMemo(() => new Map(parties.map((p) => [p.id, p.label])), [parties]);

  const searchString = useSearch();
  // Days I was marked absent in the last week, said on my own board so it is not a surprise
  const { data: attendance } = useAttendance(addIstDays(istDate(), -7), addIstDays(istDate(), -1));
  const absentDays = (attendance?.rows ?? []).filter((r) => r.userId === me?.id && r.status === 'absent').map((r) => r.date).sort().reverse();

  const assigneeFilter = useMemo(() => {
    const params = new URLSearchParams(searchString);
    return params.get('assignee');
  }, [searchString]);

  // Filter state
  const [filterClientIds, setFilterClientIds] = useState<string[]>([]);
  const [filterAssigneeNames, setFilterAssigneeNames] = useState<string[]>([]);
  // Quick scope from links such as the dashboard overview. done | open | overdue | review, and for a period
  // (from/to): planned = due in the period, completed = finished in the period. Same rules as the overview's numbers.
  type Scope = 'done' | 'open' | 'overdue' | 'late' | 'missed' | 'unaccepted' | 'review' | 'planned' | 'completed' | 'due7';
  const SCOPES: Scope[] = ['done', 'open', 'overdue', 'late', 'missed', 'unaccepted', 'review', 'planned', 'completed', 'due7'];
  const scopeParam = useMemo(() => {
    const v = new URLSearchParams(searchString).get('scope') as Scope | null;
    return v && SCOPES.includes(v) ? v : null;
  }, [searchString]);
  const period = useMemo(() => {
    const q = new URLSearchParams(searchString);
    const from = q.get('from') ? new Date(q.get('from')!).getTime() : null;
    const to = q.get('to') ? new Date(q.get('to')!).getTime() : null;
    return { from: Number.isFinite(from) ? from : null, to: Number.isFinite(to) ? to : null };
  }, [searchString]);
  const [scope, setScope] = useState<Scope | null>(scopeParam);
  type DueFilter = 'any' | 'overdue' | 'today' | 'tomorrow' | 'week' | 'custom';
  const [dueFilter, setDueFilter] = useState<DueFilter>('any');
  // ?stage=Hot|Warm|Cold (from "My open stories by client temperature"): stories of clients at that stage
  const [clientStage, setClientStage] = useState<string | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(searchString);
    setBoard(boardFromUrl(q));
    setClientStage(q.get('stage'));
    const due = q.get('due');
    if (due && ['overdue', 'today', 'tomorrow', 'week'].includes(due)) setDueFilter(due as any);
    const st = q.get('status');
    if (st && (COLUMNS as readonly string[]).includes(st)) { pickedInitialTab.current = true; statusFromUrl.current = true; setActiveStatusTab(st as Column); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchString, canPickPeople]);
  // New filters: who assigned it, and when it is due
  const [filterAssignedBy, setFilterAssignedBy] = useState<string[]>([]);
  const [showOldRoutines, setShowOldRoutines] = useState(false);
  // Earlier days' finished routine copies (kept, but hidden under Done until asked for)
  const todayYmd = format(new Date(), 'yyyy-MM-dd');
  function isOldRoutineDone(s: Story) {
    return s.status === 'Done' && !!s.recurringTaskId && !!s.occurrenceDate && s.occurrenceDate < todayYmd;
  }
  const [dueFrom, setDueFrom] = useState('');
  const [dueTo, setDueTo] = useState('');
  const dueRange = useMemo((): [number, number] | null => {
    const today = startOfDay(new Date());
    if (dueFilter === 'today') return [today.getTime(), addDays(today, 1).getTime()];
    if (dueFilter === 'tomorrow') return [addDays(today, 1).getTime(), addDays(today, 2).getTime()];
    if (dueFilter === 'week') return [today.getTime(), addDays(startOfDay(endOfWeek(today, { weekStartsOn: 1 })), 1).getTime()];
    if (dueFilter === 'custom') {
      const from = dueFrom ? new Date(`${dueFrom}T00:00:00`).getTime() : -Infinity;
      const to = dueTo ? addDays(new Date(`${dueTo}T00:00:00`), 1).getTime() : Infinity;
      return [from, to];
    }
    return null;
  }, [dueFilter, dueFrom, dueTo]);
  useEffect(() => { setScope(scopeParam); }, [scopeParam]);
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false); // phones: filters fold away until asked for
  const [clientSearch, setClientSearch] = useState("");
  const [assigneeSearch, setAssigneeSearch] = useState("");

  // Sync assignee filter from URL query param if present
  useEffect(() => {
    if (assigneeFilter) {
      const names = assigneeFilter.split(',').map(n => decodeURIComponent(n).trim()).filter(Boolean);
      setFilterAssigneeNames(names);
    }
  }, [assigneeFilter]);

  const selectedClient = partyOf(selectedStory);

  // Unique assignee names from the internal team panel
  const uniqueAssigneeNames = useMemo(() => {
    const names = users
      .filter((u: any) => seesAllStories || !myTeam || u.team === myTeam)
      .filter((u: any) => filterTeams.length === 0 || filterTeams.includes(u.team))
      .map((u: any) => `${u.firstName || ''} ${u.lastName || ''}`.trim()).filter(Boolean);
    return Array.from(new Set(names)) as string[];
  }, [users, seesAllStories, myTeam, filterTeams]);

  // Count stories per client
  const storiesCountPerClient = useMemo(() => {
    const counts: Record<string, number> = {};
    stories.forEach((s: Story) => {
      counts[partyId(s)] = (counts[partyId(s)] || 0) + 1;
    });
    return counts;
  }, [stories]);

  // Count stories per assignee
  const storiesCountPerAssignee = useMemo(() => {
    const counts: Record<string, number> = {};
    uniqueAssigneeNames.forEach((name) => {
      const user = users.find((u: any) => `${u.firstName || ''} ${u.lastName || ''}`.trim() === name);
      if (user) {
        const matchingStories = stories.filter(s => 
          isAssignedTo(s, user)
        );
        counts[name] = matchingStories.length;
      } else {
        counts[name] = 0;
      }
    });
    return counts;
  }, [stories, uniqueAssigneeNames, users]);

  const filteredClientsList = useMemo(() => {
    return clients.filter((client: any) =>
      client.name.toLowerCase().includes(clientSearch.toLowerCase())
    );
  }, [clients, clientSearch]);

  const filteredAssigneesList = useMemo(() => {
    return uniqueAssigneeNames.filter((name: string) =>
      name.toLowerCase().includes(assigneeSearch.toLowerCase())
    );
  }, [uniqueAssigneeNames, assigneeSearch]);

  // Filter stories based on selected filters
  const filteredStories = useMemo(() => {
    return stories.filter((story: Story) => {
      if (board === 'me' ? !(me && isAssignedTo(story, me as any)) : !inBoard(story, board, me as any)) return false;
      // Not accepted yet: shown in "Waiting for you" above the columns, not in them
      if ((board === 'assigned' || (board === 'me' && !scope)) && isWaiting(story, me as any)) return false;
      // Done: earlier days' routine copies are tucked away unless asked for (they made Done look like today's didn't come)
      if (!showOldRoutines && !scope && isOldRoutineDone(story)) return false;
      if (usesAssignedBy && filterAssignedBy.length > 0) {
        const self = !story.assignedBy || story.assignedBy === story.assignedTo;
        if (!filterAssignedBy.some((v) => (v === '__self' ? self : !self && story.assignedBy === v))) return false;
      }
      if (dueFilter === 'overdue' && (story.status === 'Done' || !story.dueDate || new Date(story.dueDate).getTime() >= Date.now())) return false;
      if (dueRange) {
        const due = story.dueDate ? new Date(story.dueDate).getTime() : NaN;
        if (!Number.isFinite(due) || due < dueRange[0] || due >= dueRange[1]) return false;
      }
      if (usesTeams && filterTeams.length > 0) {
        const owner = (users as any[]).find((u) => isAssignedTo(story, u));
        if (!owner || !filterTeams.includes(owner.team)) return false;
      }
      if (filterClientIds.length > 0 && !filterClientIds.includes(partyId(story))) return false;
      if (scope === 'done' && story.status !== 'Done') return false;
      if (scope === 'open' && story.status === 'Done') return false;
      if (scope === 'overdue' && (story.status === 'Done' || !story.dueDate || new Date(story.dueDate).getTime() >= Date.now())) return false;
      if (scope === 'review' && story.status !== 'Review') return false;
      // late = real work past its due date; missed = routine (repeating) copies left undone
      if ((scope === 'late' || scope === 'missed') && (story.status === 'Done' || !story.dueDate || new Date(story.dueDate).getTime() >= Date.now() || (scope === 'late') === !!story.recurringTaskId)) return false;
      if (scope === 'unaccepted' && (!isAssignedByOther(story) || (story as any).acceptedAt)) return false;
      if (scope === 'due7') {
        const left = story.dueDate ? new Date(story.dueDate).getTime() - Date.now() : NaN;
        if (story.status === 'Done' || !Number.isFinite(left) || left < 0 || left > 7 * 86400000) return false;
      }
      if (clientStage && (clients as any[]).find((c) => c.id === story.clientId)?.stage !== clientStage) return false;
      if (scope === 'planned') {
        const due = story.dueDate ? new Date(story.dueDate).getTime() : NaN;
        if (!Number.isFinite(due) || (period.from !== null && due < period.from) || (period.to !== null && due >= period.to)) return false;
      }
      if (scope === 'completed') {
        const at = new Date(story.updatedAt as any).getTime();
        if (story.status !== 'Done' || (period.from !== null && at < period.from) || (period.to !== null && at >= period.to) || at > Date.now() + 60_000) return false;
      }
      if (usesPeople && filterAssigneeNames.length > 0) {
        const hasMatchingAssignee = filterAssigneeNames.some(name => {
          const user = users.find((u: any) => `${u.firstName || ''} ${u.lastName || ''}`.trim() === name);
          if (!user) return false;
          return isAssignedTo(story, user);
        });
        if (!hasMatchingAssignee) return false;
      }
      return true;
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stories, filterClientIds, filterAssigneeNames, users, scope, period, filterTeams, board, me, clientStage, clients, filterAssignedBy, dueFilter, dueRange, showOldRoutines]);

  // Open the first column that has stories (again whenever the board changes), unless a link picked one
  const lastBoard = useRef<string>('');
  useEffect(() => {
    if (lastBoard.current !== board) {
      // A different board starts without the previous board's person filters (unless a link picked a person)
      if (lastBoard.current) {
        setFilterAssignedBy([]);
        if (!new URLSearchParams(window.location.search).get('assignee')) setFilterAssigneeNames([]);
      }
      lastBoard.current = board;
      if (statusFromUrl.current) statusFromUrl.current = false; else pickedInitialTab.current = false;
    }
    if (pickedInitialTab.current || filteredStories.length === 0) return;
    pickedInitialTab.current = true;
    const order: Column[] = ['In Progress', 'To Do', 'Backlog', 'Blocked', 'Review', 'Done'];
    const first = order.find((col) => filteredStories.some((s) => columnOf(s) === col));
    if (first) setActiveStatusTab(first);
  }, [filteredStories, board]);

  const hiddenOldRoutines = useMemo(() => (showOldRoutines || scope ? 0 : stories.filter((s) =>
    isOldRoutineDone(s) && (board === 'me' ? !!me && isAssignedTo(s, me as any) : inBoard(s, board as Board, me as any))).length),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [stories, board, me, showOldRoutines, scope, todayYmd]);

  // Per-board numbers for the tabs, and the stories waiting to be accepted
  const boardCounts = useMemo(() => {
    const c: Record<string, number> = { me: 0, mine: 0, assigned: 0, given: 0, all: stories.length };
    for (const s of stories) {
      for (const b of ['mine', 'assigned', 'given'] as Board[]) if (inBoard(s, b, me as any)) c[b]++;
      if (me && isAssignedTo(s, me as any)) c.me++;
    }
    return c;
  }, [stories, me]);
  const waiting = useMemo(() => stories.filter((s) => isWaiting(s, me as any))
    .sort((a, b) => new Date(a.dueDate || 0).getTime() - new Date(b.dueDate || 0).getTime()), [stories, me]);
  // "Assigned by" options: the people who gave the stories on this board, plus "Self"
  const assignedByOptions = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const s of stories) {
      if (board === 'me' ? !(me && isAssignedTo(s, me as any)) : !inBoard(s, board, me as any)) continue;
      const k = !s.assignedBy || s.assignedBy === s.assignedTo ? '__self' : s.assignedBy;
      counts[k] = (counts[k] || 0) + 1;
    }
    return Object.entries(counts).map(([value, count]) => {
      const u = (users as any[]).find((x) => x.id === value);
      return { value, count, label: value === '__self' ? 'Self (made for themselves)' : u ? `${u.firstName || ''} ${u.lastName || ''}`.trim() : 'Someone else' };
    }).sort((a, b) => (a.value === '__self' ? -1 : b.value === '__self' ? 1 : a.label.localeCompare(b.label)));
  }, [stories, board, me, users]);

  // When opened with a scope, jump to the first status column that actually has matching stories
  useEffect(() => {
    if (!scope) return;
    const first = COLUMNS.find((c) => filteredStories.some((s) => columnOf(s) === c));
    if (first) setActiveStatusTab(first);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope, filterAssigneeNames, stories.length]);

  // Options for the two filter dropdowns. Clients: only those that have stories on this board
  // (so an employee only sees the clients they work on), most stories first.
  const clientOptions = useMemo(() => parties
    .filter((p) => (storiesCountPerClient[p.id] || 0) > 0)
    .map((p) => ({ value: p.id, label: p.label, count: storiesCountPerClient[p.id] || 0 }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)), [parties, storiesCountPerClient]);
  const assigneeOptions = useMemo(() => uniqueAssigneeNames
    .map((name) => ({ value: name, label: name, count: storiesCountPerAssignee[name] || 0 }))
    .sort((a, b) => a.label.localeCompare(b.label)), [uniqueAssigneeNames, storiesCountPerAssignee]);

  // "Assigned by me": the people I gave stories to
  const givenPeopleOptions = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const s of stories) {
      if (!inBoard(s, 'given', me as any)) continue;
      const u = (users as any[]).find((x) => isAssignedTo(s, x));
      const name = u ? `${u.firstName || ''} ${u.lastName || ''}`.trim() : '';
      if (name) counts[name] = (counts[name] || 0) + 1;
    }
    return Object.entries(counts).map(([name, count]) => ({ value: name, label: name, count })).sort((a, b) => a.label.localeCompare(b.label));
  }, [stories, users, me]);

  // Teams that have people, with how many stories each has on this board
  const teamOptions = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const s of stories) {
      const owner = (users as any[]).find((u) => isAssignedTo(s, u));
      if (owner?.team) counts[owner.team] = (counts[owner.team] || 0) + 1;
    }
    const teams = Array.from(new Set((users as any[]).map((u) => u.team).filter(Boolean))) as string[];
    return teams.map((t) => ({ value: t, label: t, count: counts[t] || 0 })).sort((a, b) => a.label.localeCompare(b.label));
  }, [stories, users]);

  // Count active filters
  const activeFilterCount = filterClientIds.length + (usesPeople ? filterAssigneeNames.length : 0) + (usesTeams ? filterTeams.length : 0) + (usesAssignedBy ? filterAssignedBy.length : 0) + (dueFilter !== 'any' ? 1 : 0);

  const handleStoryMove = (storyId: string, newStatus: KanbanStatus) => {
    updateStory({
      id: storyId,
      data: { status: newStatus }
    });
    toast({
      title: "Status Updated",
      description: `Moved story to ${newStatus}`,
    });
  };

  // Links from the dashboard: ?team=<team> shows that team; ?assignee=<name> or ?story=<id> about a teammate
  // switches a team lead to her whole team so the stories are not hidden by "My stories"
  useEffect(() => {
    const q = new URLSearchParams(searchString);
    const t = q.get('team');
    if (t) {
      if (seesAllStories) { setFilterTeams([t]); setFilterAssigneeNames([]); }
    }
  }, [searchString, seesAllStories, myTeam]);

  // Deep link from the global search: /global-kanban?story=<id> opens that story
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("story");
    if (!id || isLoading || !me) return;
    const match = stories.find((s) => s.id === id);
    if (!match) {
      // Not on any of my boards (e.g. I was @mentioned in it): open it on its own if I'm allowed to
      storiesAPI.getOne(id).then((one: Story) => { setSelectedStory(one); setIsDetailsOpen(true); })
        .catch(() => toast({ title: "Story not available", description: "It was deleted, or you don't have access to it.", variant: "destructive" }));
      window.history.replaceState(null, "", window.location.pathname);
      return;
    }
    if (match) {
      // Show the board the story lives on (Assigned to me, My Work, ...)
      const found = boardOf(match, me as any);
      const b = found === 'mine' || found === 'assigned' ? 'me' : found;
      setSelectedStory(match);
      setIsDetailsOpen(true);
      // Keep the board in the address (it is read from there) and drop ?story so a reload doesn't reopen it
      window.history.replaceState(null, "", `${window.location.pathname}?${b === 'all' && !canPickPeople ? 'mine=1' : `board=${b}`}`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stories, me, isLoading]);

  const handleStoryClick = (story: Story) => {
    setSelectedStory(story);
    setIsDetailsOpen(true);
  };

  const clearFilters = () => {
    setFilterClientIds([]);
    setFilterAssigneeNames([]);
    setFilterTeams([]);
    setFilterAssignedBy([]);
    setDueFilter('any'); setDueFrom(''); setDueTo('');
    setClientSearch("");
    setAssigneeSearch("");
  };

  const handleClientToggle = (clientId: string) => {
    setFilterClientIds(prev =>
      prev.includes(clientId)
        ? prev.filter(id => id !== clientId)
        : [...prev, clientId]
    );
  };

  const handleAssigneeToggle = (name: string) => {
    setFilterAssigneeNames(prev =>
      prev.includes(name)
        ? prev.filter(n => n !== name)
        : [...prev, name]
    );
  };

  const isAllClientsSelected = filteredClientsList.length > 0 && filteredClientsList.every(c => filterClientIds.includes(c.id));
  const isAllAssigneesSelected = filteredAssigneesList.length > 0 && filteredAssigneesList.every(name => filterAssigneeNames.includes(name));

  const handleToggleAllClients = () => {
    if (isAllClientsSelected) {
      const filteredIds = filteredClientsList.map(c => c.id);
      setFilterClientIds(prev => prev.filter(id => !filteredIds.includes(id)));
    } else {
      const filteredIds = filteredClientsList.map(c => c.id);
      setFilterClientIds(prev => Array.from(new Set([...prev, ...filteredIds])));
    }
  };

  const handleToggleAllAssignees = () => {
    if (isAllAssigneesSelected) {
      setFilterAssigneeNames(prev => prev.filter(name => !filteredAssigneesList.includes(name)));
    } else {
      setFilterAssigneeNames(prev => Array.from(new Set([...prev, ...filteredAssigneesList])));
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-[50vh]">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="flex flex-col space-y-2 sm:space-y-4 animate-in fade-in duration-500">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl sm:text-3xl font-semibold tracking-tight text-foreground" data-testid="board-title">My Work</h1>
        <div className="flex items-center gap-2 sm:gap-4">
          <button type="button" onClick={() => setFiltersOpen((o) => !o)} aria-expanded={filtersOpen} data-testid="toggle-filters" aria-label="Filters"
            className="sm:hidden inline-flex items-center justify-center gap-1 h-10 min-w-10 rounded-lg border border-border bg-background px-2 text-sm">
            <Filter className="h-4 w-4" />
            {activeFilterCount > 0 && <span className="rounded-full bg-foreground text-background text-xs min-w-[20px] h-5 px-2 inline-flex items-center justify-center">{activeFilterCount}</span>}
          </button>

          {/* VIEW MODE TOGGLE */}
          <div className="flex border border-border rounded-lg p-1 bg-muted/30 shrink-0">
            <Button
              variant={viewMode === 'list' ? 'secondary' : 'ghost'}
              size="sm"
              onClick={() => setViewMode('list')}
              aria-label="List"
              className="h-8 px-4 gap-2 text-xs font-medium"
            >
              <List className="h-4 w-4" />
              <span className="hidden sm:inline">List</span>
            </Button>
            <Button
              variant={viewMode === 'board' ? 'secondary' : 'ghost'}
              size="sm"
              onClick={() => setViewMode('board')}
              aria-label="Board"
              className="h-8 px-4 gap-2 text-xs font-medium"
            >
              <LayoutGrid className="h-4 w-4" />
              <span className="hidden sm:inline">Board</span>
            </Button>
            <Button
              variant={viewMode === 'repeating' ? 'secondary' : 'ghost'}
              size="sm"
              onClick={() => setViewMode('repeating')}
              aria-label="Repeating"
              className="h-8 px-4 gap-2 text-xs font-medium"
              data-testid="view-repeating"
            >
              <Repeat className="h-4 w-4" />
              <span className="hidden sm:inline">Repeating</span>
            </Button>
          </div>

          <Button
            className="hidden sm:inline-flex gap-2 shrink-0"
            onClick={() => setIsCreateOpen(true)}
          >
            <Plus className="h-4 w-4" />
            Add Story
          </Button>
        </div>
      </div>

      {/* One page, one menu item: the switch picks whose stories */}
      <div className="flex gap-1 overflow-x-auto rounded-xl border border-border bg-muted/30 p-1 w-full sm:w-fit" role="tablist" aria-label="Whose stories" data-testid="board-tabs">
        {(['me', 'mine', 'assigned', 'given', ...(canPickPeople ? ['all'] : [])] as (Board | 'me')[]).map((b) => (
          <button
            key={b}
            type="button"
            role="tab"
            ref={board === b ? showInStrip : undefined}
            aria-selected={board === b}
            title={BOARD_HELP[b]}
            onClick={() => openBoard(b)}
            data-testid={`board-${b}`}
            className={cn("shrink-0 inline-flex items-center gap-2 rounded-lg px-4 h-10 text-sm transition-colors",
              board === b ? "bg-background text-foreground font-medium": "text-muted-foreground hover:text-foreground")}
          >
            {SWITCH_LABELS[b]}
            <span className="text-xs text-muted-foreground">{boardCounts[b]}</span>
            {b === 'assigned' && waiting.length > 0 && (
              <span className="rounded-full bg-foreground text-background text-xs font-medium h-5 px-2 inline-flex items-center justify-center"title={`${waiting.length} waiting for you to accept`}>{waiting.length} new</span>
            )}
          </button>
        ))}
      </div>
      {board === 'me' && absentDays.length > 0 && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-2 text-sm text-destructive" data-testid="my-absent">
          <b>Marked absent: {absentDays.slice(0, 3).map((d) => format(new Date(`${d}T12:00:00`), 'EEE d MMM')).join(', ')}{absentDays.length > 3 ? ` and ${absentDays.length - 3} more` : ''}.</b> No story was updated {absentDays.length === 1 ? 'that day' : 'on those days'}.
        </div>
      )}
      {(board === 'assigned' || board === 'me') && (
        <WaitingForYou
          stories={waiting}
          users={users as any[]}
          clientName={(id) => (clientMap.get(id) as string) || 'Unknown Client'}
          onOpen={handleStoryClick}
        />
      )}

      {/* Simple filters: clients, who assigned it, due date, and (for managers) teams and people */}
      <div className={cn("flex-wrap items-center gap-2", filtersOpen ? "flex" : "hidden sm:flex")} data-testid="board-filters">
        <MultiPicker
          allLabel="All clients & leads"
          noun="client"
          options={clientOptions}
          selected={filterClientIds}
          onChange={setFilterClientIds}
          testId="filter-clients"
        />
        {usesAssignedBy && assignedByOptions.length > 1 && (
          <MultiPicker
            allLabel="Assigned by anyone"
            noun="assigner"
            options={assignedByOptions}
            selected={filterAssignedBy}
            onChange={setFilterAssignedBy}
            testId="filter-assigned-by"
          />
        )}
        <select
          value={dueFilter}
          onChange={(e) => setDueFilter(e.target.value as DueFilter)}
          aria-label="Due date"
          data-testid="filter-due"
          className={cn("h-10 rounded-lg border border-border bg-background px-2 text-sm cursor-pointer", dueFilter !== 'any' && "border-foreground font-medium")}
        >
          <option value="any">Due: any date</option>
          <option value="overdue">Overdue</option>
          <option value="today">Due today</option>
          <option value="tomorrow">Due tomorrow</option>
          <option value="week">Due this week</option>
          <option value="custom">Pick dates (from – to)…</option>
        </select>
        {dueFilter === 'custom' && (
          <span className="flex w-full sm:w-auto items-center gap-1 text-sm" data-testid="filter-due-range">
            <Input type="date" value={dueFrom} onChange={(e) => setDueFrom(e.target.value)} className="h-10 flex-1 min-w-0 sm:w-[150px] sm:flex-none" aria-label="Due from" data-testid="filter-due-from" />
            <span className="text-muted-foreground">to</span>
            <Input type="date" value={dueTo} min={dueFrom || undefined} onChange={(e) => setDueTo(e.target.value)} className="h-10 flex-1 min-w-0 sm:w-[150px] sm:flex-none" aria-label="Due to" data-testid="filter-due-to" />
          </span>
        )}
        {seesAllStories && board === 'all' && (
          <MultiPicker
            allLabel="All teams"
            noun="team"
            options={teamOptions}
            selected={filterTeams}
            onChange={(t) => { setFilterTeams(t); setFilterAssigneeNames([]); }}
            testId="filter-teams"
          />
        )}
        {(showTeamWork || board === 'given') && (
          <MultiPicker
            allLabel={board === 'given' ? "Everyone I assigned" : seesAllStories ? (filterTeams.length ? "Everyone in these teams" : "Everyone") : `Everyone in ${myTeam}`}
            noun="person"
            options={board === 'given' ? givenPeopleOptions : assigneeOptions}
            selected={filterAssigneeNames}
            onChange={setFilterAssigneeNames}
            testId="filter-assignees"
          />
        )}
        {activeFilterCount > 0 && (
          <>
            <span className="text-xs text-muted-foreground">Showing {filteredStories.length} of {board === 'me' ? stories.filter((s) => me && isAssignedTo(s, me as any)).length : boardCounts[board as Board]}</span>
            <button type="button" onClick={clearFilters} className="text-xs text-foreground underline min-h-[32px] min-w-[40px]">Clear</button>
          </>
        )}
      </div>

      {scope && (
        <div className="flex items-center gap-2" data-testid="scope-chip">
          <Badge variant="outline" className="gap-2 text-xs">
            Showing {({ overdue: 'overdue stories', open: 'open stories', done: 'finished stories', review: 'stories waiting for review', late: 'late work', missed: 'missed routines', unaccepted: 'stories not accepted yet', planned: 'stories due in the period', completed: 'stories finished in the period', due7: 'stories due in the next 7 days' } as Record<string, string>)[scope]} only
          </Badge>
          {clientStage && <Badge variant="outline" className="text-xs">{clientStage} clients</Badge>}
          <button type="button" className="text-xs text-foreground underline min-h-[40px]" onClick={() => { setScope(null); setClientStage(null); }} data-testid="scope-clear">Show all</button>
        </div>
      )}

      {/* RENDER VIEW */}
      {viewMode === 'repeating' ? (
        <RepeatingTaskList />
      ) : board === 'assigned' ? (
        // Assigned to me is an inbox: the new-work box above is the whole view
        waiting.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 border border-dashed rounded-xl bg-muted/5 text-center px-4" data-testid="assigned-empty">
            <CheckCircle2 className="h-8 w-8 text-muted-foreground/60 mb-2" />
            <p className="text-sm font-medium text-muted-foreground">No new work waiting for you.</p>
            <p className="text-xs text-muted-foreground mt-1">Accepted work is under <button type="button" className="text-foreground underline" onClick={() => openBoard('mine')}>Mine</button>.</p>
          </div>
        ) : null
      ) : viewMode === 'list' ? (
        <Tabs value={activeStatusTab} onValueChange={(val) => setActiveStatusTab(val as KanbanStatus)} className="w-full">
          <TabsList className="bg-muted/40 w-full sm:w-auto grid grid-cols-3 sm:flex justify-start h-auto p-1 gap-1">
            {COLUMNS.map(col => {
              const count = filteredStories.filter(s => columnOf(s) === col).length;
              return (
                <TabsTrigger key={col} value={col} className="data-[state=active]:bg-background data-[state=active]:font-semibold flex-row py-1 px-1 sm:px-4 text-xs sm:text-sm font-medium rounded-md gap-1 sm:gap-2 min-w-0 whitespace-nowrap">
                  {col}
                  <Badge variant="secondary" className="h-5 px-1 sm:px-2 text-xs bg-muted/80 text-muted-foreground font-normal rounded-full">
                    {count}
                  </Badge>
                </TabsTrigger>
              );
            })}
          </TabsList>

          {COLUMNS.map(col => {
            const statusStories = sortStories(filteredStories.filter(s => columnOf(s) === col), col);
            const deletableStories = statusStories.filter((s) => canDeleteStory(me as any, s));
            const allSelected = deletableStories.length > 0 && deletableStories.every((s) => selectedIds.has(s.id));
            const selectedInTab = deletableStories.filter((s) => selectedIds.has(s.id));
            const lateHere = col === 'Done' ? 0 : statusStories.filter((s) => dueWords(s).group === 'Late').length;
            const toggleSelectAll = () => {
              setSelectedIds((prev) => {
                const next = new Set(prev);
                if (allSelected) {
                  deletableStories.forEach((s) => next.delete(s.id));
                } else {
                  deletableStories.forEach((s) => next.add(s.id));
                }
                return next;
              });
            };
            return (
              <TabsContent key={col} value={col} className="space-y-2 focus-visible:outline-none">
                <div className="flex items-start justify-between gap-2 px-1">
                  <p className="min-w-0 text-sm text-muted-foreground" data-testid="tab-help">
                    <b className="text-foreground">{col}: {statusStories.length} {statusStories.length === 1 ? 'story' : 'stories'}</b>{lateHere > 0 && <b className="text-destructive"> · {lateHere} late</b>}
                    {' · '}{STATUS_HELP[col].means}{board !== 'given' && STATUS_HELP[col].next ? ` ${STATUS_HELP[col].next}` : ''}
                  </p>
                  {deletableStories.length > 0 && (
                    <Button variant="ghost" size="sm" className="h-8 shrink-0 px-2 text-xs text-muted-foreground" aria-pressed={selecting}
                      onClick={() => { if (selecting) setSelectedIds(new Set()); setSelecting(!selecting); }}>
                      {selecting ? "Done selecting" : "Select"}
                    </Button>
                  )}
                </div>
                {col === 'Done' && (hiddenOldRoutines > 0 || showOldRoutines) && (
                  <button type="button" onClick={() => setShowOldRoutines(!showOldRoutines)} className="text-xs text-muted-foreground underline min-h-[32px]" data-testid="toggle-old-routines">
                    {showOldRoutines ? "Hide earlier days' routine copies" : `Show ${hiddenOldRoutines} earlier routine cop${hiddenOldRoutines === 1 ? 'y' : 'ies'} (previous days)`}
                  </button>
                )}
                {selecting && deletableStories.length > 0 && (
                  <div className={cn("flex flex-wrap items-center justify-between gap-2 px-4 py-1")} data-testid={`select-bar-${col}`}>
                    <label className="inline-flex min-h-[40px] items-center gap-2 text-xs font-medium cursor-pointer select-none">
                      <Checkbox
                        checked={allSelected}
                        onCheckedChange={toggleSelectAll}
                        aria-label={`Select all deletable stories in ${col}`}
                        data-testid={`select-all-${col}`}
                      />
                      <span>
                        {allSelected ? `All ${deletableStories.length} selected` : `Select multiple (${deletableStories.length} deletable)`}
                      </span>
                    </label>
                    {selectedIds.size > 0 && (
                      <div className="flex items-center gap-2" data-testid="bulk-delete-bar">
                        <span className="text-xs font-semibold text-foreground">{selectedIds.size} selected{selectedInTab.length !== selectedIds.size ? ` (${selectedInTab.length} here)` : ""}</span>
                        <Button
                          variant="destructive"
                          size="sm"
                          className="h-8 text-xs gap-2"
                          disabled={isBulkDeleting}
                          onClick={() => setConfirmBulkDelete(true)}
                          data-testid="bulk-delete-button"
                        >
                          <Trash2 className="h-4 w-4" />
                          Delete {selectedIds.size}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 text-xs"
                          onClick={() => setSelectedIds(new Set())}
                          data-testid="bulk-delete-clear"
                        >
                          Clear
                        </Button>
                      </div>
                    )}
                  </div>
                )}
                {statusStories.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-12 border border-dashed rounded-xl bg-muted/5">
                    <CheckCircle2 className="h-8 w-8 text-muted-foreground/60 mb-2" />
                    <p className="text-sm font-medium text-muted-foreground text-center px-4">{STATUS_HELP[col].empty}</p>
                    {board === 'mine' && boardCounts.mine === 0 && (boardCounts.assigned > 0 || (canPickPeople && boardCounts.all > 0)) && (
                      <p className="text-xs text-muted-foreground mt-1">
                        Nothing you made for yourself yet.{' '}
                        {boardCounts.assigned > 0 && <button type="button" className="text-foreground underline" onClick={() => openBoard('assigned')}>See Assigned to me ({boardCounts.assigned})</button>}
                        {boardCounts.assigned > 0 && canPickPeople && ' · '}
                        {canPickPeople && <button type="button" className="text-foreground underline"onClick={() => openBoard('all')}>See the Team ({boardCounts.all})</button>}
                      </p>
                    )}
                  </div>
                ) : (
                  <>
                  {statusStories.slice(0, limit).map((story, index) => {
                    const due = dueWords(story);
                    const newGroup = index === 0 || dueWords(statusStories[index - 1]).group !== due.group;
                    const deadlineStatus = getDeadlineStatus(story);
                    const deadlineStyle = DEADLINE_STYLES[deadlineStatus];
                    const bottleneck = getStoryBottleneck(story);
                    // The deadline badge already says "Overdue"; don't show the same thing twice
                    // the due words already say it is late
                    const visibleBottleneck = bottleneck && bottleneck.type !== 'Overdue' ? bottleneck : null;

                    // Find user profile details
                    const matchedUser = users.find((u: any) => 
                      isAssignedTo(story, u)
                    );

                    const clientName = clientMap.get(partyId(story)) || "Unknown Client";
                    const canDel = canDeleteStory(me as any, story);
                    const isPicked = selectedIds.has(story.id);

                    return (
                      <Fragment key={story.id}>
                      {newGroup && <h2 className={cn("pt-1 text-sm font-semibold", due.group === 'Late' ? "text-destructive" : "text-foreground")} data-testid="story-group">{due.group}</h2>}
                      <Card
                        onClick={() => handleStoryClick(story)}
                        className={cn(
                          "rounded-xl border-border bg-card shadow-none cursor-pointer transition-colors hover:bg-muted/30",
                          deadlineStyle.cardClass,
                          isPicked && "ring-2 ring-ring"
                        )}
                        data-testid="story-row"
                      >
                        <CardContent className="px-4 py-2 sm:py-4 flex items-start gap-4">
                          {selecting && (
                            <label className="-ml-2 -mt-1 flex h-10 w-10 shrink-0 items-center justify-center cursor-pointer" onClick={(e) => e.stopPropagation()}>
                              <Checkbox
                                checked={isPicked}
                                disabled={!canDel}
                                onCheckedChange={() => canDel && toggleSelectStory(story.id)}
                                aria-label={canDel ? `Select ${story.title}` : `Cannot delete ${story.title}`}
                                title={canDel ? "Select to bulk delete" : "Only the assigner or a founder can delete this story"}
                                data-testid={`select-story-${story.id}`}
                              />
                            </label>
                          )}

                          <div className="flex-1 min-w-0 flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
                            <div className="flex-1 min-w-0 space-y-1">
                              <ClientTag id={partyId(story)} name={clientName} />
                              <h3 className={cn("text-base font-semibold leading-6 text-foreground break-words line-clamp-2", deadlineStyle.titleClass)} title={story.title}>
                                {story.title}
                              </h3>
                              {preview(story) && <p className="text-sm text-muted-foreground line-clamp-2 break-words" data-testid="story-preview">{preview(story)}</p>}

                              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                                <span className={cn("inline-flex items-center gap-1", due.tone === 'late' ? "text-destructive font-semibold" : due.tone === 'soon' ? "text-amber-700 dark:text-amber-300 font-semibold" : "")} data-testid="due-words">
                                  <Clock className="h-4 w-4" />
                                  {due.text}
                                </span>
                                {visibleBottleneck && (
                                  <span className={cn("inline-flex items-center gap-1 rounded-md border px-2 py-1 font-medium",
                                    visibleBottleneck.severity === 'high' ? 'border-destructive/30 bg-destructive/10 text-destructive' :
                                    visibleBottleneck.severity === 'medium' ? 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300' :
                                    'border-border bg-muted text-muted-foreground')}>
                                    <AlertTriangle className="h-3 w-3" />
                                    {visibleBottleneck.type === 'Blocked' ? (visibleBottleneck.days > 0 ? visibleBottleneck.description : 'Blocked') : visibleBottleneck.description}
                                  </span>
                                )}
                                {isAssignedByOther(story) && !(story as any).acceptedAt && (
                                  <span className="rounded-md border border-amber-500/40 px-2 py-1 font-medium text-amber-700 dark:text-amber-300" data-testid="not-accepted">
                                    Not accepted yet
                                  </span>
                                )}
                                {story.recurringTaskId && story.occurrenceDate && (
                                  <span className="rounded-md border border-border px-2 py-1" data-testid="routine-day">
                                    {story.occurrenceDate === todayYmd ? "Today's copy" : `${format(new Date(story.occurrenceDate + 'T12:00:00'), 'd MMM')} copy`}
                                  </span>
                                )}
                                {story.priority === 'High' && <span className="font-medium text-destructive">High priority</span>}
                                {!!story.progressPercent && <span>{story.progressPercent}% done</span>}
                                <span className="inline-flex items-center gap-2 min-w-0">
                                  {(board === 'me' || board === 'mine') ? (
                                    // my own board: the name would be mine on every card, so only say who gave it
                                    <span data-testid="assigned-by">{assignedByLabel(story, users).replace(/^by /, 'Given by ').replace(/^Self$/, 'Added by you')}</span>
                                  ) : matchedUser ? (
                                    <>
                                      <Avatar className="h-5 w-5">
                                        <AvatarImage src={matchedUser.avatarUrl || undefined} alt={`${matchedUser.firstName} ${matchedUser.lastName}`} />
                                        <AvatarFallback className="bg-muted text-foreground text-xs">
                                          {matchedUser.firstName?.[0]}
                                        </AvatarFallback>
                                      </Avatar>
                                      <span className="font-medium text-foreground">{matchedUser.firstName} {matchedUser.lastName}</span>
                                      <span data-testid="assigned-by">{assignedByLabel(story, users)}</span>
                                    </>
                                  ) : (
                                    <>
                                      <User className="h-4 w-4" />
                                      <span>{assigneeName(story, users)}</span>
                                    </>
                                  )}
                                </span>
                              </div>
                            </div>

                            {/* Status and details */}
                            <div className="flex items-center justify-between gap-2 shrink-0 sm:justify-end" onClick={(e) => e.stopPropagation()}>
                              <select
                                value={columnOf(story)}
                                onChange={(e) => handleStoryMove(story.id, e.target.value as KanbanStatus)}
                                data-testid="card-status"
                                aria-label={`Status of ${story.title}`}
                                className="h-10 text-sm bg-background border border-border rounded-md px-2 focus:ring-1 focus:ring-ring outline-none cursor-pointer"
                              >
                                {isBacklog(story) && <option value="Backlog" disabled>Backlog</option>}
                                {STATUSES.filter((c) => !(c === 'To Do' && isBacklog(story))).map((c) => <option key={c} value={c}>{c}</option>)}
                              </select>
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                      </Fragment>
                    );
                  })}
                  {statusStories.length > limit && (
                    <Button variant="outline" className="w-full h-10" onClick={() => setLimit((n) => n + PAGE)} data-testid="show-more">
                      Show {Math.min(PAGE, statusStories.length - limit)} more ({statusStories.length - limit} left)
                    </Button>
                  )}
                  </>
                )}
              </TabsContent>
            );
          })}
        </Tabs>
      ) : (
        <div className="flex flex-col pb-4 h-[calc(100dvh-360px)] min-h-[360px]">
          {(hiddenOldRoutines > 0 || showOldRoutines) && (
            <button type="button" onClick={() => setShowOldRoutines(!showOldRoutines)} className="self-start text-xs text-muted-foreground underline min-h-[32px] mb-1">
              {showOldRoutines ? "Hide earlier days' routine copies in Done" : `Done hides ${hiddenOldRoutines} earlier routine cop${hiddenOldRoutines === 1 ? 'y' : 'ies'} · show`}
            </button>
          )}
          <div className="flex-1 min-h-0">
            <KanbanBoard
              stories={filteredStories}
              onStoryMove={handleStoryMove}
              onStoryClick={handleStoryClick}
            />
          </div>
        </div>
      )}

      <StoryModal
        story={selectedStory}
        client={selectedClient}
        open={isDetailsOpen}
        onOpenChange={setIsDetailsOpen}
      />

      <CreateStoryModal
        open={isCreateOpen}
        onOpenChange={setIsCreateOpen}
      />

      <AlertDialog open={confirmBulkDelete} onOpenChange={setConfirmBulkDelete}>
        <AlertDialogContent className="macos-panel">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {selectedIds.size} selected stor{selectedIds.size === 1 ? 'y' : 'ies'}?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently remove the selected stories and their comments. Repeating task copies removed here will be skipped for their day. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isBulkDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={isBulkDeleting}
              onClick={() => {
                const ids = Array.from(selectedIds);
                bulkDeleteStories(ids, {
                  onSuccess: () => {
                    setSelectedIds(new Set());
                    setConfirmBulkDelete(false);
                  },
                });
              }}
              data-testid="confirm-bulk-delete"
            >
              {isBulkDeleting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              Delete {selectedIds.size}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
