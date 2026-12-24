import * as React from "react";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/components/ui";
import type { ReasoningEffort } from "@/types/research";

export const EFFORT_OPTIONS: Array<{
  id: ReasoningEffort;
  label: string;
  color: string;
  dots: number[];
}> = [
  { id: "low", label: "Low", color: "#5eb64c", dots: [4] },
  { id: "medium", label: "Medium", color: "#e67e22", dots: [3, 4, 5] },
  { id: "high", label: "High", color: "#da642c", dots: [1, 3, 4, 5, 7] },
  { id: "xhigh", label: "XHigh", color: "#d94654", dots: [0, 2, 4, 6, 8] },
];

export function EffortIcon({
  level,
  className = "h-3.5 w-3.5 shrink-0",
}: {
  level: ReasoningEffort;
  className?: string;
}) {
  const option = EFFORT_OPTIONS.find((item) => item.id === level) ?? EFFORT_OPTIONS[0];
  return (
    <svg viewBox="0 0 14 14" className={className} aria-hidden="true">
      {Array.from({ length: 9 }, (_, i) => {
        const col = i % 3;
        const row = Math.floor(i / 3);
        const active = option.dots.includes(i);
        return (
          <rect
            key={i}
            x={col * 5}
            y={row * 5}
            width="3.6"
            height="3.6"
            rx="0.7"
            fill={active ? option.color : "currentColor"}
            fillOpacity={active ? 1 : 0.22}
          />
        );
      })}
    </svg>
  );
}

export function EffortSelector({
  value,
  onChange,
  placement = "top",
  variant = "composer",
  id,
}: {
  value: ReasoningEffort;
  onChange: (next: ReasoningEffort) => void;
  placement?: "top" | "bottom";
  variant?: "composer" | "field";
  id?: string;
}) {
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

  const current = EFFORT_OPTIONS.find((item) => item.id === value) ?? EFFORT_OPTIONS[0];

  return (
    <div ref={containerRef} className={cn("relative", variant === "field" && "w-full")}>
      <button
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={cn(
          "inline-flex items-center transition-colors cursor-pointer outline-none",
          variant === "composer"
            ? cn(
                "gap-1.5 rounded-md px-2 py-1 text-[13.5px]",
                open
                  ? "bg-surface text-text border border-border"
                  : "border border-transparent text-subtext hover:bg-surface hover:text-text"
              )
            : "h-9.5 w-full justify-between rounded-md border border-border bg-background px-3 py-2 text-sm text-text focus-visible:border-text"
        )}
        title="Reasoning effort"
      >
        <span className="inline-flex items-center gap-2">
          <EffortIcon level={current.id} />
          <span className={cn(variant === "composer" ? "font-medium" : "text-sm")}>
            {current.label}
          </span>
        </span>
        <ChevronDown className="h-3.5 w-3.5 opacity-70" />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Reasoning effort"
          className={cn(
            "absolute z-50 min-w-[196px] rounded-xl border border-border bg-panel p-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.45)]",
            placement === "top"
              ? "bottom-full mb-2 right-0 sm:right-auto sm:left-0"
              : "top-full mt-1.5 left-0 w-full"
          )}
        >
          <div className="px-2.5 py-1.5 text-[12px] font-medium text-subtext">
            Effort
          </div>
          <div className="space-y-0.5">
            {EFFORT_OPTIONS.map((opt) => {
              const selected = opt.id === current.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => {
                    onChange(opt.id);
                    setOpen(false);
                  }}
                  className={cn(
                    "flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-[13.5px] transition-colors cursor-pointer",
                    selected
                      ? "bg-surface text-text font-medium"
                      : "text-text/90 hover:bg-surface/70 hover:text-text"
                  )}
                >
                  <span className="inline-flex items-center gap-2.5">
                    <EffortIcon level={opt.id} />
                    <span>{opt.label}</span>
                  </span>
                  {selected && <Check className="h-3.5 w-3.5 text-text" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
