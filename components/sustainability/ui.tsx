"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ExternalLink } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { openExplanationForUser } from "@/components/education/ExplanationButton";
import { getExplanation } from "@/lib/tutorial/explanationRegistry";
import { useSustainabilityStore } from "@/store/sustainabilityStore";
import {
  DataLabelBadge,
  EmptyNote,
  FreshnessBadge,
  InlineNotice,
  SectionCard,
  formatAge,
  formatDuration,
  formatKm,
  formatNumber,
  formatPercentFraction,
  formatSpeed,
  formatUtc,
  formatUtcShort,
  smallButtonClass,
  smallInputClass,
} from "@/components/real-world/ui";

export {
  DataLabelBadge,
  EmptyNote,
  FreshnessBadge,
  InlineNotice,
  SectionCard,
  formatAge,
  formatDuration,
  formatKm,
  formatNumber,
  formatPercentFraction,
  formatSpeed,
  formatUtc,
  formatUtcShort,
  smallButtonClass,
  smallInputClass,
};

export function LabelMuted({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={cn("text-[9px] leading-relaxed text-ink-faint", className)}>{children}</span>
  );
}

export function DataRow({
  label,
  value,
  badge,
}: {
  label: string;
  value: ReactNode;
  badge?: "REAL DATA" | "CALCULATED" | "SIMULATED" | "ASSUMED";
}) {
  return (
    <div className="flex items-baseline justify-between gap-2 py-0.5">
      <dt className="text-[10px] text-ink-faint">{label}</dt>
      <dd className="flex min-w-0 items-center gap-1.5 text-right font-mono text-[10px] text-ink">
        <span className="min-w-0 break-words">{value}</span>
        {badge !== undefined ? <DataLabelBadge label={badge} className="hidden px-1 py-0 text-[7px] sm:inline" /> : null}
      </dd>
    </div>
  );
}

export function NumberField({
  label,
  value,
  onCommit,
  min,
  max,
  step = 1,
  unit,
  hint,
  disabled = false,
  id,
  className,
}: {
  label: string;
  value: number;
  onCommit(value: number): void;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  hint?: string;
  disabled?: boolean;
  id?: string;
  className?: string;
}) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (inputRef.current !== null) inputRef.current.value = String(value);
  }, [value]);

  const commit = (): void => {
    const input = inputRef.current;
    if (input === null) return;
    const trimmed = input.value.trim();
    const parsed = Number(trimmed);
    if (
      trimmed.length === 0 ||
      !Number.isFinite(parsed) ||
      (min !== undefined && parsed < min) ||
      (max !== undefined && parsed > max)
    ) {
      input.value = String(value);
      return;
    }
    input.value = String(parsed);
    onCommit(parsed);
  };

  return (
    <label htmlFor={inputId} className={cn("block min-w-0", className)}>
      <span className="mb-0.5 block text-[9px] font-medium uppercase tracking-[0.08em] text-ink-faint">
        {label}
      </span>
      <span className="flex items-center gap-1">
        <input
          ref={inputRef}
          id={inputId}
          type="number"
          inputMode="decimal"
          defaultValue={String(value)}
          min={min}
          max={max}
          step={step}
          disabled={disabled}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              commit();
            }
          }}
          className={smallInputClass()}
        />
        {unit !== undefined ? <span className="shrink-0 text-[9px] text-ink-faint">{unit}</span> : null}
      </span>
      {hint !== undefined ? <span className="mt-0.5 block text-[8px] leading-snug text-ink-faint">{hint}</span> : null}
    </label>
  );
}

export function OptionalNumberField({
  label,
  value,
  onCommit,
  min,
  max,
  step = 1,
  unit,
  placeholder = "Any",
  id,
  className,
}: {
  label: string;
  value: number | null;
  onCommit(value: number | null): void;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  placeholder?: string;
  id?: string;
  className?: string;
}) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (inputRef.current !== null) inputRef.current.value = value === null ? "" : String(value);
  }, [value]);
  const commit = (): void => {
    const input = inputRef.current;
    if (input === null) return;
    const trimmed = input.value.trim();
    if (trimmed.length === 0) {
      input.value = "";
      onCommit(null);
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || (min !== undefined && parsed < min) || (max !== undefined && parsed > max)) {
      input.value = value === null ? "" : String(value);
      return;
    }
    input.value = String(parsed);
    onCommit(parsed);
  };
  return (
    <label htmlFor={inputId} className={cn("block min-w-0", className)}>
      <span className="mb-0.5 block text-[9px] font-medium uppercase tracking-[0.08em] text-ink-faint">
        {label}
      </span>
      <span className="flex items-center gap-1">
        <input
          ref={inputRef}
          id={inputId}
          type="number"
          inputMode="decimal"
          defaultValue={value === null ? "" : String(value)}
          min={min}
          max={max}
          step={step}
          placeholder={placeholder}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              commit();
            }
          }}
          className={smallInputClass()}
        />
        {unit !== undefined ? <span className="shrink-0 text-[9px] text-ink-faint">{unit}</span> : null}
      </span>
    </label>
  );
}

