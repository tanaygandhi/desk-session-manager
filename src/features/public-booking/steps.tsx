/** Small building blocks for the one-question-at-a-time booking form. */
import { ArrowLeft, Check, Minus, Plus } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";

export function TopBar({
  venue,
  progress,
  onBack,
  canGoBack,
  label,
}: {
  venue: string;
  progress: number;
  onBack: () => void;
  canGoBack: boolean;
  label: string;
}) {
  return (
    <header className="sticky top-0 z-10 bg-background/90 backdrop-blur">
      <div
        className="h-1 w-full bg-muted"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progress * 100)}
        aria-label="Booking progress"
      >
        <div
          className="h-full bg-foreground transition-all duration-300"
          style={{ width: `${Math.max(4, progress * 100)}%` }}
        />
      </div>
      <div className="mx-auto flex h-12 w-full max-w-lg items-center gap-2 px-3">
        <button
          type="button"
          onClick={onBack}
          disabled={!canGoBack}
          aria-label="Previous question"
          className="grid h-10 w-10 place-items-center rounded-full text-foreground transition-opacity disabled:opacity-0"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="min-w-0 flex-1 truncate text-sm font-medium">{venue}</div>
        <div className="text-xs text-muted-foreground">{label}</div>
      </div>
    </header>
  );
}

/** One animated question: big title, optional hint, then the answer controls. */
export function Question({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.section
      initial={reduce ? false : { opacity: 0, y: 28 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reduce ? { opacity: 0 } : { opacity: 0, y: -20 }}
      transition={{ duration: 0.22, ease: "easeOut" }}
      className="flex flex-1 flex-col"
    >
      <h1 className="text-2xl font-semibold leading-tight tracking-tight sm:text-3xl">{title}</h1>
      {hint && <p className="mt-2 text-sm text-muted-foreground">{hint}</p>}
      <div className="mt-6 flex-1">{children}</div>
    </motion.section>
  );
}

export function ChoiceButton({
  selected,
  disabled,
  onClick,
  children,
  sub,
}: {
  selected: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
  sub?: string;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={selected}
      onClick={onClick}
      className={`flex min-h-14 w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left text-base font-medium transition-colors active:scale-[0.99] ${
        disabled
          ? "cursor-not-allowed border-border bg-muted/40 text-muted-foreground/60"
          : selected
            ? "border-foreground bg-foreground text-background"
            : "border-border bg-background hover:bg-muted"
      }`}
    >
      <span className="min-w-0">
        <span className={`block truncate ${disabled ? "line-through" : ""}`}>{children}</span>
        {sub && <span className="block text-xs font-normal opacity-70">{sub}</span>}
      </span>
      {selected && <Check className="h-5 w-5 shrink-0" />}
    </button>
  );
}

export function TimeChip({
  selected,
  onClick,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`min-h-12 rounded-xl border px-2 text-base font-medium transition-colors active:scale-[0.98] ${
        selected
          ? "border-foreground bg-foreground text-background"
          : "border-border bg-background hover:bg-muted"
      }`}
    >
      {children}
    </button>
  );
}

/** Underline text field (16px+ so iOS does not zoom on focus). */
export function BigInput(
  props: React.InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean },
) {
  const { invalid, className, ...rest } = props;
  return (
    <input
      {...rest}
      className={`w-full border-0 border-b-2 bg-transparent py-3 text-2xl outline-none transition-colors placeholder:text-muted-foreground/50 ${
        invalid ? "border-destructive" : "border-border focus:border-foreground"
      } ${className ?? ""}`}
    />
  );
}

export function Stepper({
  value,
  min,
  max,
  onChange,
}: {
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
}) {
  return (
    <div className="flex items-center gap-6">
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="h-14 w-14 rounded-full"
        disabled={value <= min}
        onClick={() => onChange(value - 1)}
        aria-label="Fewer people"
      >
        <Minus className="h-5 w-5" />
      </Button>
      <div className="min-w-12 text-center text-5xl font-semibold tabular-nums" aria-live="polite">
        {value}
      </div>
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="h-14 w-14 rounded-full"
        disabled={value >= max}
        onClick={() => onChange(value + 1)}
        aria-label="More people"
      >
        <Plus className="h-5 w-5" />
      </Button>
    </div>
  );
}

/** Sticky action bar: stays above the phone keyboard and the home indicator. */
export function ActionBar({ children }: { children: ReactNode }) {
  return (
    <div className="sticky bottom-0 z-10 border-t border-border bg-background/95 px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur">
      <div className="mx-auto flex w-full max-w-lg items-center gap-3">{children}</div>
    </div>
  );
}
