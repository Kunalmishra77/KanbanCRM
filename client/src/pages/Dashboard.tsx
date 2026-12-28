import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useClients, useStories, useUsers, useRevenueTargets, useUpsertRevenueTarget, useLeads } from "@/lib/queries";
import { Bar, BarChart, ResponsiveContainer, XAxis, YAxis, Tooltip, Cell, PieChart, Pie, Legend } from "recharts";
import { TrendingUp, Users, Briefcase, Loader2, IndianRupee, UserMinus, Pencil, Gift } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useAuth, useCanViewFinance, useCanManageTeam, useCanViewPayroll, useIsFounder, useCanViewOverview, usePerm } from "@/lib/auth";
import { useLocation } from "wouter";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import type { Client, Story } from "@shared/schema";
import { useState, useMemo, type ReactNode, type KeyboardEvent } from "react";
import { useSalaryRecords, useIncentives } from "@/lib/queries";
import { format, subMonths } from "date-fns";
import { MyWork } from "@/components/MyWork";
import { FounderOverview } from "@/components/FounderOverview";
import { perms } from "@shared/roles";
import { AnnouncementTicker } from "@/components/AnnouncementTicker";
import { SalesGlance } from "@/components/SalesToday";
import { AttendanceCalendar } from "@/components/AttendanceCalendar";

const TOOLTIP_STYLE = {
  borderRadius: '8px',
  background: 'hsl(var(--popover))', color: 'hsl(var(--popover-foreground))', border: '1px solid hsl(var(--border))',
  fontSize: '12px',
} as const;
const AXIS = 'hsl(var(--muted-foreground))';
const EXPECTED_FILL = 'hsl(var(--muted-foreground) / 0.35)';

