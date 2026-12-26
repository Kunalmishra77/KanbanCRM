import { roleOf } from "@shared/roles";
import { Link, useLocation, useSearch } from "wouter";
import { InstallAppButton } from "@/components/InstallAppButton";
import { LayoutDashboard, Users, KanbanSquare, Settings, LogOut, ChevronLeft, ChevronRight, Search, Building2, Target, Megaphone, Menu, X, Wallet, Activity, TrendingUp, CalendarClock, Repeat, BadgeIndianRupee, Plus, Home, MoreHorizontal, Headset, MessageCircle } from "lucide-react";
import { useIsFounder, useCanManageTeam, useCanViewPayroll, useCanViewTeamStats, usePerm } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { useStories } from "@/lib/queries";
import { isWaiting } from "@/lib/boards";
import { useAuth as useAuthUser } from "@/lib/auth";
import { useEffect, useState } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { NotificationsDropdown } from "@/components/NotificationsDropdown";
import { AnnouncementGate } from "@/components/AnnouncementGate";
import agentixLogo from "@/assets/agentix-logo.png";
import agentixLogoDark from "@/assets/agentix-logo-dark.png";

interface SidebarProps {
  mobileOpen: boolean;
  onMobileClose: () => void;
}

export function Sidebar({ mobileOpen, onMobileClose }: SidebarProps) {
  const [location] = useLocation();
  const search = useSearch();
  const [collapsed, setCollapsed] = useState(false);
  const { user: me } = useAuthUser();
  const { data: allStories = [] } = useStories() as { data: any[] };
  // Stories somebody gave this person that they have not accepted yet
  const waitingCount = allStories.filter((s) => isWaiting(s, me as any)).length;
  const boardParam = new URLSearchParams(search).get("board");
  const isFounder = useIsFounder();
  const canManageInternal = usePerm("manageInternal");
  const canManageTeam = useCanManageTeam();
  const canViewTeamStats = useCanViewTeamStats();
  const canViewPayroll = useCanViewPayroll();
  const canViewSales = usePerm("viewSales");
  const canUseDesk = usePerm("leadDeskAccess");

  const allNavItems = [
    { group: "Work", icon: MessageCircle, label: "Daily update", href: "/update", access: "all" },
    { group: "Work", icon: LayoutDashboard, label: "Dashboard", href: "/", access: "all" },
    // One menu item: inside, a switch picks Mine / Assigned to me / Assigned by me / Team. The red count = new work to accept.
    { group: "Work", icon: KanbanSquare, label: "My Work", href: "/global-kanban", access: "all", badge: waitingCount },
    { group: "Pipeline", icon: Users, label: "Clients", href: "/clients", access: "all" },
    { group: "Pipeline", icon: Target, label: "Leads", href: "/leads", access: "all" },
    { group: "Pipeline", icon: Headset, label: "Lead Desk", href: "/desk", access: "desk" },
    { group: "Pipeline", icon: BadgeIndianRupee, label: "Sales", href: "/sales", access: "sales" },
    { group: "People", icon: CalendarClock, label: "Employee Services", href: "/services", access: "all" },
    { group: "People", icon: Megaphone, label: "Announcements", href: "/announcements", access: "all" },
    { group: "People", icon: Wallet, label: "Salary & Incentives", href: "/salary", access: "payroll" },
    { group: "People", icon: TrendingUp, label: "Team Performance", href: "/team", access: "stats" },
    { group: "Company", icon: Building2, label: "Internal", href: "/internal", access: "internal" },
    { group: "Company", icon: Activity, label: "Audit Log", href: "/audit-log", access: "team" },
  ];

  const navItems = allNavItems.filter(item => {
    if (item.access === "founder") return isFounder;
    if (item.access === "internal") return canManageInternal;
    if (item.access === "team") return canManageTeam;
    if (item.access === "stats") return canViewTeamStats;
    if (item.access === "payroll") return canViewPayroll;
    if (item.access === "sales") return canViewSales;
    if (item.access === "desk") return canUseDesk;
    return true;
  });

  const groups = Array.from(new Set(navItems.map((item) => item.group)));

  // Escape closes the drawer
  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onMobileClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileOpen, onMobileClose]);

  const renderSidebar = (collapsed: boolean) => (
    <aside
      className={cn(
        "h-dvh flex flex-col transition-[width] duration-200 macos-sidebar",
        collapsed ? "w-[72px]" : "w-[260px]"
      )}
    >
      {/* Logo Area */}
      <div className="h-16 shrink-0 flex items-center justify-between px-4 mb-2 pt-[env(safe-area-inset-top)] box-content">
        {!collapsed && (
          <div className="flex items-center gap-2">
            <img src={agentixLogo} alt="AGENTiX" className="h-12 w-auto dark:hidden" />
            <img src={agentixLogoDark} alt="AGENTiX" className="h-12 w-auto hidden dark:block" />
          </div>
        )}
        {collapsed && (
          <div className="mx-auto">
            <img src={agentixLogo} alt="AGENTiX" className="h-10 w-10 object-contain dark:hidden" />
            <img src={agentixLogoDark} alt="AGENTiX" className="h-10 w-10 object-contain hidden dark:block" />
          </div>
        )}
        {!collapsed && (
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setCollapsed(!collapsed)}
            aria-label="Collapse sidebar"
            className="h-8 w-8 rounded-md text-muted-foreground hover:text-foreground hidden lg:inline-flex"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
        )}
        {/* Mobile close button */}
        <Button
          variant="ghost"
          size="icon"
          onClick={onMobileClose}
          aria-label="Close menu"
          className="h-8 w-8 rounded-md text-muted-foreground hover:text-foreground lg:hidden"
        >
          <X className="h-4 w-4" />
        </Button>
      </div>
      {collapsed && (
        <div className="px-3 mb-2 hidden lg:flex justify-center">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setCollapsed(!collapsed)}
            aria-label="Expand sidebar"
            className="h-8 w-8 rounded-md text-muted-foreground hover:text-foreground "
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      )}

      {/* Navigation: scrolls on its own, so Settings below is always reachable */}
      <nav className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 pb-3 no-scrollbar" aria-label="Sidebar">
        {groups.map((group, groupIndex) => (
          <div key={group} className={cn("space-y-0.5", groupIndex > 0 && (collapsed ? "mt-2 border-t pt-2" : "mt-4"))}>
            {!collapsed && <p className="px-3 pb-1 text-xs font-medium text-muted-foreground">{group}</p>}
            {navItems.filter((item) => item.group === group).map((item) => {
              const [path, query] = item.href.split("?");
              const itemBoard = query ? new URLSearchParams(query).get("board") : null;
              const isActive = itemBoard
                ? location.startsWith(path)
                : location === item.href || (item.href !== '/' && location.startsWith(item.href));
              const badge = (item as any).badge as number | undefined;
              return (
                <Link key={item.href} href={item.href} onClick={onMobileClose} className="block rounded-md" aria-current={isActive ? "page" : undefined} aria-label={collapsed ? item.label : undefined} title={collapsed ? item.label : undefined}>
                  <div
                    className={cn(
                      "flex items-center min-h-9 px-3 rounded-md text-sm cursor-pointer transition-colors group relative",
                      isActive
                        ? "bg-primary/10 text-primary font-semibold"
                        : "text-sidebar-foreground font-medium hover:bg-foreground/5 hover:text-foreground"
                    )}
                  >
                    <item.icon className={cn(
                      "h-[18px] w-[18px] shrink-0 transition-colors",
                      isActive ? "text-primary" : "text-muted-foreground group-hover:text-foreground",
                      collapsed ? "mx-auto" : "mr-3"
                    )} />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                    {!!badge && (
                      <span
                        className={cn("rounded-full bg-destructive text-destructive-foreground text-xs font-semibold leading-none min-w-[20px] h-5 px-1 inline-flex items-center justify-center",
                          collapsed ? "absolute top-0 right-0" : "ml-auto")}
                        data-testid="nav-waiting-count"
                        aria-label={`${badge} waiting for you to accept`}
                      >{badge}</span>
                    )}
                  </div>
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Bottom Actions */}
      <div className="shrink-0 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-sidebar-border space-y-2">
        <Link href="/settings" onClick={onMobileClose} className="block rounded-md" aria-current={location.startsWith("/settings") ? "page" : undefined} aria-label={collapsed ? "Settings" : undefined} title={collapsed ? "Settings" : undefined}>
          <div
            className={cn(
              "flex items-center min-h-9 px-3 rounded-md text-sm font-medium cursor-pointer transition-colors",
              location.startsWith("/settings") ? "bg-primary/10 text-primary" : "text-sidebar-foreground hover:bg-foreground/5 hover:text-foreground",
              collapsed && "justify-center px-0"
            )}
          >
            <Settings className="h-[18px] w-[18px]" />
            {!collapsed && <span className="ml-3">Settings</span>}
          </div>
        </Link>
        {/* Phones: installing the app lives in this menu (the top bar stays light) */}
        <div className="sm:hidden"><InstallAppButton variant="card" /></div>
      </div>
    </aside>
  );

  return (
    <>
      {/* Fixed column from 1024px up; below that the menu is a drawer */}
      <div className="hidden lg:block shrink-0 sticky top-0 left-0 z-50 h-dvh">
        {renderSidebar(collapsed)}
      </div>

      {/* Mobile overlay + drawer */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-black/50"
            onClick={onMobileClose}
            aria-hidden="true"
          />
          {/* Drawer */}
          <div className="relative z-10 h-full max-w-[85vw]" role="dialog" aria-modal="true" aria-label="Navigation menu">
            {renderSidebar(false)}
          </div>
        </div>
      )}
    </>
  );
}

import { useAuth } from "@/lib/auth";
import { GlobalSearch } from "./GlobalSearch";

interface TopBarProps {
  onMenuClick: () => void;
}

export function TopBar({ onMenuClick }: TopBarProps) {
  const { user, logout } = useAuth();
  const [, setLocation] = useLocation();

  return (
    <header className="h-[calc(3.5rem+env(safe-area-inset-top))] pt-[env(safe-area-inset-top)] sticky top-0 z-40 shrink-0 flex items-center justify-between gap-2 px-3 sm:px-6 lg:px-8 bg-background border-b">
      <div className="flex items-center gap-2 sm:gap-3 flex-1 min-w-0 max-w-xl">
        {/* Tablets have neither the sidebar column nor the phone bottom bar */}
        <Button variant="ghost" size="icon" onClick={onMenuClick} aria-label="Open menu" className="hidden sm:inline-flex lg:hidden shrink-0">
          <Menu className="h-5 w-5" />
        </Button>
        {/* Global Search */}
        <div className="w-full min-w-0 max-w-sm">
          <GlobalSearch />
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        <div className="hidden sm:block"><InstallAppButton /></div>
        <NotificationsDropdown />
        <AnnouncementGate />

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" aria-label="Account menu" className="rounded-full h-9 w-9 p-0 border-border ml-1">
              <Avatar className="h-9 w-9">
                <AvatarImage src={user?.profileImageUrl || undefined} />
                <AvatarFallback>{user?.firstName?.charAt(0) || 'U'}</AvatarFallback>
              </Avatar>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56 macos-panel rounded-xl p-2 mt-2">
            <DropdownMenuLabel className="px-2 py-1.5">
              <div className="flex flex-col space-y-1">
                <p className="text-sm font-medium leading-none">{user?.firstName} {user?.lastName}</p>
                <p className="text-xs leading-none text-muted-foreground">{user?.email}</p>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator className="bg-border" />
            <DropdownMenuItem
              className="rounded-lg cursor-pointer focus:bg-primary/10 focus:text-primary"
              onClick={() => setLocation("/settings")}
            >
              Profile
            </DropdownMenuItem>
            <DropdownMenuItem
              className="rounded-lg cursor-pointer focus:bg-primary/10 focus:text-primary"
              onClick={() => setLocation("/settings")}
            >
              Settings
            </DropdownMenuItem>
            <DropdownMenuSeparator className="bg-border" />
            <DropdownMenuItem
              className="rounded-lg cursor-pointer text-destructive focus:bg-destructive/10 focus:text-destructive"
              onClick={logout}
            >
              <LogOut className="mr-2 h-4 w-4" />
              Log out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}


/**
 * The bottom bar on phones: the places used all day, one big "+" for a new story, and "More" for the full menu.
 * Hidden from tablets up, where the top bar has a menu button (and from 1024px the sidebar is shown).
 */
export function MobileNav({ onMore, onAdd }: { onMore: () => void; onAdd: () => void }) {
  const [location] = useLocation();
  const { user: me } = useAuthUser();
  const { data: allStories = [] } = useStories() as { data: any[] };
  const waiting = allStories.filter((s) => isWaiting(s, me as any)).length;
  const canSales = usePerm("viewSales");
  const canDesk = usePerm("leadDeskAccess");
  const simpleRole = ["employee", "hr", "accountant"].includes(roleOf(me as any));
  const items = [
    simpleRole ? { icon: MessageCircle, label: "Update", href: "/update", badge: 0 } : { icon: Home, label: "Home", href: "/", badge: 0 },
    { icon: KanbanSquare, label: "My Work", href: "/global-kanban", badge: waiting },
  ];
  const right = canDesk ? { icon: Headset, label: "Desk", href: "/desk", badge: 0 } : canSales ? { icon: BadgeIndianRupee, label: "Sales", href: "/sales", badge: 0 } : { icon: Target, label: "Leads", href: "/leads", badge: 0 };
  const isOn = (href: string) => (href === "/" ? location === "/" : location.startsWith(href));
  const tab = (t: { icon: any; label: string; href: string; badge: number }) => (
    <Link key={t.href} href={t.href}>
      <div className={cn("flex flex-col items-center justify-center gap-0.5 min-h-[56px] relative", isOn(t.href) ? "text-primary" : "text-muted-foreground")} data-testid={`mnav-${t.label}`} aria-current={isOn(t.href) ? "page" : undefined}>
        <t.icon className="h-6 w-6" />
        <span className="text-xs font-medium leading-none">{t.label}</span>
        {t.badge > 0 && <span className="absolute top-1.5 left-1/2 ml-2 rounded-full bg-destructive text-destructive-foreground text-xs font-semibold leading-none min-w-[18px] h-[18px] px-1 inline-flex items-center justify-center">{t.badge}</span>}
      </div>
    </Link>
  );
  return (
    <nav className="sm:hidden fixed bottom-0 inset-x-0 z-40 border-t bg-card pb-[env(safe-area-inset-bottom)]" aria-label="Main" data-testid="mobile-nav">
      <div className="grid grid-cols-5 items-center">
        {items.map(tab)}
        <div className="flex justify-center">
          <button type="button" onClick={onAdd} aria-label="Add a story" data-testid="mnav-add"
            className="-mt-5 h-14 w-14 rounded-full bg-primary text-primary-foreground shadow-md flex items-center justify-center active:scale-95 transition-transform">
            <Plus className="h-7 w-7" />
          </button>
        </div>
        {tab(right)}
        <button type="button" onClick={onMore} className="flex flex-col items-center justify-center gap-0.5 min-h-[56px] text-muted-foreground" data-testid="mnav-More">
          <MoreHorizontal className="h-6 w-6" />
          <span className="text-xs font-medium leading-none">More</span>
        </button>
      </div>
    </nav>
  );
}
