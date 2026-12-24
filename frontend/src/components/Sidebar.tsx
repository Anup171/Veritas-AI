import * as React from "react";
import {
  ChevronDown,
  ChevronRight,
  Clock,
  FileText,
  Search,
  Settings,
  SlidersHorizontal,
  SquarePen,
  Trash2,
  X,
} from "lucide-react";
import { Button, cn } from "@/components/ui";
import type { HistoryItem } from "@/types/research";

interface SidebarProps {
  open: boolean;
  onCloseMobile: () => void;
  history: HistoryItem[];
  activeId: string | null;
  onNewResearch: () => void;
  onSelectHistory: (item: HistoryItem) => void;
  onDeleteHistory: (id: string) => void;
  onClearHistory: () => void;
  onOpenSettings: () => void;
}

function formatShortDate(iso?: string): string {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    return d.toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
    });
  } catch {
    return iso.slice(0, 10);
  }
}

export function Sidebar({
  open,
  onCloseMobile,
  history,
  activeId,
  onNewResearch,
  onSelectHistory,
  onDeleteHistory,
  onClearHistory,
  onOpenSettings,
}: SidebarProps) {
  const [filterOpen, setFilterOpen] = React.useState(false);
  const [filter, setFilter] = React.useState("");
  const [sessionsExpanded, setSessionsExpanded] = React.useState(true);

  const filtered = React.useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return history;
    return history.filter((item) => item.topic.toLowerCase().includes(q));
  }, [history, filter]);

  if (!open) return null;

  return (
    <>
      <div
        className="fixed inset-0 z-30 bg-black/55 lg:hidden"
        onClick={onCloseMobile}
      />

      <aside className="fixed inset-y-0 left-0 z-40 flex w-64 shrink-0 flex-col border-r border-border-variant bg-canvas lg:static lg:z-auto">
        <div className="flex items-center justify-between px-3.5 pt-3.5 pb-2.5">
          <span className="text-[14px] font-semibold text-text">Sessions</span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                onNewResearch();
                onCloseMobile();
              }}
              className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[13.5px] font-medium text-subtext hover:bg-surface hover:text-text transition-colors cursor-pointer"
            >
              <SquarePen className="h-3.5 w-3.5" />
              New
            </button>
            <button
              type="button"
              onClick={() => setFilterOpen((v) => !v)}
              className={cn(
                "inline-flex h-7 w-7 items-center justify-center rounded-md text-subtext hover:bg-surface hover:text-text transition-colors cursor-pointer",
                filterOpen && "bg-surface text-text"
              )}
              aria-label="Filter sessions"
              title="Filter sessions"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
            </button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7 lg:hidden"
              onClick={onCloseMobile}
              aria-label="Close sidebar"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {(filterOpen || filter.length > 0) && (
          <div className="px-3 pb-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted" />
              <input
                type="text"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Filter sessions..."
                className="h-8.5 w-full rounded-md border border-border bg-background pl-8 pr-3 text-[13px] text-text outline-none placeholder:text-muted focus:border-text transition-colors"
              />
            </div>
          </div>
        )}

        <div className="flex items-center justify-between px-3.5 py-1.5">
          <button
            type="button"
            onClick={() => setSessionsExpanded((v) => !v)}
            className="inline-flex items-center gap-1 text-[13px] font-medium text-subtext hover:text-text transition-colors cursor-pointer"
          >
            <span>Recent</span>
            {sessionsExpanded ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )}
          </button>
          {history.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="inline-flex items-center gap-1 text-[13px] text-muted hover:text-[var(--accent-red)] transition-colors cursor-pointer"
              title="Clear sessions"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto px-2.5 pb-3 space-y-0.5">
          {sessionsExpanded && (
            <>
              {filtered.length === 0 ? (
                <div className="px-1.5 py-2 text-[13.5px] text-muted">
                  {history.length === 0 ? "No sessions yet" : "No matching sessions"}
                </div>
              ) : (
                filtered.map((item) => {
                  const isActive = Boolean(activeId && item.id === activeId);
                  const sources = item.result.metrics?.total_sources;
                  const elapsed = item.result.metrics?.elapsed_seconds;
                  return (
                    <div
                      key={item.id}
                      className={cn(
                        "group relative flex items-start rounded-md transition-colors",
                        isActive
                          ? "bg-surface text-text"
                          : "hover:bg-surface/60 text-subtext hover:text-text"
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSelectHistory(item);
                          onCloseMobile();
                        }}
                        className="flex min-w-0 flex-1 items-start gap-2 px-2.5 py-2 pr-7 text-left cursor-pointer"
                      >
                        <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0 opacity-70" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[14px] font-medium leading-snug text-text">
                            {item.topic}
                          </p>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-[12.5px] text-muted tabular-nums">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3 w-3" />
                              {formatShortDate(item.timestamp)}
                            </span>
                            {typeof sources === "number" && sources > 0 && (
                              <span>{sources} src</span>
                            )}
                            {typeof elapsed === "number" && elapsed > 0 && (
                              <span className="font-mono">
                                {Math.round(elapsed)}s
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteHistory(item.id);
                        }}
                        aria-label={`Delete ${item.topic}`}
                        title="Remove session"
                        className="absolute right-1.5 top-2 rounded p-1 text-muted opacity-0 group-hover:opacity-100 hover:bg-background hover:text-[var(--accent-red)] transition-opacity cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })
              )}
            </>
          )}
        </div>

        {/* Single Settings entry point in sidebar footer */}
        <div className="border-t border-border-variant p-2.5">
          <button
            type="button"
            onClick={onOpenSettings}
            className="flex w-full items-center justify-between rounded-md px-2.5 py-2 text-[13.5px] text-subtext hover:bg-surface hover:text-text transition-colors cursor-pointer"
          >
            <span className="font-medium">Settings</span>
            <Settings className="h-4 w-4 shrink-0" />
          </button>
        </div>
      </aside>
    </>
  );
}
