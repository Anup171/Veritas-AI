import * as React from "react";
import {
  Clock,
  FileText,
  History,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { Badge, Button, cn } from "@/components/ui";
import type { AppConfig, HistoryItem } from "@/types/research";

interface SidebarProps {
  open: boolean;
  onCloseMobile: () => void;
  history: HistoryItem[];
  activeFilename: string | null;
  onNewResearch: () => void;
  onSelectHistory: (item: HistoryItem) => void;
  onClearHistory: () => void;
  config: AppConfig | null;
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
  activeFilename,
  onNewResearch,
  onSelectHistory,
  onClearHistory,
  config,
}: SidebarProps) {
  const [filter, setFilter] = React.useState("");

  const filtered = React.useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return history;
    return history.filter((item) => item.topic.toLowerCase().includes(q));
  }, [history, filter]);

  if (!open) return null;

  return (
    <>
      <div
        className="fixed inset-0 z-30 bg-black/50 backdrop-blur-xs lg:hidden"
        onClick={onCloseMobile}
      />

      <aside className="fixed inset-y-0 left-0 z-40 flex w-72 shrink-0 flex-col border-r border-border bg-card/95 backdrop-blur-md lg:static lg:z-auto">
        <div className="flex h-14 items-center justify-between border-b border-border px-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-md bg-primary text-primary-foreground text-sm font-semibold font-serif">
              V
            </div>
            <span className="font-serif text-lg font-medium tracking-tight">
              VeritasAI
            </span>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8 lg:hidden"
            onClick={onCloseMobile}
            aria-label="Close sidebar"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="p-3 space-y-2.5 border-b border-border">
          <Button
            type="button"
            className="w-full justify-start"
            onClick={() => {
              onNewResearch();
              onCloseMobile();
            }}
          >
            <Plus className="h-4 w-4" />
            New Research
          </Button>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <input
              type="text"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filter history..."
              className="h-9 w-full rounded-lg border border-input bg-background pl-9 pr-3 text-[13px] placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
        </div>

        <div className="flex items-center justify-between px-4 py-2.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <History className="h-3.5 w-3.5" />
            Recent Sessions
          </span>
          {history.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="inline-flex items-center gap-1 text-xs normal-case text-muted-foreground hover:text-destructive transition-colors cursor-pointer"
              title="Clear history"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto px-2.5 pb-3 space-y-1">
          {filtered.length === 0 ? (
            <div className="px-3 py-8 text-center text-[13px] leading-relaxed text-muted-foreground">
              {history.length === 0
                ? "No research sessions yet. Start a topic to build your library."
                : "No matching topics found."}
            </div>
          ) : (
            filtered.map((item, idx) => {
              const isActive = Boolean(
                activeFilename && item.filename === activeFilename
              );
              return (
                <button
                  key={`${item.timestamp}-${idx}`}
                  type="button"
                  disabled={!item.available}
                  onClick={() => {
                    onSelectHistory(item);
                    onCloseMobile();
                  }}
                  className={cn(
                    "w-full rounded-lg border px-3 py-2.5 text-left transition-colors cursor-pointer",
                    isActive
                      ? "border-border bg-secondary text-foreground"
                      : "border-transparent hover:bg-accent/70 text-foreground/90",
                    !item.available && "opacity-50 cursor-not-allowed"
                  )}
                >
                  <div className="flex items-start gap-2.5">
                    <FileText className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13.5px] font-medium leading-snug">
                        {item.topic}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {formatShortDate(item.timestamp)}
                        </span>
                        {typeof item.metadata?.sources === "number" && (
                          <span>{item.metadata.sources} sources</span>
                        )}
                        {typeof item.metadata?.elapsed_seconds === "number" && (
                          <span className="font-mono">
                            {Math.round(item.metadata.elapsed_seconds)}s
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {config && (
          <div className="border-t border-border p-3">
            <div className="rounded-lg border border-border bg-secondary/40 px-3 py-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">Active Model</span>
                <Badge variant="outline" className="uppercase">
                  {config.model_provider}
                </Badge>
              </div>
              <p className="mt-1 truncate font-mono text-xs text-foreground">
                {config.model_name}
              </p>
            </div>
          </div>
        )}
      </aside>
    </>
  );
}
