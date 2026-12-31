import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { useClients, useStories } from "@/lib/queries";
import { useParties } from "@/lib/parties";
import { Bar, BarChart, ResponsiveContainer, XAxis, YAxis, Tooltip, Cell, PieChart, Pie } from "recharts";
import { ArrowLeft, CheckCircle2, Loader2, Calendar, Lock, Download } from "lucide-react";
import { useLocation } from "wouter";
import { cn } from "@/lib/utils";
import { format } from "date-fns";
import { useCanViewFinance } from "@/lib/auth";

const ROW = "rounded-lg border p-4 sm:p-4 hover:bg-muted/50 transition-colors cursor-pointer";

const TOOLTIP_STYLE = {
  borderRadius: '8px',
  background: 'hsl(var(--popover))',
  color: 'hsl(var(--popover-foreground))',
  border: '1px solid hsl(var(--border))',
};

const STAGE_BADGE: Record<string, string> = {
  Hot: 'bg-red-500/10 text-red-700 dark:text-red-300',
  Warm: 'bg-orange-500/10 text-orange-700 dark:text-orange-300',
  Cold: 'bg-blue-500/10 text-blue-700 dark:text-blue-300',
};

function Stat({ label, value, valueClass }: { label: string; value: React.ReactNode; valueClass?: string }) {
  return (
    <Card className="shadow-none">
      <CardContent className="p-4 sm:p-6">
        <p className="text-sm text-muted-foreground">{label}</p>
        <p className={cn("text-2xl font-semibold tabular-nums break-words", valueClass)}>{value}</p>
      </CardContent>
    </Card>
  );
}

function Section({ title, children }: { title: React.ReactNode; children: React.ReactNode }) {
  return (
    <Card className="shadow-none">
      <CardHeader className="p-4 sm:p-6">
        <CardTitle className="text-base flex items-center gap-2">{title}</CardTitle>
      </CardHeader>
      <CardContent className="p-4 pt-0 sm:p-6 sm:pt-0">{children}</CardContent>
    </Card>
  );
}

