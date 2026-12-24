import * as React from "react";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { ChevronDown, X } from "lucide-react";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "default" | "secondary" | "outline" | "ghost" | "destructive";
  size?: "default" | "sm" | "lg" | "icon";
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "default", size = "default", ...props }, ref) => {
    const variants: Record<NonNullable<ButtonProps["variant"]>, string> = {
      default:
        "border border-primary bg-primary text-white font-medium hover:opacity-90",
      secondary:
        "border border-border bg-surface text-text font-medium hover:bg-surface-bright",
      outline:
        "border border-border bg-transparent text-text font-medium hover:bg-surface",
      ghost:
        "text-subtext font-medium hover:text-text hover:bg-surface",
      destructive:
        "border border-[var(--accent-red)] bg-[var(--accent-red)] text-white font-medium hover:opacity-90",
    };

    const sizes: Record<NonNullable<ButtonProps["size"]>, string> = {
      default: "h-9 rounded-md px-4 text-sm",
      sm: "h-8 rounded-md px-3 text-[13.5px]",
      lg: "h-10 rounded-md px-5 text-[15px]",
      icon: "h-8 w-8 rounded-md",
    };

    return (
      <button
        ref={ref}
        className={cn(
          "inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors outline-none focus-visible:border-text disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer",
          variants[variant],
          sizes[size],
          className
        )}
        {...props}
      />
    );
  }
);
Button.displayName = "Button";

export function Card({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "rounded-xl border border-border bg-panel text-text",
        className
      )}
      {...props}
    />
  );
}

export function Badge({
  className,
  variant = "secondary",
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & {
  variant?: "default" | "secondary" | "outline" | "success" | "warning" | "danger";
}) {
  const styles = {
    default: "bg-primary text-white border-primary",
    secondary: "bg-surface text-text border-border-variant",
    outline: "bg-transparent text-subtext border-border",
    success:
      "bg-[var(--accent-green-subtle)] text-[var(--accent-green)] border-[color-mix(in_srgb,var(--accent-green)_28%,transparent)]",
    warning:
      "bg-[var(--accent-amber-subtle)] text-[var(--accent-amber)] border-[color-mix(in_srgb,var(--accent-amber)_28%,transparent)]",
    danger:
      "bg-[var(--accent-red-subtle)] text-[var(--accent-red)] border-[color-mix(in_srgb,var(--accent-red)_28%,transparent)]",
  };

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[12.5px] font-medium tabular-nums",
        styles[variant],
        className
      )}
      {...props}
    />
  );
}

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, ...props }, ref) => (
  <input
    ref={ref}
    className={cn(
      "flex h-9.5 w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-text transition-colors outline-none placeholder:text-muted focus:border-text disabled:cursor-not-allowed disabled:opacity-50",
      className
    )}
    {...props}
  />
));
Input.displayName = "Input";

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      "flex w-full rounded-md border border-border bg-background px-3.5 py-2.5 text-[15px] leading-relaxed text-text transition-colors outline-none placeholder:text-muted focus:border-text disabled:cursor-not-allowed disabled:opacity-50",
      className
    )}
    {...props}
  />
));
Textarea.displayName = "Textarea";

export function Label({
  className,
  ...props
}: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    <label
      className={cn(
        "text-[13px] font-medium leading-none text-text",
        className
      )}
      {...props}
    />
  );
}

export function Select({
  className,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className="relative w-full">
      <select
        className={cn(
          "flex h-9.5 w-full appearance-none rounded-md border border-border bg-background pl-3 pr-9 py-2 text-sm text-text transition-colors outline-none focus:border-text disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer",
          className
        )}
        {...props}
      />
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-subtext opacity-70"
      />
    </div>
  );
}

export function Switch({
  checked,
  onCheckedChange,
  disabled,
  id,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  id?: string;
}) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        "relative inline-flex h-5 w-8.5 shrink-0 cursor-pointer items-center rounded-full border border-transparent transition-colors outline-none focus-visible:border-text disabled:cursor-not-allowed disabled:opacity-50",
        checked ? "bg-[#5eb64c]" : "bg-border"
      )}
    >
      <span
        className={cn(
          "pointer-events-none block h-3.5 w-3.5 rounded-full bg-white transition-transform",
          checked ? "translate-x-4" : "translate-x-0.5"
        )}
      />
    </button>
  );
}

export function Dialog({
  open,
  onClose,
  title,
  description,
  className,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  className?: string;
  children: React.ReactNode;
}) {
  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
      <div
        className="fixed inset-0 bg-black/65"
        onClick={onClose}
      />
      <div
        className={cn(
          "relative z-10 w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl border border-border bg-panel p-6 text-text shadow-[0_16px_40px_rgba(0,0,0,0.35)]",
          className
        )}
      >
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-border-variant">
          <div>
            <h2 className="text-base font-semibold tracking-tight">
              {title}
            </h2>
            {description && (
              <p className="mt-1 text-[13px] leading-relaxed text-subtext">
                {description}
              </p>
            )}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8 shrink-0"
            onClick={onClose}
            aria-label="Close dialog"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
        <div className="pt-5">{children}</div>
      </div>
    </div>
  );
}
