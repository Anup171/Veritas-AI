import * as React from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Globe,
  Loader2,
  Sparkles,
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
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-secondary/35 px-4 py-3.5">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          {isRunning ? (
            <Loader2 className="h-4.5 w-4.5 shrink-0 animate-spin text-foreground" />
          ) : currentStage === "error" ? (
            <Badge variant="danger" className="shrink-0">Failed</Badge>
          ) : (
            <CheckCircle2 className="h-4.5 w-4.5 shrink-0 text-emerald-500" />
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-medium">{topic}</p>
            <p className="truncate text-[13px] text-muted-foreground">
              {latestEvent?.message || "Initializing research workflow..."}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Badge variant="outline" className="font-mono">
            {formatTime(elapsedSeconds)}
          </Badge>
          <Badge variant="secondary" className="font-mono">
            {pct}%
          </Badge>
          {isRunning && onStop && (
            <Button type="button" variant="outline" size="sm" onClick={onStop}>
              <Square className="h-3 w-3 fill-current" />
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
      <div className="h-1 w-full bg-secondary">
        <div
          className="h-full bg-primary transition-all duration-300 ease-out"
          style={{ width: `${pct}%` }}
        />
      </div>

      {/* Stage Stepper */}
      <div className="grid grid-cols-2 gap-2 border-b border-border px-4 py-3 sm:grid-cols-3 lg:grid-cols-6">
        {PIPELINE_STAGES.map((stage, idx) => {
          const isDone =
            currentStage === "complete" ||
            (activeStageIdx > -1 && idx < activeStageIdx);
          const isCurrent = isRunning && idx === activeStageIdx;

          return (
            <div
              key={stage.id}
              className={cn(
                "flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[13px] transition-colors",
                isDone
                  ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                  : isCurrent
                  ? "border-border bg-secondary font-medium text-foreground"
                  : "border-transparent bg-secondary/30 text-muted-foreground"
              )}
            >
              {isDone ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              ) : isCurrent ? (
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
              ) : (
                <Circle className="h-3.5 w-3.5 shrink-0 opacity-50" />
              )}
              <span className="truncate">{stage.label}</span>
            </div>
          );
        })}
      </div>

      {/* Collapsible Activity Tree */}
      {expanded && (
        <div
          ref={feedRef}
          className="max-h-64 overflow-y-auto px-4 py-3.5 space-y-2.5 bg-background/40"
        >
          {events.length === 0 ? (
            <div className="flex items-center gap-2 text-[13px] text-muted-foreground py-2">
              <Sparkles className="h-4 w-4" />
              <span>Preparing planner and search tools...</span>
            </div>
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
                  className="flex items-start gap-3 text-[13px] border-l-2 border-border pl-3 py-0.5"
                >
                  <span className="shrink-0 font-mono text-xs text-muted-foreground pt-0.5">
                    {time}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline" className="uppercase">
                        {ev.stage}
                      </Badge>
                      <span className="font-medium text-foreground">
                        {ev.message}
                      </span>
                    </div>
                    {ev.details && (
                      <p className="mt-1 flex min-w-0 items-start gap-1.5 text-[13px] leading-relaxed text-muted-foreground break-words">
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
