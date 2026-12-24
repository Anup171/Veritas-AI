import * as React from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Globe,
  Loader2,
  Square,
} from "lucide-react";
import { Badge, Button, Card, cn } from "@/components/ui";
import type { ProgressEvent, ResearchStage } from "@/types/research";

interface ResearchProgressProps {
  topic: string;
  isRunning: boolean;
  events: ProgressEvent[];
  elapsedSeconds: number;
  onStop?: () => void;
}

const PIPELINE_STAGES: { id: ResearchStage; label: string }[] = [
  { id: "planning", label: "Plan" },
  { id: "searching", label: "Search" },
  { id: "extracting", label: "Extract" },
  { id: "synthesizing", label: "Synthesize" },
  { id: "writing", label: "Write" },
  { id: "complete", label: "Complete" },
];

export function ResearchProgress({
  topic,
  isRunning,
  events,
  elapsedSeconds,
  onStop,
}: ResearchProgressProps) {
  const [expanded, setExpanded] = React.useState(true);
  const feedRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (isRunning) setExpanded(true);
  }, [isRunning]);

  React.useEffect(() => {
    if (feedRef.current && expanded) {
      feedRef.current.scrollTop = feedRef.current.scrollHeight;
    }
  }, [events.length, expanded]);

  const latestEvent = events[events.length - 1];
  const currentStage: ResearchStage = latestEvent?.stage ?? "initializing";

  const pct = React.useMemo(() => {
    for (let i = events.length - 1; i >= 0; i -= 1) {
      const val = events[i]?.progress_pct;
      if (typeof val === "number") return Math.min(100, Math.max(0, Math.round(val)));
    }
    return isRunning ? 5 : 100;
  }, [events, isRunning]);

  const activeStageIdx = React.useMemo(
    () => PIPELINE_STAGES.findIndex((s) => s.id === currentStage),
    [currentStage]
  );

  const formatTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return m > 0 ? `${m}m ${s}s` : `${s}s`;
  };

  return (
    <Card className="overflow-hidden border-border">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-variant bg-surface px-5 py-3.5">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          {isRunning ? (
            <Loader2 className="h-5 w-5 shrink-0 animate-spin text-primary" />
          ) : currentStage === "error" ? (
            <Badge variant="danger" className="shrink-0 text-xs">Failed</Badge>
          ) : (
            <CheckCircle2 className="h-5 w-5 shrink-0 text-[var(--accent-green)]" />
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-semibold text-text">{topic}</p>
            <p className="truncate text-[13px] text-subtext">
              {latestEvent?.message || "Initializing research workflow..."}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Badge variant="outline" className="px-2.5 py-1 font-mono text-xs">
            {formatTime(elapsedSeconds)}
          </Badge>
          <Badge variant="secondary" className="px-2.5 py-1 font-mono text-xs">
            {pct}%
          </Badge>
          {isRunning && onStop && (
            <Button type="button" variant="outline" size="sm" onClick={onStop}>
              <Square className="h-3.5 w-3.5 fill-current" />
              Stop
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            onClick={() => setExpanded((v) => !v)}
            aria-label={expanded ? "Collapse log" : "Expand log"}
          >
            {expanded ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </Button>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="h-1 w-full bg-border-variant">
        <div
          className="h-full bg-primary transition-all duration-300 ease-out"
          style={{ width: `${pct}%` }}
        />
      </div>

      {/* Stage Stepper */}
      <div className="grid grid-cols-2 gap-2.5 border-b border-border-variant px-5 py-3.5 sm:grid-cols-3 lg:grid-cols-6">
        {PIPELINE_STAGES.map((stage, idx) => {
          const isDone =
            currentStage === "complete" ||
            (activeStageIdx > -1 && idx < activeStageIdx);
          const isCurrent = isRunning && idx === activeStageIdx;

          return (
            <div
              key={stage.id}
              className={cn(
                "flex items-center gap-2 rounded-lg border px-3 py-2 text-[13px] transition-colors",
                isDone
                  ? "border-[color-mix(in_srgb,var(--accent-green)_30%,transparent)] bg-[var(--accent-green-subtle)] text-[var(--accent-green)] font-medium"
                  : isCurrent
                  ? "border-text bg-surface font-semibold text-text"
                  : "border-border-variant bg-background text-subtext"
              )}
            >
              {isDone ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : isCurrent ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
              ) : (
                <Circle className="h-4 w-4 shrink-0 opacity-45" />
              )}
              <span className="truncate">{stage.label}</span>
            </div>
          );
        })}
      </div>

      {/* Collapsible Activity Log */}
      {expanded && (
        <div
          ref={feedRef}
          className="max-h-72 overflow-y-auto px-5 py-4 space-y-3 bg-background"
        >
          {events.length === 0 ? (
            <p className="py-2 text-[13px] text-subtext">
              Preparing planner and search tools...
            </p>
          ) : (
            events.map((ev, index) => {
              const time = (() => {
                try {
                  return new Date(ev.timestamp).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                    second: "2-digit",
                  });
                } catch {
                  return "";
                }
              })();

              return (
                <div
                  key={`${ev.timestamp}-${index}`}
                  className="flex items-start gap-3.5 text-[13px] border-l border-border-variant pl-3.5 py-0.5"
                >
                  <span className="shrink-0 font-mono text-xs text-subtext pt-0.5 tabular-nums">
                    {time}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-subtext">
                        {ev.stage}
                      </span>
                      <span className="font-medium text-text">
                        {ev.message}
                      </span>
                    </div>
                    {ev.details && (
                      <p className="mt-1 flex min-w-0 items-start gap-1.5 text-[13px] leading-relaxed text-subtext break-words">
                        {ev.stage === "extracting" && (
                          <Globe className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        )}
                        <span className="min-w-0 break-words">{ev.details}</span>
                      </p>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </Card>
  );
}
