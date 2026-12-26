import { Switch, Route, useLocation } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/not-found";
import Layout from "@/components/Layout";
import Login from "@/pages/Login";
import { AuthProvider, useAuth } from "@/lib/auth";
import { startPersistedCache } from "@/lib/persistCache";
import { useLiveSync } from "@/lib/liveSync";
import { rememberScreen } from "@/lib/lastScreen";
import { syncServerTime } from "@/lib/serverTime";
import { useEffect, useState, lazy, Suspense } from "react";
import { roleOf } from "@shared/roles";
import AlarmGate from "@/components/AlarmGate";
import UpdateWatcher from "@/components/UpdateWatcher";
import AlarmEnable from "@/components/AlarmEnable";

// Each page is its own chunk so the first screen only downloads what it shows
const Dashboard = lazy(() => import("@/pages/Dashboard"));
const DailyChat = lazy(() => import("@/pages/DailyChat"));
const Alarm = lazy(() => import("@/pages/Alarm"));
const GlobalKanban = lazy(() => import("@/pages/GlobalKanban"));
const Clients = lazy(() => import("@/pages/Clients"));
const ClientDetail = lazy(() => import("@/pages/ClientDetail"));
const Settings = lazy(() => import("@/pages/Settings"));
const Internal = lazy(() => import("@/pages/Internal"));
const Leads = lazy(() => import("@/pages/Leads"));
const Sales = lazy(() => import("@/pages/Sales"));
const LeadDesk = lazy(() => import("@/pages/LeadDesk"));
const LeadDetail = lazy(() => import("@/pages/LeadDetail"));
const Announcements = lazy(() => import("@/pages/Announcements"));
const SalaryIncentives = lazy(() => import("@/pages/SalaryIncentives"));
const AuditLog = lazy(() => import("@/pages/AuditLog"));
const TeamPerformance = lazy(() => import("@/pages/TeamPerformance"));
const EmployeeServices = lazy(() => import("@/pages/EmployeeServices"));
const RecurringTasks = lazy(() => import("@/pages/RecurringTasks"));
const RevenueInsight = lazy(() => import("@/pages/Insights").then((m) => ({ default: m.RevenueInsight })));
const ClientsInsight = lazy(() => import("@/pages/Insights").then((m) => ({ default: m.ClientsInsight })));
const StoriesInsight = lazy(() => import("@/pages/Insights").then((m) => ({ default: m.StoriesInsight })));
const CompletionInsight = lazy(() => import("@/pages/Insights").then((m) => ({ default: m.CompletionInsight })));

// Wrapper to protect routes
function ProtectedRoute({ component: Component, bare, ...rest }: any) {
  const { user, isLoading } = useAuth();
  const [, setLocation] = useLocation();

  useEffect(() => {
    if (!isLoading && !user) {
      setLocation("/auth");
    }
  }, [user, isLoading, setLocation]);

  if (isLoading) return null; // Or a loading spinner

  if (!user) return null;
  startPersistedCache(user.id); // once per person: shows the last lists at once while fresh ones load

  const checkIn = <AlarmGate />;
  if (bare) return <>{checkIn}<Suspense fallback={null}><Component {...rest} /></Suspense></>; // full-screen pages (the chat)
  return (
    <Layout>
      {checkIn}
      <div className="px-4 pt-3 md:px-8"><AlarmEnable /></div>
      <Suspense fallback={<div className="h-[50vh] flex items-center justify-center text-sm text-muted-foreground">Loading…</div>}>
        <Component {...rest} />
      </Suspense>
    </Layout>
  );
}

// Employees land on the simple daily chat; the full app is still one tap away
function Home() {
  const { user } = useAuth();
  const [, setLocation] = useLocation();
  // Only when the app is opened: later taps on "Dashboard" go to the dashboard
  const [toChat] = useState(() => {
    if (sessionStorage.getItem("crm-landed")) return false;
    const pref = localStorage.getItem("crm-home"); // "chat" | "dashboard", chosen by the person
    return pref ? pref === "chat" : ["employee", "hr", "accountant"].includes(roleOf(user));
  });
  useEffect(() => { sessionStorage.setItem("crm-landed", "1"); if (toChat) setLocation("/update"); }, [toChat, setLocation]);
  return toChat ? null : <Dashboard />;
}

function Router() {
  return (
    <Switch>
      <Route path="/auth" component={Login} />
      
      <Route path="/alarm">
        <ProtectedRoute component={Alarm} bare />
      </Route>
      <Route path="/update">
        <ProtectedRoute component={DailyChat} bare />
      </Route>
      <Route path="/">
        <ProtectedRoute component={Home} />
      </Route>
      <Route path="/global-kanban">
        <ProtectedRoute component={GlobalKanban} />
      </Route>
      <Route path="/clients">
        <ProtectedRoute component={Clients} />
      </Route>
      <Route path="/clients/:id">
        <ProtectedRoute component={ClientDetail} />
      </Route>
      <Route path="/insights/revenue">
        <ProtectedRoute component={RevenueInsight} />
      </Route>
      <Route path="/insights/clients">
        <ProtectedRoute component={ClientsInsight} />
      </Route>
      <Route path="/insights/stories">
        <ProtectedRoute component={StoriesInsight} />
      </Route>
      <Route path="/insights/completion">
        <ProtectedRoute component={CompletionInsight} />
      </Route>
      <Route path="/settings">
        <ProtectedRoute component={Settings} />
      </Route>
      <Route path="/internal">
        <ProtectedRoute component={Internal} />
      </Route>
      <Route path="/leads">
        <ProtectedRoute component={Leads} />
      </Route>
      <Route path="/desk">
        <ProtectedRoute component={LeadDesk} />
      </Route>
      <Route path="/sales">
        <ProtectedRoute component={Sales} />
      </Route>
      <Route path="/leads/:id">
        <ProtectedRoute component={LeadDetail} />
      </Route>
      <Route path="/announcements">
        <ProtectedRoute component={Announcements} />
      </Route>
      <Route path="/salary">
        <ProtectedRoute component={SalaryIncentives} />
      </Route>
      <Route path="/audit-log">
        <ProtectedRoute component={AuditLog} />
      </Route>
      <Route path="/team">
        <ProtectedRoute component={TeamPerformance} />
      </Route>
      <Route path="/services">
        <ProtectedRoute component={EmployeeServices} />
      </Route>
      <Route path="/recurring">
        <ProtectedRoute component={RecurringTasks} />
      </Route>

      <Route component={NotFound} />
    </Switch>
  );
}

function LiveSync() {
  const [path] = useLocation();
  useEffect(() => rememberScreen(path), [path]); // tells Anant what you were looking at
  const { user } = useAuth();
  useEffect(() => { void syncServerTime(); const t = setInterval(() => void syncServerTime(), 10 * 60_000); return () => clearInterval(t); }, []);
  useLiveSync(!!user);
  return null;
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <TooltipProvider>
          <Toaster />
          <LiveSync />
          <UpdateWatcher />
          <Router />
        </TooltipProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App;
