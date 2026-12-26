import { useRef } from "react";
import { Draggable } from "@hello-pangea/dnd";
import { Card, CardContent } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Clock, AlertTriangle, CheckCircle2 } from "lucide-react";
import type { Story } from "@shared/schema";
import { cn } from "@/lib/utils";
import { format, differenceInHours } from "date-fns";
import { getStoryBottleneck } from "@/lib/bottleneck";
import { useUsers } from "@/lib/queries";
import { assigneeName, assignedByLabel } from "@/lib/assignee";

interface StoryCardProps {
  story: Story;
  index: number;
  onClick: (story: Story) => void;
  clientName?: string;
}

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

export function StoryCard({ story, index, onClick, clientName }: StoryCardProps) {
  const { data: users = [] } = useUsers();
  const resolvedName = assigneeName(story, users as any[]);
  const assignee = resolvedName !== "Unassigned" ? { name: resolvedName, avatarUrl: undefined as string | undefined } : undefined;
  const by = assignedByLabel(story as any, users as any[]);
  const byLong = assignedByLabel(story as any, users as any[], true);
  const status = getDeadlineStatus(story);
  const styles = DEADLINE_STYLES[status];

  const priorityLabel = story.priority === 'Medium' ? 'Med' : story.priority || "—";
  const bottleneck = getStoryBottleneck(story);

  const clickStart = useRef({ x: 0, y: 0, time: 0 });
  const isMouseDownOnCard = useRef(false);

  const handleStart = (clientX: number, clientY: number) => {
    clickStart.current = { x: clientX, y: clientY, time: Date.now() };
    isMouseDownOnCard.current = true;
  };

  const handleEnd = (clientX: number, clientY: number) => {
    if (!isMouseDownOnCard.current) return;
    isMouseDownOnCard.current = false;

    const deltaX = Math.abs(clientX - clickStart.current.x);
    const deltaY = Math.abs(clientY - clickStart.current.y);
    const deltaTime = Date.now() - clickStart.current.time;
    if (deltaX < 5 && deltaY < 5 && deltaTime < 300) {
      onClick(story);
    }
  };

  return (
    <Draggable draggableId={story.id} index={index}>
      {(provided, snapshot) => (
        <div
          ref={provided.innerRef}
          {...provided.draggableProps}
          {...provided.dragHandleProps}
          className={cn(
            "mb-3 group outline-none",
            snapshot.isDragging && "z-50 opacity-95"
          )}
          style={provided.draggableProps.style}
          onMouseDown={(e) => {
            (provided.dragHandleProps as any)?.onMouseDown?.(e);
            handleStart(e.clientX, e.clientY);
          }}
          onMouseUp={(e) => {
            (provided.dragHandleProps as any)?.onMouseUp?.(e);
            handleEnd(e.clientX, e.clientY);
          }}
          onTouchStart={(e) => {
            (provided.dragHandleProps as any)?.onTouchStart?.(e);
            const touch = e.touches[0];
            if (touch) handleStart(touch.clientX, touch.clientY);
          }}
          onTouchEnd={(e) => {
            (provided.dragHandleProps as any)?.onTouchEnd?.(e);
            const touch = e.changedTouches[0];
            if (touch) handleEnd(touch.clientX, touch.clientY);
          }}
        >
          <Card
            className={cn(
              "rounded-xl border-border bg-card shadow-none cursor-grab group-active:cursor-grabbing",
              // Status stripe: the bottleneck wins over the deadline
              bottleneck
                ? bottleneck.color.includes('red') ? "border-l-4 border-l-destructive"
                  : bottleneck.color.includes('orange') || bottleneck.color.includes('yellow') ? "border-l-4 border-l-amber-500" : ""
                : styles.cardClass,
              snapshot.isDragging && "ring-2 ring-ring"
            )}
          >
            <CardContent className="p-3 space-y-2">
              <h4 className={cn(
                "text-sm font-semibold leading-snug line-clamp-3 break-words",
                styles.titleClass || "text-foreground"
              )} title={story.title}>
                {story.title}
              </h4>

              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                {status === 'done' && (
                  <CheckCircle2 className="h-3.5 w-3.5 text-muted-foreground" />
                )}
                {story.dueDate && (
                  <span className={cn("inline-flex items-center gap-1", styles.dateClass)}>
                    <Clock className="h-3 w-3" />
                    {format(new Date(story.dueDate), "MMM d")}
                  </span>
                )}
                {bottleneck && (
                  <span className={cn("inline-flex items-center gap-1 rounded-md border px-1.5 font-medium whitespace-nowrap", bottleneck.color)}>
                    <AlertTriangle className="h-3 w-3" />
                    {bottleneck.type}
                  </span>
                )}
                {!bottleneck && styles.badge && (
                  <span className={cn("inline-flex items-center rounded-md border px-1.5 font-medium whitespace-nowrap", styles.badge.className)}>
                    {styles.badge.icon}
                    {styles.badge.label}
                  </span>
                )}
                <span className={cn(story.priority === 'High' && "font-medium text-foreground")}>{priorityLabel}</span>
              </div>

              {(clientName || story.tags.length > 0) && (
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                  {clientName && <span className="max-w-full truncate font-medium text-foreground/80" title={clientName}>{clientName}</span>}
                  {story.tags.map(tag => (
                    <span key={tag} className="max-w-[140px] truncate rounded bg-muted px-1.5" title={tag}>{tag}</span>
                  ))}
                </div>
              )}

              {assignee && (
                <div className="flex items-center justify-end gap-1.5 min-w-0" title={`Assigned to ${assignee.name}${byLong ? ` · ${byLong}` : ""}`}>
                  {by && <span className="text-xs text-muted-foreground truncate" data-testid="card-assigned-by">{by}</span>}
                  <Avatar className="h-6 w-6 shrink-0">
                    <AvatarImage src={assignee.avatarUrl} />
                    <AvatarFallback className="text-xs bg-muted text-foreground">
                      {assignee.name.charAt(0)}
                    </AvatarFallback>
                  </Avatar>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </Draggable>
  );
}