export default function Dashboard() {
  const { user } = useAuth();
  const canViewFinance = useCanViewFinance();
  const canManageTeam = useCanManageTeam();
  const isFounderUser = useIsFounder();
  const canSetTargets = usePerm("setRevenueTargets");
  const canViewOverview = useCanViewOverview();
  const canViewPayroll = useCanViewPayroll();
  const [, setLocation] = useLocation();
  const { data: clients = [], isLoading: isLoadingClients } = useClients() as { data: Client[], isLoading: boolean };
  const { data: stories = [], isLoading: isLoadingStories } = useStories() as { data: Story[], isLoading: boolean };
  const { data: leads = [] } = useLeads() as { data: any[] };
  const { data: users = [] } = useUsers();
  const { data: revenueTargets = [] } = useRevenueTargets({ enabled: canViewFinance });
  const { mutate: upsertTarget } = useUpsertRevenueTarget();
  type DashTab = 'team' | 'me' | 'business';
  const [tab, setTab] = useState<DashTab | null>(() => {
    try { const v = localStorage.getItem('dashboard-tab'); if (v === 'team' || v === 'me' || v === 'business') return v; } catch { /* private mode */ }
    return null; // nothing chosen yet: each role gets the tab that matters most to it
  });
  const [editingTarget, setEditingTarget] = useState(false);
  const [targetInput, setTargetInput] = useState('');
  const currentPeriod = new Date().toISOString().slice(0, 7); // YYYY-MM
  const currentTarget = (revenueTargets as any[]).find(t => t.period === currentPeriod);

  // Salary & Incentive data (HR/Owner only)
  const { data: allSalaryRecords = [] } = useSalaryRecords(undefined, { enabled: canViewPayroll });
  const { data: allIncentiveRecords = [] } = useIncentives(undefined, { enabled: canViewPayroll });

  const payrollChartData = useMemo(() => {
    if (!canViewPayroll) return [];
    const months = Array.from({ length: 6 }, (_, i) => {
      const d = subMonths(new Date(), 5 - i);
      return format(d, "yyyy-MM");
    });
    return months.map(period => {
      const salary = (allSalaryRecords as any[])
        .filter((r: any) => r.period === period)
        .reduce((s: number, r: any) => s + parseFloat(r.baseSalary || 0), 0);
      const incentive = (allIncentiveRecords as any[])
        .filter((r: any) => r.period === period)
        .reduce((s: number, r: any) => s + parseFloat(r.amount || 0), 0);
      return { period: format(new Date(period + '-01'), "MMM yy"), salary, incentive };
    });
  }, [allSalaryRecords, allIncentiveRecords, canViewPayroll]);

  const currentMonthSalary = (allSalaryRecords as any[])
    .filter((r: any) => r.period === currentPeriod)
    .reduce((s: number, r: any) => s + parseFloat(r.baseSalary || 0), 0);
  const currentMonthIncentives = (allIncentiveRecords as any[])
    .filter((r: any) => r.period === currentPeriod)
    .reduce((s: number, r: any) => s + parseFloat(r.amount || 0), 0);

  if (isLoadingClients || isLoadingStories) {
    return (
      <div className="flex items-center justify-center h-[50vh]">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  const totalExpected = clients.reduce((acc, c) => acc + Number(c.expectedRevenue || 0), 0);
  const totalReceived = clients.reduce((acc, c) => acc + Number(c.revenueTotal || 0), 0);
  const totalClients = clients.length;
  const totalLeads = leads.length;
  const activeLeads = leads.filter(l => l.stage !== 'Won' && l.stage !== 'Lost').length;
  const activeClients = clients.filter(c => c.stage !== 'Dropped').length;
  const collectionRate = totalExpected > 0 ? Math.round((totalReceived / totalExpected) * 100) : 0;

  // One row per client with money on it, biggest first. The list scrolls, so it stays readable with many clients.
  const revenueData = clients
    .map(c => ({
      name: c.name,
      expected: Number(c.expectedRevenue || 0),
      received: Number(c.revenueTotal || 0),
    }))
    .filter(d => d.expected !== 0 || d.received !== 0)
    .sort((a, b) => b.expected - a.expected || b.received - a.received);
  const clientsWithoutRevenue = totalClients - revenueData.length;
  const shortName = (v: string) => (v.length > 14 ? `${v.slice(0, 13)}…` : v);

  const droppedClients = clients.filter(c => c.stage === 'Dropped').length;
  const DAY_MS = 24 * 60 * 60 * 1000;
  const newClientsLast30Days = clients.filter(c => c.createdAt && Date.now() - new Date(c.createdAt as any as string).getTime() <= 30 * DAY_MS).length;
  // Compact rupee formatting for chart axes (₹0, ₹500, ₹1.5k, ₹2L)
  const formatAxisRupees = (v: number) => {
    if (v >= 100000) return `₹${+(v / 100000).toFixed(1)}L`;
    if (v >= 1000) return `₹${+(v / 1000).toFixed(1)}k`;
    return `₹${v}`;
  };

  const statusDistribution = [
    { name: 'Hot', value: clients.filter(c => c.stage === 'Hot').length, color: 'hsl(var(--destructive))' },
    { name: 'Warm', value: clients.filter(c => c.stage === 'Warm').length, color: 'var(--color-amber-400)' },
    { name: 'Cold', value: clients.filter(c => c.stage === 'Cold').length, color: 'var(--color-sky-500)' },
    { name: 'Dropped', value: droppedClients, color: 'hsl(var(--muted-foreground))' },
  ];

  // Tabs: Team (founders, chief of staff, team leads) · My day (everyone) · Business (money and pipeline roles)
  const showTeam = canViewOverview || (perms.isTeamLead(user) && !!(user as any)?.team);
  const showBusiness = canViewFinance || canViewPayroll || canManageTeam;
  const tabs = [
    ...(showTeam ? [{ id: 'team' as const, label: canViewOverview ? 'Team' : `My team · ${(user as any)?.team}` }] : []),
    { id: 'me' as const, label: 'My day' },
    ...(showBusiness ? [{ id: 'business' as const, label: 'Business' }] : []),
  ];
  // Managers open on the team, finance people on the business numbers, everyone else on their own day
  const defaultTab: DashTab = showTeam ? 'team' : canViewFinance && showBusiness ? 'business' : 'me';
  const activeTab = tab && tabs.some((t) => t.id === tab) ? tab : tabs.some((t) => t.id === defaultTab) ? defaultTab : tabs[0].id;
  const pickTab = (t: DashTab) => { setTab(t); try { localStorage.setItem('dashboard-tab', t); } catch { /* private mode */ } };
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const monthLabel = format(new Date(), "MMMM yyyy");
  const salesAllowed = perms.viewSales(user as any);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-foreground">{greeting}, {user?.firstName || 'there'}</h1>
        <p className="text-sm text-muted-foreground">{format(new Date(), 'EEEE, d MMMM')}</p>
      </div>

      <AnnouncementTicker />

      {tabs.length > 1 && (
        <div className="flex gap-1 overflow-x-auto rounded-xl border border-border bg-muted/30 p-1 w-full sm:w-fit" role="tablist" aria-label="Dashboard" data-testid="dashboard-tabs">
          {tabs.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={activeTab === t.id} onClick={() => pickTab(t.id)} data-testid={`dash-tab-${t.id}`}
              className={cn("shrink-0 rounded-lg border px-4 h-9 text-sm transition-colors", activeTab === t.id ? "bg-card border-border text-foreground font-medium" : "border-transparent text-muted-foreground hover:text-foreground")}>
              {t.label}
            </button>
          ))}
        </div>
      )}

      {salesAllowed && activeTab === 'business' && <SalesGlance />}

      {activeTab === 'team' && (
        <>
          <AttendanceCalendar />
          {salesAllowed && <SalesGlance />}
          <FounderOverview title={canViewOverview ? 'Company' : `Team · ${(user as any)?.team}`} stories={stories} />
        </>
      )}

      {activeTab === 'me' && (
        <>
          <AttendanceCalendar mineOnly myId={(user as any)?.id} />
          <MyWork stories={stories} clients={clients} />
        </>
      )}

      {activeTab === 'business' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 [&>*]:min-w-0">
            {canViewFinance && (
              <Kpi title="Expected Revenue" value={`₹${totalExpected.toLocaleString('en-IN')}`} icon={IndianRupee}
                onClick={() => setLocation('/insights/revenue')} testId="stat-card-revenue">
                <KpiLine label="Received Revenue" value={`₹${totalReceived.toLocaleString('en-IN')}`} />
                <p>{collectionRate}% collected</p>
              </Kpi>
            )}
            <Kpi title="Total Clients" value={totalClients} icon={Briefcase} onClick={() => setLocation('/clients')} testId="stat-card-clients">
              <KpiLine label="Active Clients" value={activeClients} />
              <p>+{newClientsLast30Days} new (30d)</p>
            </Kpi>
            <Kpi title="Total Leads" value={totalLeads} icon={Users} onClick={() => setLocation('/leads')} testId="stat-card-leads">
              <KpiLine label="Active Leads" value={activeLeads} />
              <p>Pipeline</p>
            </Kpi>
            <Kpi title="Dropped Clients" value={droppedClients} icon={UserMinus} onClick={() => setLocation('/clients?stage=Dropped')} testId="stat-card-dropped-clients">
              <p>Lost</p>
            </Kpi>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-7 [&>*]:min-w-0">
            {/* Revenue Chart - Owner only */}
            {canViewFinance && <Card className="lg:col-span-4">
              <CardHeader className="p-4 pb-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="text-base">Expected vs Received Revenue</CardTitle>
                  <div className="flex items-center gap-4 text-xs">
                    <div className="flex items-center gap-1.5">
                      <div className="w-3 h-3 rounded" style={{ background: EXPECTED_FILL }} />
                      <span className="text-muted-foreground">Expected</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <div className="w-3 h-3 rounded bg-primary" />
                      <span className="text-muted-foreground">Received</span>
                    </div>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="p-2 sm:p-4 pt-0 sm:pt-0">
                {revenueData.length === 0 ? (
                  <div className="h-[300px] flex flex-col items-center justify-center text-center text-muted-foreground gap-1" data-testid="revenue-chart-empty">
                    <p className="font-medium text-foreground">No revenue recorded yet</p>
                    <p className="text-sm">Add an expected revenue to a client, or log a paid invoice, to see it here.</p>
                  </div>
                ) : (
                  <>
                    <div className="max-h-[360px] overflow-y-auto visible-scrollbar">
                      <div style={{ height: Math.max(240, revenueData.length * 40 + 40) }}>
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={revenueData} layout="vertical" margin={{ top: 0, right: 24, left: 0, bottom: 0 }} barGap={2}>
                            <XAxis type="number" orientation="top" stroke={AXIS} fontSize={12} tickLine={false} axisLine={false} tickFormatter={formatAxisRupees} />
                            <YAxis type="category" dataKey="name" width={104} interval={0} stroke={AXIS} fontSize={12} tickLine={false} axisLine={false} tickFormatter={shortName} />
                            <Tooltip
                              cursor={{ fill: 'hsl(var(--muted-foreground) / 0.12)' }}
                              contentStyle={TOOLTIP_STYLE}
                              formatter={(value: number, name: string) => [`₹${value.toLocaleString('en-IN')}`, name]}
                            />
                            <Bar dataKey="expected" name="Expected" fill={EXPECTED_FILL} radius={[0, 4, 4, 0]} barSize={12} />
                            <Bar dataKey="received" name="Received" fill="hsl(var(--primary))" radius={[0, 4, 4, 0]} barSize={12} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                    {clientsWithoutRevenue > 0 && (
                      <p className="text-xs text-muted-foreground mt-2">{clientsWithoutRevenue} client{clientsWithoutRevenue === 1 ? '' : 's'} with no revenue not shown</p>
                    )}
                  </>
                )}
              </CardContent>
            </Card>}

            {/* Client Health Donut */}
            <Card className={canViewFinance ? "lg:col-span-3" : "lg:col-span-7"}>
              <CardHeader className="p-4 pb-2">
                <CardTitle className="text-base">Client Health</CardTitle>
              </CardHeader>
              <CardContent className="p-4 pt-0">
                <div className="h-[240px] w-full relative">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={statusDistribution}
                        cx="50%"
                        cy="50%"
                        innerRadius={70}
                        outerRadius={100}
                        paddingAngle={4}
                        dataKey="value"
                        stroke="none"
                      >
                        {statusDistribution.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip contentStyle={TOOLTIP_STYLE} />
                    </PieChart>
                  </ResponsiveContainer>
                  {/* Center Label */}
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    <span className="text-3xl font-semibold text-foreground">{activeClients}</span>
                    <span className="text-xs text-muted-foreground">Clients</span>
                  </div>
                </div>
                <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 mt-3">
                  {statusDistribution.map((item) => (
                    <div key={item.name} className="flex items-center gap-1.5 text-xs">
                      <div className="w-2 h-2 rounded-full" style={{ backgroundColor: item.color }} />
                      <span className="text-muted-foreground">{item.name}</span>
                      <span className="font-medium tabular-nums">{item.value}</span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Owner-only: Target vs Achievement */}
          {canViewFinance && (() => {
            const targetAmt = currentTarget ? Number(currentTarget.targetAmount) : 0;
            const achievedPct = targetAmt > 0 ? Math.min((totalReceived / targetAmt) * 100, 100) : 0;
            const monthName = new Date().toLocaleString('default', { month: 'long', year: 'numeric' });
            return (
              <Card>
                <CardHeader className="p-4 pb-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle className="text-base">Target vs Achievement — {monthName}</CardTitle>
                    {canSetTargets && <Button variant="ghost" size="sm" className="h-8 gap-1 text-xs" onClick={() => { setTargetInput(targetAmt ? String(targetAmt) : ''); setEditingTarget(true); }}>
                      <Pencil className="h-3 w-3" /> Set Target
                    </Button>}
                  </div>
                </CardHeader>
                <CardContent className="space-y-3 p-4 pt-0">
                  {editingTarget ? (
                    <div className="flex flex-wrap gap-2 items-center">
                      <span className="text-muted-foreground">₹</span>
                      <Input className="h-8 text-sm flex-1 min-w-[8rem]" placeholder="e.g. 500000" aria-label="Target amount" value={targetInput} onChange={e => setTargetInput(e.target.value)} type="number" />
                      <Button size="sm" className="h-8" onClick={() => { if (targetInput) { upsertTarget({ period: currentPeriod, targetAmount: targetInput }); } setEditingTarget(false); }}>Save</Button>
                      <Button size="sm" variant="ghost" className="h-8" onClick={() => setEditingTarget(false)}>Cancel</Button>
                    </div>
                  ) : targetAmt === 0 ? (
                    <p className="text-sm text-muted-foreground">No target set for this month.</p>
                  ) : (
                    <div className="space-y-2">
                      <div className="flex flex-wrap justify-between gap-2 text-sm">
                        <span className="text-muted-foreground">Revenue Received</span>
                        <span className="font-semibold">₹{totalReceived.toLocaleString('en-IN')} <span className="text-muted-foreground font-normal">/ ₹{targetAmt.toLocaleString('en-IN')}</span></span>
                      </div>
                      <Progress value={achievedPct} className="h-2" />
                      <div className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
                        <span className={cn(achievedPct >= 100 ? "text-green-600 dark:text-green-300 font-medium" : achievedPct >= 70 ? "text-amber-600 dark:text-amber-300" : "text-red-600 dark:text-red-300")}>{achievedPct.toFixed(0)}% of target achieved</span>
                        <span>{achievedPct < 100 ? `₹${(targetAmt - totalReceived).toLocaleString('en-IN')} remaining` : 'Target reached!'}</span>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })()}

          {/* HR/Owner: Leads Pipeline Summary */}
          {canManageTeam && (
            <div className="space-y-3">
              <h2 className="text-lg font-semibold">Leads Pipeline Summary</h2>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 [&>*]:min-w-0">
                {['New', 'Contacted', 'Proposal Sent', 'Negotiation'].map(stage => {
                  const stageLeads = leads.filter(l => l.stage === stage);
                  const totalValue = stageLeads.reduce((acc, l) => acc + Number(l.estimatedValue || 0), 0);
                  return (
                    <Kpi key={stage} title={stage} className={PIPELINE_ACCENT[stage]} value={`₹${totalValue.toLocaleString('en-IN')}`} onClick={() => setLocation(`/leads`)}>
                      <p>{stageLeads.length} leads · estimated value</p>
                    </Kpi>
                  );
                })}
              </div>
            </div>
          )}

          {/* Payroll Summary */}
          {canViewPayroll && (
            <div className="space-y-3">
              <h2 className="text-lg font-semibold">Payroll Overview</h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 [&>*]:min-w-0">
                <Kpi title="This Month Salary" value={`₹${currentMonthSalary.toLocaleString('en-IN')}`} icon={IndianRupee} onClick={() => setLocation('/salary')}>
                  <p>{monthLabel}</p>
                </Kpi>
                <Kpi title="This Month Incentives" value={`₹${currentMonthIncentives.toLocaleString('en-IN')}`} icon={Gift} onClick={() => setLocation('/salary')}>
                  <p>{monthLabel}</p>
                </Kpi>
                <Kpi title="Total Payroll This Month" value={`₹${(currentMonthSalary + currentMonthIncentives).toLocaleString('en-IN')}`} icon={TrendingUp} onClick={() => setLocation('/salary')}>
                  <p>{(users as any[]).length} team members</p>
                </Kpi>
              </div>
              {/* Payroll 6-month chart (only when there is payroll to show) */}
              {payrollChartData.some((d) => d.salary || d.incentive) && <Card>
                <CardHeader className="p-4 pb-2">
                  <CardTitle className="text-base">Monthly Payroll — Last 6 Months</CardTitle>
                </CardHeader>
                <CardContent className="p-2 sm:p-4 pt-0 sm:pt-0">
                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={payrollChartData} margin={{ top: 5, right: 8, left: 0, bottom: 0 }}>
                        <XAxis dataKey="period" fontSize={12} tickLine={false} axisLine={false} stroke={AXIS} dy={8} />
                        <YAxis fontSize={12} tickLine={false} axisLine={false} stroke={AXIS} tickFormatter={formatAxisRupees} />
                        <Tooltip
                          cursor={{ fill: 'hsl(var(--muted-foreground) / 0.12)' }}
                          contentStyle={TOOLTIP_STYLE}
                          formatter={(value: number, name: string) => [`₹${value.toLocaleString('en-IN')}`, name]}
                        />
                        <Legend iconSize={10} wrapperStyle={{ fontSize: '12px' }} />
                        <Bar dataKey="salary" name="Salary" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} maxBarSize={20} />
                        <Bar dataKey="incentive" name="Incentive" fill="hsl(var(--chart-2))" radius={[4, 4, 0, 0]} maxBarSize={20} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </CardContent>
              </Card>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** One flat number card. The whole card opens the list behind the number. */
// The same stage colours as the Leads page
const PIPELINE_ACCENT: Record<string, string> = { New: 'border-t-4 border-t-blue-500', Contacted: 'border-t-4 border-t-purple-500', 'Proposal Sent': 'border-t-4 border-t-orange-500', Negotiation: 'border-t-4 border-t-yellow-500' };

function Kpi({ title, value, icon: Icon, onClick, testId, className = '', children }: { title: string; value: ReactNode; icon?: any; onClick: () => void; testId?: string; className?: string; children?: ReactNode }) {
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); }
  };
  return (
    <Card role="button" tabIndex={0} onClick={onClick} onKeyDown={onKeyDown} data-testid={testId}
      className={`cursor-pointer transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${className}`}>
      <CardContent className="p-3 sm:p-4">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-xs font-medium text-muted-foreground">{title}</h3>
          {Icon && <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />}
        </div>
        <div className="mt-1 text-xl sm:text-2xl font-semibold tabular-nums tracking-tight text-foreground break-words">{value}</div>
        <div className="mt-1 space-y-0.5 text-xs text-muted-foreground">{children}</div>
      </CardContent>
    </Card>
  );
}

function KpiLine({ label, value }: { label: string; value: ReactNode }) {
  return <p>{label} <span className="font-medium text-foreground tabular-nums">{value}</span></p>;
}
