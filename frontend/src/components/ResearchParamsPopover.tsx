import * as React from "react";
import { ChevronDown, RotateCcw } from "lucide-react";
import { Switch, cn } from "@/components/ui";

interface ResearchParamsPopoverProps {
  maxQueries: number;
  resultsPerQuery: number;
  maxSections: number;
  minCredibility: number;
  useCache: boolean;
  onMaxQueriesChange: (val: number) => void;
  onResultsPerQueryChange: (val: number) => void;
  onMaxSectionsChange: (val: number) => void;
  onMinCredibilityChange: (val: number) => void;
  onUseCacheChange: (val: boolean) => void;
  onResetDefaults: () => void;
}

const CREDIBILITY_TIERS = [
  { value: 0, label: "Any", dot: "#737373" },
  { value: 40, label: "40+", dot: "#e67e22" },
  { value: 60, label: "60+", dot: "#5eb64c" },
  { value: 80, label: "80+", dot: "#22c55e" },
] as const;

function ScopeBarsIcon({
  queries,
  results,
  sections,
}: {
  queries: number;
  results: number;
  sections: number;
}) {
  const bars = [
    { ratio: queries / 8, color: "#60a5fa" },
    { ratio: results / 10, color: "#5eb64c" },
    { ratio: sections / 12, color: "#e67e22" },
  ];
  return (
    <svg viewBox="0 0 14 14" className="h-3.5 w-3.5 shrink-0" aria-hidden="true">
      {bars.map((bar, idx) => {
        const h = Math.max(4, Math.min(12, Math.round(4 + bar.ratio * 8)));
        return (
          <React.Fragment key={idx}>
            <rect
              x={idx * 5}
              y={1}
              width="3.4"
              height="12"
              rx="1"
              fill="currentColor"
              fillOpacity={0.18}
            />
            <rect
              x={idx * 5}
              y={13 - h}
              width="3.4"
              height={h}
              rx="1"
              fill={bar.color}
            />
          </React.Fragment>
        );
      })}
    </svg>
  );
}

function StepMeterRow({
  label,
  value,
  min,
  max,
  color,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  color: string;
  onChange: (next: number) => void;
}) {
  const [hoverVal, setHoverVal] = React.useState<number | null>(null);
  const steps = Array.from({ length: max - min + 1 }, (_, i) => min + i);
  const activeThreshold = hoverVal ?? value;

  return (
    <div className="flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 hover:bg-surface/40 transition-colors">
      <span className="w-[82px] shrink-0 text-[13.5px] text-text/90">{label}</span>
      <div
        className="flex flex-1 items-center gap-[3px]"
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        onMouseLeave={() => setHoverVal(null)}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight" || e.key === "ArrowUp") {
            e.preventDefault();
            onChange(Math.min(max, value + 1));
          } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
            e.preventDefault();
            onChange(Math.max(min, value - 1));
          }
        }}
      >
        {steps.map((stepVal) => {
          const filled = stepVal <= value;
          const preview = hoverVal !== null && stepVal <= activeThreshold;
          return (
            <button
              key={stepVal}
              type="button"
              onMouseEnter={() => setHoverVal(stepVal)}
              onClick={() => onChange(stepVal)}
              aria-label={`${label}: ${stepVal}`}
              className="group flex h-5 flex-1 items-center justify-center cursor-pointer"
            >
              <span
                className="h-3.5 w-full rounded-[2.5px] transition-all"
                style={{
                  backgroundColor: filled || preview ? color : "currentColor",
                  opacity: filled ? 1 : preview ? 0.55 : 0.16,
                }}
              />
            </button>
          );
        })}
      </div>
      <span className="w-6 shrink-0 text-right font-mono text-[13px] font-medium tabular-nums text-text">
        {hoverVal ?? value}
      </span>
    </div>
  );
}

export function ResearchParamsPopover({
  maxQueries,
  resultsPerQuery,
  maxSections,
  minCredibility,
  useCache,
  onMaxQueriesChange,
  onResultsPerQueryChange,
  onMaxSectionsChange,
  onMinCredibilityChange,
  onUseCacheChange,
  onResetDefaults,
}: ResearchParamsPopoverProps) {
  const [open, setOpen] = React.useState(false);
  const containerRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const isDefault =
    maxQueries === 3 &&
    resultsPerQuery === 3 &&
    maxSections === 8 &&
    minCredibility === 40 &&
    useCache;

  const activeTier = [...CREDIBILITY_TIERS]
    .reverse()
    .find((t) => minCredibility >= t.value)?.value ?? 0;

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[13.5px] transition-colors cursor-pointer outline-none",
          open
            ? "border border-border bg-surface text-text"
            : "border border-transparent text-subtext hover:bg-surface hover:text-text"
        )}
        title="Research scope & cache parameters"
      >
        <ScopeBarsIcon
          queries={maxQueries}
          results={resultsPerQuery}
          sections={maxSections}
        />
        <span className="font-medium tabular-nums">
          {maxQueries}q · {maxSections}s
        </span>
        <ChevronDown className="h-3.5 w-3.5 opacity-70" />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Research parameters"
          className="absolute bottom-full right-0 z-50 mb-2 w-[312px] sm:w-[332px] rounded-xl border border-border bg-panel p-2 shadow-[0_12px_32px_rgba(0,0,0,0.45)]"
        >
          <div className="flex items-center justify-between px-2 py-1.5">
            <span className="text-[13px] font-medium text-subtext">
              Research Scope
            </span>
            {!isDefault && (
              <button
                type="button"
                onClick={onResetDefaults}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[12.5px] font-medium text-subtext hover:bg-surface hover:text-text transition-colors cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                Reset
              </button>
            )}
          </div>

          <div className="space-y-0.5">
            <StepMeterRow
              label="Queries"
              value={maxQueries}
              min={1}
              max={8}
              color="#60a5fa"
              onChange={onMaxQueriesChange}
            />
            <StepMeterRow
              label="Per Query"
              value={resultsPerQuery}
              min={1}
              max={10}
              color="#5eb64c"
              onChange={onResultsPerQueryChange}
            />
            <StepMeterRow
              label="Sections"
              value={maxSections}
              min={2}
              max={12}
              color="#e67e22"
              onChange={onMaxSectionsChange}
            />
          </div>

          {/* Source Trust Threshold */}
          <div className="mt-1 flex items-center justify-between gap-2 rounded-lg px-2 py-1.5">
            <span className="text-[13.5px] text-text/90">Min Trust</span>
            <div className="inline-flex items-center rounded-lg border border-border-variant bg-background p-0.5">
              {CREDIBILITY_TIERS.map((tier) => {
                const selected = activeTier === tier.value;
                return (
                  <button
                    key={tier.value}
                    type="button"
                    onClick={() => onMinCredibilityChange(tier.value)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[13px] font-medium transition-colors cursor-pointer",
                      selected
                        ? "bg-surface text-text"
                        : "text-subtext hover:text-text"
                    )}
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{
                        backgroundColor: tier.dot,
                        opacity: selected ? 1 : 0.45,
                      }}
                    />
                    <span className="tabular-nums">{tier.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Cache Toggle */}
          <div className="mt-1.5 flex items-center justify-between border-t border-border-variant px-2 pt-2.5 pb-1">
            <div className="flex items-center gap-2">
              <span className="text-[13.5px] text-text/90">7-Day Cache</span>
              <span className="text-[12.5px] text-muted">Reuse matching</span>
            </div>
            <Switch
              id="cache-switch"
              checked={useCache}
              onCheckedChange={onUseCacheChange}
            />
          </div>
        </div>
      )}
    </div>
  );
}
