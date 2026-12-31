import { ROLES, ROLE_LABELS, roleOf } from "@shared/roles";
import { useTeamAnalytics } from "@/lib/queries";
import { useCanManageTeam, useCanViewTeamStats } from "@/lib/auth";
import { RestrictedNotice } from "@/components/RestrictedNotice";

import { Loader2, Users, CheckCircle2, Clock, AlertCircle } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";

function TeamPerformanceContent() {
  const { data: teamStats, isLoading } = useTeamAnalytics();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-[50vh]">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  // Calculate some aggregate metrics
  const totalAssigned = teamStats?.reduce((acc: number, stat: any) => acc + stat.totalAssigned, 0) || 0;
  const totalCompleted = teamStats?.reduce((acc: number, stat: any) => acc + stat.completed, 0) || 0;
  const totalOverdue = teamStats?.reduce((acc: number, stat: any) => acc + stat.overdue, 0) || 0;

  return (
    <div className="max-w-[1400px] mx-auto space-y-6">

          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-foreground">Team Performance</h1>

          <div className="grid grid-cols-1 [&>*]:min-w-0 gap-4 sm:grid-cols-3">
            {[
              { label: "Total Assigned Tasks", value: totalAssigned, icon: Users },
              { label: "Total Completed", value: totalCompleted, icon: CheckCircle2 },
              { label: "Total Overdue", value: totalOverdue, icon: AlertCircle },
            ].map((k) => (
              <Card key={k.label}>
                <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 p-4 pb-1">
                  <CardTitle className="text-sm font-medium text-muted-foreground">{k.label}</CardTitle>
                  <k.icon className="h-4 w-4 shrink-0 text-muted-foreground" />
                </CardHeader>
                <CardContent className="p-4 pt-0">
                  <div className="text-2xl font-semibold tabular-nums">{k.value}</div>
                </CardContent>
              </Card>
            ))}
          </div>

          <div className="grid grid-cols-1 [&>*]:min-w-0 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {teamStats?.map((stat: any) => (
              <Card key={stat.user.id}>
                <CardContent className="p-4">
                  <div className="flex items-center gap-4 mb-4">
                    <Avatar className="h-10 w-10 rounded-full">
                      <AvatarImage src={stat.user.profileImageUrl || `https://api.dicebear.com/7.x/initials/svg?seed=${stat.user.firstName}`} />
                      <AvatarFallback>{(stat.user.firstName || 'U').charAt(0)}</AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <h3 className="text-base font-semibold truncate">{stat.user.firstName} {stat.user.lastName}</h3>
                      <p className="text-xs text-muted-foreground capitalize">{ROLE_LABELS[roleOf(stat.user)]}</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <p className="text-xs text-muted-foreground">Assigned</p>
                      <p className="text-xl font-semibold tabular-nums">{stat.totalAssigned}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Completed</p>
                      <p className="text-xl font-semibold tabular-nums">{stat.completed}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Overdue</p>
                      <p className={`text-xl font-semibold tabular-nums ${stat.overdue > 0 ? "text-red-600 dark:text-red-300" : ""}`}>{stat.overdue}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Est. Hours</p>
                      <p className="text-xl font-semibold tabular-nums">{stat.totalEstimatedHours}h</p>
                    </div>
                  </div>

                  {/* Progress bar */}
                  <div className="mt-4 space-y-2">
                    <div className="flex justify-between text-xs font-medium">
                      <span>Completion Rate</span>
                      <span>{stat.totalAssigned > 0 ? Math.round((stat.completed / stat.totalAssigned) * 100) : 0}%</span>
                    </div>
                    <div className="h-2 w-full bg-secondary rounded-full overflow-hidden">
                      <div 
                        className="h-full bg-green-500 rounded-full transition-all duration-500"
                        style={{ width: `${stat.totalAssigned > 0 ? (stat.completed / stat.totalAssigned) * 100 : 0}%` }}
                      />
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
          
    </div>
  );
}

export default function TeamPerformance() {
  const canView = useCanViewTeamStats();
  if (!canView) return <RestrictedNotice message="Team performance is available to founders and the Chief of Staff only." />;
  return <TeamPerformanceContent />;
}