export function RevenueInsight() {
  const [, setLocation] = useLocation();
  const { data: clients = [], isLoading } = useClients();
  const canViewFinance = useCanViewFinance();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-[50vh]">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!canViewFinance) {
    return (
      <div className="flex flex-col items-center justify-center h-[50vh] gap-4 text-center">
        <Lock className="h-12 w-12 text-muted-foreground" />
        <h2 className="text-xl font-semibold">Access Restricted</h2>
        <p className="text-muted-foreground">Revenue data is only visible to founders and accountants.</p>
        <Button variant="outline" onClick={() => setLocation('/')}>Go to Dashboard</Button>
      </div>
    );
  }

  const totalRevenue = clients.reduce((acc: any, c: any) => acc + Number(c.revenueTotal || 0), 0);
  const sortedClients = [...clients].sort((a: any, b: any) => Number(b.revenueTotal || 0) - Number(a.revenueTotal || 0));

  const revenueData = clients.map((c: any) => ({
    name: c.name.split(' ')[0],
    revenue: Number(c.revenueTotal || 0),
    fullName: c.name
  }));

  const stageRevenue = [
    { name: 'Hot', value: clients.filter((c: any) => c.stage === 'Hot').reduce((acc: any, c: any) => acc + Number(c.revenueTotal || 0), 0), color: '#ef4444' },
    { name: 'Warm', value: clients.filter((c: any) => c.stage === 'Warm').reduce((acc: any, c: any) => acc + Number(c.revenueTotal || 0), 0), color: '#f97316' },
    { name: 'Cold', value: clients.filter((c: any) => c.stage === 'Cold').reduce((acc: any, c: any) => acc + Number(c.revenueTotal || 0), 0), color: '#3b82f6' },
  ];

  const exportCSV = () => {
    const rows = [
      ['Client', 'Industry', 'Stage', 'Expected Revenue (₹)', 'Received Revenue (₹)', 'Collection %'],
      ...clients.map((c: any) => [
        c.name,
        c.industry,
        c.stage,
        Number(c.expectedRevenue || 0),
        Number(c.revenueTotal || 0),
        Number(c.expectedRevenue) > 0 ? ((Number(c.revenueTotal) / Number(c.expectedRevenue)) * 100).toFixed(1) + '%' : '0%'
      ])
    ];
    const csv = rows.map(r => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `revenue-report-${new Date().toISOString().slice(0,10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-wrap items-center gap-4">
        <Button variant="ghost" size="icon" onClick={() => setLocation('/')} data-testid="button-back" aria-label="Back to dashboard">
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <h1 className="flex-1 min-w-0 text-2xl font-semibold tracking-tight">Revenue Breakdown</h1>
        <Button variant="outline" size="sm" className="gap-2" onClick={exportCSV}>
          <Download className="h-4 w-4" />
          Export CSV
        </Button>
      </div>

      <div className="grid grid-cols-1 [&>*]:min-w-0 gap-4 sm:gap-4 md:grid-cols-3">
        <Stat label="Total Revenue" value={`₹${totalRevenue.toLocaleString('en-IN')}`} />
        <Stat label="Avg per Client" value={`₹${Math.round(totalRevenue / (clients.length || 1)).toLocaleString('en-IN')}`} />
        <Stat label="Top Client" value={sortedClients[0]?.name.split(' ')[0] || 'N/A'} />
      </div>

      <div className="grid grid-cols-1 [&>*]:min-w-0 gap-4 xl:grid-cols-2">
        <Section title="Revenue by Client">
          <div className="h-[300px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={revenueData} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
                <XAxis dataKey="name" stroke="#888888" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis width={52} stroke="#888888" fontSize={12} tickLine={false} axisLine={false} tickFormatter={(value) => `₹${value/1000}k`} />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  formatter={(value: number) => [`₹${value.toLocaleString('en-IN')}`, 'Revenue']}
                />
                <Bar dataKey="revenue" fill="hsl(var(--chart-2))" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Section>

        <Section title="Revenue by Stage">
          <div className="h-[250px] relative">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={stageRevenue} cx="50%" cy="50%" innerRadius={60} outerRadius={90} paddingAngle={4} dataKey="value" stroke="none">
                  {stageRevenue.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  formatter={(value: number) => [`₹${value.toLocaleString('en-IN')}`, 'Revenue']}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="flex flex-wrap justify-center gap-x-6 gap-y-2">
            {stageRevenue.map((item) => (
              <div key={item.name} className="flex flex-col items-center gap-1">
                <div className="w-3 h-3 rounded-full" style={{ backgroundColor: item.color }} />
                <span className="text-xs font-medium">{item.name}</span>
                <span className="text-xs text-muted-foreground">₹{item.value.toLocaleString('en-IN')}</span>
              </div>
            ))}
          </div>
        </Section>
      </div>

      <Section title="All Clients by Revenue">
        <div className="space-y-2">
          {sortedClients.map((client, index) => (
            <div key={client.id} className={cn(ROW, "flex items-center gap-4")} onClick={() => setLocation(`/clients/${client.id}`)} data-testid={`revenue-client-${client.id}`}>
              <span className="w-6 shrink-0 text-sm text-muted-foreground tabular-nums">{index + 1}</span>
              <div className="flex-1 min-w-0">
                <p className="font-medium truncate">{client.name}</p>
                <p className="text-sm text-muted-foreground truncate">{client.industry}</p>
              </div>
              <div className="flex shrink-0 flex-col-reverse items-end gap-1 sm:flex-row sm:items-center sm:gap-4">
                <Badge variant="outline" className={cn("border-0", STAGE_BADGE[client.stage] ?? 'bg-muted text-foreground/80')}>
                  {client.stage}
                </Badge>
                <p className="font-semibold tabular-nums">₹{Number(client.revenueTotal || 0).toLocaleString('en-IN')}</p>
              </div>
            </div>
          ))}
        </div>
      </Section>
    </div>
  );
}

export function ClientsInsight() {
  const [, setLocation] = useLocation();
  const { data: clients = [], isLoading } = useClients();
  const { data: stories = [] } = useStories();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-[50vh]">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  const hotClients = clients.filter((c: any) => c.stage === 'Hot');
  const warmClients = clients.filter((c: any) => c.stage === 'Warm');
  const coldClients = clients.filter((c: any) => c.stage === 'Cold');

  const getClientStories = (clientId: string) => stories.filter((s: any) => s.clientId === clientId);
  const getClientProgress = (clientId: string) => {
    const clientStories = getClientStories(clientId);
    if (clientStories.length === 0) return 0;
    return Math.round(clientStories.reduce((acc: any, s: any) => acc + Number(s.progressPercent || 0), 0) / clientStories.length);
  };

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" onClick={() => setLocation('/')} data-testid="button-back" aria-label="Back to dashboard">
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">Active Clients</h1>
      </div>

      <div className="grid grid-cols-3 [&>*]:min-w-0 gap-4 sm:gap-4">
        <Stat label="Hot Clients" value={hotClients.length} valueClass="text-red-600 dark:text-red-300" />
        <Stat label="Warm Clients" value={warmClients.length} valueClass="text-orange-600 dark:text-orange-300" />
        <Stat label="Cold Clients" value={coldClients.length} valueClass="text-blue-600 dark:text-blue-300" />
      </div>

      {[
        { title: 'Hot Clients', clients: hotClients, dot: 'bg-red-500' },
        { title: 'Warm Clients', clients: warmClients, dot: 'bg-orange-500' },
        { title: 'Cold Clients', clients: coldClients, dot: 'bg-blue-500' }
      ].map(({ title, clients: stageClients, dot }) => stageClients.length > 0 && (
        <Section key={title} title={<><span className={cn("w-3 h-3 rounded-full", dot)} />{title}</>}>
          <div className="space-y-2 @container">
            {stageClients.map((client: any) => {
              const progress = getClientProgress(client.id);
              const storyCount = getClientStories(client.id).length;
              return (
                <div key={client.id} className={cn(ROW, "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 @xl:grid-cols-[minmax(0,1fr)_8rem_8rem]")} onClick={() => setLocation(`/clients/${client.id}`)} data-testid={`client-row-${client.id}`}>
                  <div className="min-w-0">
                    <p className="font-medium truncate">{client.name}</p>
                    <p className="text-sm text-muted-foreground truncate">{client.industry} • {storyCount} stories</p>
                  </div>
                  <p className="font-semibold tabular-nums text-right @xl:col-start-3 @xl:row-start-1">₹{Number(client.revenueTotal || 0).toLocaleString('en-IN')}</p>
                  <div className="col-span-2 @xl:col-span-1 @xl:col-start-2 @xl:row-start-1">
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-muted-foreground">Progress</span>
                      <span className="font-medium">{progress}%</span>
                    </div>
                    <Progress value={progress} className="h-2" />
                  </div>
                </div>
              );
            })}
          </div>
        </Section>
      ))}
    </div>
  );
}

export function StoriesInsight() {
  const [, setLocation] = useLocation();
  const { data: stories = [], isLoading } = useStories();
  const { labelOf, pathOf } = useParties();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-[50vh]">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  const pendingStories = stories.filter((s: any) => s.status !== 'Done');
  const todoStories = stories.filter((s: any) => s.status === 'To Do');
  const inProgressStories = stories.filter((s: any) => s.status === 'In Progress');
  const reviewStories = stories.filter((s: any) => s.status === 'Review');


  const priorityOrder = { 'High': 0, 'Medium': 1, 'Low': 2 };
  // `??`, not `||`: High is 0 and must stay first
  const rank = (p: string) => priorityOrder[p as keyof typeof priorityOrder] ?? 1;
  const sortedPending = [...pendingStories].sort((a: any, b: any) => {
    const priorityDiff = rank(a.priority) - rank(b.priority);
    if (priorityDiff !== 0) return priorityDiff;
    if (a.dueDate && b.dueDate) return new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime();
    return 0;
  });

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" onClick={() => setLocation('/')} data-testid="button-back" aria-label="Back to dashboard">
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">Pending Stories</h1>
      </div>

      <div className="grid grid-cols-2 [&>*]:min-w-0 gap-4 sm:gap-4 lg:grid-cols-4">
        <Stat label="Total Pending" value={pendingStories.length} />
        <Stat label="To Do" value={todoStories.length} />
        <Stat label="In Progress" value={inProgressStories.length} />
        <Stat label="In Review" value={reviewStories.length} />
      </div>

      <Section title="All Pending Stories (by Priority)">
        <div className="space-y-2 @container">
          {sortedPending.map((story) => (
            <div key={story.id} className={cn(ROW, "flex flex-col gap-2 @2xl:flex-row @2xl:items-center @2xl:gap-4")} onClick={() => setLocation(pathOf(story))} data-testid={`story-row-${story.id}`}>
              <div className="flex-1 min-w-0">
                <p className="font-medium break-words @2xl:truncate">{story.title}</p>
                <p className="text-sm text-muted-foreground truncate">{labelOf(story)}</p>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 @2xl:shrink-0 @2xl:flex-nowrap">
                <Badge variant="outline" className={cn(
                  "w-20 justify-center border-0",
                  story.priority === 'High' ? 'bg-red-500/10 text-red-700 dark:text-red-300' :
                  story.priority === 'Medium' ? 'bg-yellow-500/10 text-yellow-700 dark:text-yellow-300' :
                  'bg-muted text-foreground/80'
                )}>
                  {story.priority}
                </Badge>
                <Badge variant="outline" className={cn(
                  "w-24 justify-center whitespace-nowrap border-0",
                  story.status === 'To Do' ? 'bg-muted text-foreground/80' :
                  story.status === 'In Progress' ? 'bg-blue-500/10 text-blue-700 dark:text-blue-300' :
                  story.status === 'Blocked' ? 'bg-red-500/10 text-red-700 dark:text-red-300' :
                  'bg-purple-500/10 text-purple-700 dark:text-purple-300'
                )}>
                  {story.status}
                </Badge>
                <span className="flex w-20 items-center gap-1 text-sm text-muted-foreground whitespace-nowrap">
                  <Calendar className="h-3 w-3 shrink-0" />
                  {story.dueDate ? format(new Date(story.dueDate), 'MMM d') : 'No date'}
                </span>
                <div className="w-20">
                  <p className="mb-1 text-xs font-medium">{story.progressPercent || 0}%</p>
                  <Progress value={Number(story.progressPercent) || 0} className="h-2" />
                </div>
              </div>
            </div>
          ))}
          {sortedPending.length === 0 && (
            <div className="text-center py-8 text-muted-foreground">
              <CheckCircle2 className="h-12 w-12 mx-auto mb-4 text-green-500" />
              <p>All stories are completed!</p>
            </div>
          )}
        </div>
      </Section>
    </div>
  );
}

export function CompletionInsight() {
  const [, setLocation] = useLocation();
  const { data: stories = [], isLoading } = useStories();
  const { data: clients = [] } = useClients();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-[50vh]">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  const totalStories = stories.length;
  const completedStories = stories.filter((s: any) => s.status === 'Done');
  const completionRate = Math.round((completedStories.length / totalStories) * 100) || 0;

  const clientCompletion = clients.map((client: any) => {
    const clientStories = stories.filter((s: any) => s.clientId === client.id);
    const completed = clientStories.filter((s: any) => s.status === 'Done').length;
    const total = clientStories.length;
    return {
      name: client.name.split(' ')[0],
      fullName: client.name,
      id: client.id,
      completed,
      pending: total - completed,
      total,
      rate: total > 0 ? Math.round((completed / total) * 100) : 0
    };
  }).filter((c: any) => c.total > 0).sort((a: any, b: any) => b.rate - a.rate);

  const statusDistribution = [
    { name: 'Done', value: stories.filter((s: any) => s.status === 'Done').length, color: '#22c55e' },
    { name: 'In Progress', value: stories.filter((s: any) => s.status === 'In Progress').length, color: '#3b82f6' },
    { name: 'Review', value: stories.filter((s: any) => s.status === 'Review').length, color: '#a855f7' },
    { name: 'To Do', value: stories.filter((s: any) => s.status === 'To Do').length, color: '#94a3b8' },
  ];

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" onClick={() => setLocation('/')} data-testid="button-back" aria-label="Back to dashboard">
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">Completion Rate</h1>
      </div>

      <div className="grid grid-cols-2 [&>*]:min-w-0 gap-4 sm:gap-4 lg:grid-cols-4">
        <Card className="shadow-none">
          <CardContent className="p-4 sm:p-6">
            <div className="relative h-32 w-32 mx-auto">
              <svg className="w-full h-full transform -rotate-90">
                <circle cx="64" cy="64" r="56" stroke="currentColor" strokeWidth="12" fill="none" className="text-border" />
                <circle cx="64" cy="64" r="56" stroke="currentColor" strokeWidth="12" fill="none" strokeDasharray={`${completionRate * 3.52} 352`} strokeLinecap="round" className="text-green-500 transition-all duration-1000" />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-2xl font-semibold">{completionRate}%</span>
                <span className="text-xs text-muted-foreground">Complete</span>
              </div>
            </div>
          </CardContent>
        </Card>
        <Stat label="Completed" value={completedStories.length} valueClass="text-green-600 dark:text-green-300" />
        <Stat label="Pending" value={totalStories - completedStories.length} />
        <Stat label="Total Stories" value={totalStories} />
      </div>

      <div className="grid grid-cols-1 [&>*]:min-w-0 gap-4 xl:grid-cols-2">
        <Section title="Status Distribution">
          <div className="h-[250px] relative">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={statusDistribution} cx="50%" cy="50%" innerRadius={60} outerRadius={90} paddingAngle={4} dataKey="value" stroke="none">
                  {statusDistribution.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip contentStyle={TOOLTIP_STYLE} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="flex justify-center gap-4 flex-wrap">
            {statusDistribution.map((item) => (
              <div key={item.name} className="flex items-center gap-2">
                <div className="w-3 h-3 rounded-full" style={{ backgroundColor: item.color }} />
                <span className="text-xs">{item.name}: {item.value}</span>
              </div>
            ))}
          </div>
        </Section>

        <Section title="Completion by Client">
          <div className="h-[300px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={clientCompletion} layout="vertical" margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                <XAxis type="number" domain={[0, 100]} fontSize={12} stroke="#888888" tickFormatter={(value) => `${value}%`} />
                <YAxis type="category" dataKey="name" width={80} fontSize={12} stroke="#888888" />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  formatter={(value: number) => [`${value}%`, 'Completion Rate']}
                />
                <Bar dataKey="rate" fill="hsl(var(--chart-2))" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Section>
      </div>

      <Section title="Client Progress Details">
        <div className="space-y-2 @container">
          {clientCompletion.map((client: any) => (
            <div key={client.id} className={cn(ROW, "flex flex-col gap-2 @lg:flex-row @lg:items-center @lg:gap-4")} onClick={() => setLocation(`/clients/${client.id}`)} data-testid={`completion-client-${client.id}`}>
              <div className="flex-1 min-w-0">
                <p className="font-medium truncate">{client.fullName}</p>
                <p className="text-sm text-muted-foreground">{client.completed} of {client.total} stories completed</p>
              </div>
              <div className="w-full @lg:w-48 @lg:shrink-0">
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-muted-foreground">Progress</span>
                  <span className="font-medium">{client.rate}%</span>
                </div>
                <Progress value={client.rate} className="h-2" />
              </div>
            </div>
          ))}
        </div>
      </Section>
    </div>
  );
}
