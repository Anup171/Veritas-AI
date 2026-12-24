import * as React from "react";
import {
  Clock,
  FileText,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { Button, cn } from "@/components/ui";
import { OpenResearchLogo } from "@/components/Logo";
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
        className="fixed inset-0 z-30 bg-text/60 lg:hidden"
        onClick={onCloseMobile}
      />

      <aside className="fixed inset-y-0 left-0 z-40 flex w-72 shrink-0 flex-col border-r border-border-variant bg-canvas lg:static lg:z-auto">
        <div className="flex h-14 items-center justify-between border-b border-border-variant px-4">
          <div className="flex items-center gap-2.5">
            <OpenResearchLogo className="h-5 w-5 shrink-0" />
            <span className="text-[15px] font-bold tracking-tight text-text">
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

        <div className="p-3 space-y-2.5 border-b border-border-variant">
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
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted" />
            <input
              type="text"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filter sessions..."
              className="h-9 w-full rounded-md border border-border bg-background pl-9 pr-3 text-sm text-text outline-none placeholder:text-muted focus:border-text transition-colors"
            />
          </div>
        </div>

        <div className="flex items-center justify-between px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-subtext">
          <span>Sessions</span>
          {history.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="inline-flex items-center gap-1 text-[11px] font-medium normal-case tracking-normal text-subtext hover:text-[var(--accent-red)] transition-colors cursor-pointer"
              title="Clear history"
            >
              <Trash2 className="h-3 w-3" />
              Clear
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto px-2.5 pb-3 space-y-1">
          {filtered.length === 0 ? (
            <div className="px-3 py-8 text-center text-xs leading-relaxed text-subtext">
              {history.length === 0
                ? "No research sessions yet."
                : "No matching sessions found."}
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
                    "w-full rounded-md border px-3 py-2.5 text-left transition-colors cursor-pointer",
                    isActive
                      ? "border-border bg-background text-text"
                      : "border-transparent hover:border-border-variant hover:bg-surface text-text",
                    !item.available && "opacity-40 cursor-not-allowed"
                  )}
                >
                  <div className="flex items-start gap-2.5">
                    <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-subtext" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-medium leading-snug">
                        {item.topic}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-subtext tabular-nums">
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
          <div className="border-t border-border-variant p-3">
            <div className="rounded-md border border-border-variant bg-background px-3 py-2">
              <div className="flex items-center justify-between text-[11px] text-subtext">
                <span>Model</span>
                <span className="font-mono uppercase text-text">{config.model_provider}</span>
              </div>
              <p className="mt-0.5 truncate font-mono text-xs text-text">
                {config.model_name}
              </p>
            </div>
          </div>
        )}
      </aside>
    </>
  );
}
