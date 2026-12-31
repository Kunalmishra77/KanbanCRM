import { DragDropContext, Droppable, DropResult } from "@hello-pangea/dnd";
import type { Story } from "@shared/schema";
import { partyId } from "@shared/party";
import { useParties } from "@/lib/parties";
import { sortStories } from "@/lib/storyOrder";
import { STATUS_HELP, COLUMNS, columnOf, isBacklog } from "@/lib/storyWords";
import { useToast } from "@/hooks/use-toast";

export type KanbanStatus = 'To Do' | 'In Progress' | 'Blocked' | 'Review' | 'Done';
import { StoryCard } from "./StoryCard";
import { cn } from "@/lib/utils";
import { useState, useMemo, useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

interface KanbanBoardProps {
  stories: Story[];
  onStoryMove: (storyId: string, newStatus: KanbanStatus) => void;
  onStoryClick: (story: Story) => void;
}

export function KanbanBoard({ stories, onStoryMove, onStoryClick }: KanbanBoardProps) {
  const [localStories, setLocalStories] = useState(stories);
  const { toast } = useToast();
  const [shown, setShown] = useState<Record<string, number>>({});
  const pendingMoves = useRef<Set<string>>(new Set());

  // Which sides have columns out of view (shows a fade and a scroll button there)
  const scroller = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ left: false, right: false });
  const measure = () => {
    const el = scroller.current;
    if (!el) return;
    const left = el.scrollLeft > 4;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
    setMore((m) => (m.left === left && m.right === right ? m : { left, right }));
  };
  useEffect(() => {
    measure();
    const el = scroller.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const scrollColumns = (dir: 1 | -1) => scroller.current?.scrollBy({ left: dir * scroller.current.clientWidth * 0.8, behavior: 'smooth' });

  // Clients and leads, so every card can name who it is for
  const { parties } = useParties();
  const clientMap = useMemo(() => new Map(parties.map((p) => [p.id, p.label])), [parties]);

  // Sync with props, but preserve pending optimistic updates
  useEffect(() => {
    setLocalStories(prevLocal => {
      return stories.map(story => {
        // If this story has a pending move, keep our local version
        if (pendingMoves.current.has(story.id)) {
          const localVersion = prevLocal.find(s => s.id === story.id);
          if (localVersion) {
            // Check if server caught up
            if (localVersion.status === story.status) {
              pendingMoves.current.delete(story.id);
            }
            return localVersion;
          }
        }
        return story;
      });
    });
  }, [stories]);

  const onDragEnd = (result: DropResult) => {
    const { destination, source, draggableId } = result;

    if (!destination) return;
    if (
      destination.droppableId === source.droppableId &&
      destination.index === source.index
    ) {
      return;
    }

    // Backlog fills itself by date: nothing is dropped into it, and a passed date keeps a story out of To Do
    const dragged = localStories.find((s) => s.id === draggableId);
    if (destination.droppableId === 'Backlog' || !dragged) return;
    const newStatus = destination.droppableId as KanbanStatus;
    if (newStatus === 'To Do' && isBacklog({ status: 'To Do', dueDate: dragged.dueDate })) {
      toast({ title: "Set a new date first", description: "Open the story and give it a new due date to move it back to To Do." });
      return;
    }

    // Mark as pending
    pendingMoves.current.add(draggableId);

    // Optimistic update - instant!
    setLocalStories(prev =>
      prev.map(s => s.id === draggableId ? { ...s, status: newStatus } : s)
    );

    // Trigger API call
    onStoryMove(draggableId, newStatus);
  };

  return (
    <DragDropContext onDragEnd={onDragEnd}>
      <div className="relative h-full min-w-0">
        <div ref={scroller} onScroll={measure} className="flex h-full gap-4 2xl:gap-4 overflow-x-auto pb-4 snap-x snap-mandatory sm:snap-none visible-scrollbar items-start">
          {COLUMNS.map((status) => {
            const columnStories = sortStories(localStories.filter((s: Story) => columnOf(s) === status), status);

            return (
              // Phones: one column at a time with the next one peeking. Wider: the five share the width.
              <div key={status} className="w-[85vw] shrink-0 sm:w-auto sm:flex-1 sm:basis-0 sm:min-w-[260px] flex flex-col snap-center h-full">
                {/* Column Header */}
                <div className="flex items-center justify-between mb-2 px-2 shrink-0">
                  <h3 className="font-semibold text-sm text-foreground flex items-center gap-2">
                    <span className={cn(
                      "w-2 h-2 rounded-full",
                      status === 'Backlog' ? "bg-rose-400" :
                        status === 'To Do' ? "bg-muted-foreground/60" :
                        status === 'In Progress' ? "bg-blue-500" :
                          status === 'Blocked' ? "bg-destructive" :
                            status === 'Review' ? "bg-amber-500" :
                              "bg-emerald-500"
                    )} />
                    {status}
                  </h3>
                  <span className="text-xs font-medium text-muted-foreground">
                    {columnStories.length}
                  </span>
                </div>

                <p className="px-2 mb-2 text-xs text-muted-foreground shrink-0">{STATUS_HELP[status].means}</p>

                {/* Droppable zone — internal scroll for stories, hidden scrollbar */}
                <Droppable droppableId={status} isDropDisabled={status === 'Backlog'}>
                  {(provided, snapshot) => (
                    <div
                      {...provided.droppableProps}
                      ref={provided.innerRef}
                      className={cn(
                        "rounded-xl p-2 min-h-[120px] transition-colors flex-1 overflow-y-auto no-scrollbar flex flex-col",
                        snapshot.isDraggingOver ? "bg-muted ring-2 ring-ring/40" : "bg-muted/40"
                      )}
                    >
                      {columnStories.slice(0, shown[status] ?? 50).map((story: Story, index: number) => (
                        <StoryCard
                          key={story.id}
                          story={story}
                          index={index}
                          onClick={onStoryClick}
                          clientName={clientMap.get(partyId(story))}
                        />
                      ))}
                      {provided.placeholder}
                      {columnStories.length > (shown[status] ?? 50) && (
                        <button type="button" onClick={() => setShown((n) => ({ ...n, [status]: (n[status] ?? 50) + 50 }))} className="min-h-[40px] shrink-0 rounded-lg border border-border bg-background text-sm" data-testid={`board-more-${status}`}>
                          Show more ({columnStories.length - (shown[status] ?? 50)} left)
                        </button>
                      )}
                    </div>
                  )}
                </Droppable>
              </div>
            );
          })}
        </div>
        {(['left', 'right'] as const).filter((side) => more[side]).map((side) => (
          <div key={side} className={cn("pointer-events-none absolute inset-y-0 flex w-12 items-center from-background to-transparent",
            side === 'left' ? "left-0 justify-start bg-gradient-to-r" : "right-0 justify-end bg-gradient-to-l")}>
            <button type="button" onClick={() => scrollColumns(side === 'left' ? -1 : 1)} aria-label={`Scroll columns ${side}`}
              className="pointer-events-auto inline-flex h-10 w-10 items-center justify-center rounded-full border border-border bg-background text-foreground">
              {side === 'left' ? <ChevronLeft className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            </button>
          </div>
        ))}
      </div>
    </DragDropContext>
  );
}