export function SelectField({
  label,
  value,
  onChange,
  options,
  disabled = false,
  hint,
  id,
  className,
}: {
  label: string;
  value: string;
  onChange(value: string): void;
  options: ReadonlyArray<{ value: string; label: string }>;
  disabled?: boolean;
  hint?: string;
  id?: string;
  className?: string;
}) {
  const generatedId = useId();
  const selectId = id ?? generatedId;
  return (
    <label htmlFor={selectId} className={cn("block min-w-0", className)}>
      <span className="mb-0.5 block text-[9px] font-medium uppercase tracking-[0.08em] text-ink-faint">
        {label}
      </span>
      <select
        id={selectId}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        className={smallInputClass()}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {hint !== undefined ? <span className="mt-0.5 block text-[8px] leading-snug text-ink-faint">{hint}</span> : null}
    </label>
  );
}

export function ToggleRow({
  checked,
  onChange,
  label,
  hint,
  disabled = false,
}: {
  checked: boolean;
  onChange(checked: boolean): void;
  label: string;
  hint?: string;
  disabled?: boolean;
}) {
  return (
    <label
      className={cn(
        "flex cursor-pointer items-start gap-2 rounded border border-line/70 bg-void/25 px-2 py-1.5 text-[10px] leading-snug text-ink-muted transition-colors hover:border-line-strong",
        disabled && "cursor-not-allowed opacity-50",
      )}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-0.5 h-3 w-3 shrink-0 accent-sky-400"
      />
      <span className="min-w-0">
        <span className="block font-medium text-ink">{label}</span>
        {hint !== undefined ? <span className="mt-0.5 block text-[9px] text-ink-faint">{hint}</span> : null}
      </span>
    </label>
  );
}

export function ConceptLinkButton({
  explanationId,
  label,
  className,
}: {
  explanationId: string;
  label?: string;
  className?: string;
}) {
  const entry = getExplanation(explanationId);
  const markOpened = useSustainabilityStore((state) => state.markExplanationOpened);
  return (
    <button
      type="button"
      onClick={() => {
        markOpened(explanationId);
        openExplanationForUser(explanationId);
      }}
      className={cn(
        "inline-flex cursor-pointer items-center gap-1 rounded border border-line px-1.5 py-0.5 text-[9px] text-ink-muted transition-colors hover:border-accent/40 hover:text-ink",
        className,
      )}
      title={`Open Academy explanation: ${entry?.term ?? explanationId}`}
    >
      <ExternalLink aria-hidden="true" className="h-2.5 w-2.5" />
      {label ?? entry?.term ?? explanationId}
    </button>
  );
}

export type TechnicalExplanationLevel = "foundational" | "intermediate" | "advanced";

export function TechnicalExplanationLevels({
  levels,
  defaultLevel = "foundational",
}: {
  levels: Record<TechnicalExplanationLevel, ReactNode>;
  defaultLevel?: TechnicalExplanationLevel;
}) {
  const [level, setLevel] = useState<TechnicalExplanationLevel>(defaultLevel);
  const id = useId();
  const entries: Array<{ id: TechnicalExplanationLevel; label: string; hint: string }> = [
    { id: "foundational", label: "Foundational", hint: "What is happening and why it matters" },
    { id: "intermediate", label: "Intermediate", hint: "Geometry, rates and uncertainty" },
    { id: "advanced", label: "Advanced", hint: "Numerical method, frames and limits" },
  ];
  const active = entries.find((entry) => entry.id === level) ?? entries[0]!;
  return (
    <div className="rounded-md border border-line bg-void/25 p-2">
      <div role="tablist" aria-label="Technical explanation level" className="flex flex-wrap gap-1">
        {entries.map((entry) => (
          <button
            key={entry.id}
            type="button"
            role="tab"
            id={`${id}-tab-${entry.id}`}
            aria-selected={level === entry.id}
            aria-controls={`${id}-panel`}
            onClick={() => setLevel(entry.id)}
            className={cn(
              "cursor-pointer rounded border px-2 py-1 text-[9px] font-medium transition-colors",
              level === entry.id
                ? "border-accent/50 bg-accent/15 text-accent-strong"
                : "border-line text-ink-muted hover:text-ink",
            )}
          >
            {entry.label}
          </button>
        ))}
      </div>
      <p className="mt-1 text-[8px] text-ink-faint">{active.hint}</p>
      <div
        id={`${id}-panel`}
        role="tabpanel"
        aria-labelledby={`${id}-tab-${level}`}
        className="mt-1.5 space-y-1.5 text-[10px] leading-relaxed text-ink-muted"
      >
        {levels[level]}
      </div>
    </div>
  );
}

export function BadgeChip({
  children,
  tone = "neutral",
  className,
}: {
  children: ReactNode;
  tone?: "neutral" | "real" | "calc" | "sim" | "assumed" | "warn";
  className?: string;
}) {
  const toneClass =
    tone === "real"
      ? "border-signal/45 bg-signal/10 text-signal"
      : tone === "calc"
        ? "border-sky-400/45 bg-sky-400/10 text-sky-200"
        : tone === "sim"
          ? "border-violet-400/45 bg-violet-400/10 text-violet-200"
          : tone === "assumed"
            ? "border-amber-400/45 bg-amber-400/10 text-amber-200"
            : tone === "warn"
              ? "border-warn/45 bg-warn/10 text-warn"
              : "border-line bg-void/40 text-ink-muted";
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[8px] font-semibold uppercase tracking-[0.06em]",
        toneClass,
        className,
      )}
    >
      {children}
    </span>
  );
}
