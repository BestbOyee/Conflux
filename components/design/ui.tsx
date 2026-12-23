"use client";

import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils/cn";

export function SectionCard({
  title,
  description,
  actions,
  children,
  className,
  explainId,
}: {
  title?: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  explainId?: string;
}) {
  return (
    <section
      className={cn("cf-panel rounded-lg p-3 sm:p-3.5", className)}
      {...(explainId !== undefined ? { "data-explain-id": explainId } : {})}
    >
      {title !== undefined || actions !== undefined ? (
        <div className="mb-2.5 flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            {title !== undefined ? (
              <h3 className="text-[12px] font-semibold tracking-tight text-ink">{title}</h3>
            ) : null}
            {description !== undefined ? (
              <p className="mt-0.5 max-w-2xl text-[10px] leading-relaxed text-ink-muted">{description}</p>
            ) : null}
          </div>
          {actions !== undefined ? <div className="flex shrink-0 flex-wrap gap-1.5">{actions}</div> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function Badge({
  children,
  tone = "neutral",
  className,
}: {
  children: ReactNode;
  tone?: "neutral" | "good" | "warn" | "bad" | "info" | "proposed";
  className?: string;
}) {
  const toneClass: Record<string, string> = {
    neutral: "border-line text-ink-muted",
    good: "border-signal/40 bg-signal/10 text-signal",
    warn: "border-warn/40 bg-warn/10 text-warn",
    bad: "border-danger/40 bg-danger/10 text-danger",
    info: "border-accent/40 bg-accent/10 text-accent-strong",
    proposed: "border-[#c084fc]/45 bg-[#c084fc]/10 text-[#d8b4fe]",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[9px] font-medium leading-none",
        toneClass[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function TextField({
  label,
  value,
  onChange,
  placeholder,
  help,
  multiline = false,
  maxLength,
  disabled = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  help?: string;
  multiline?: boolean;
  maxLength?: number;
  disabled?: boolean;
}) {
  const id = `design-field-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  return (
    <label htmlFor={id} className="block">
      <span className="cf-section-label">{label}</span>
      {multiline ? (
        <textarea
          id={id}
          value={value}
          disabled={disabled}
          placeholder={placeholder}
          maxLength={maxLength}
          onChange={(event) => onChange(event.target.value)}
          rows={2}
          className="cf-input mt-1 w-full resize-y text-[11px]"
        />
      ) : (
        <input
          id={id}
          type="text"
          value={value}
          disabled={disabled}
          placeholder={placeholder}
          maxLength={maxLength}
          onChange={(event) => onChange(event.target.value)}
          className="cf-input mt-1 h-8 w-full text-[11px]"
        />
      )}
      {help !== undefined ? <span className="mt-1 block text-[9px] leading-snug text-ink-faint">{help}</span> : null}
    </label>
  );
}

export function NumberField({
  label,
  value,
  unit,
  min,
  max,
  step = 1,
  help,
  disabled = false,
  id: providedId,
  onCommit,
}: {
  label: string;
  value: number;
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  help?: string;
  disabled?: boolean;
  id?: string;
  /** Return an error string to reject the edit, or null on success. */
  onCommit: (value: number) => string | null;
}) {
  const id = providedId ?? `design-number-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  const [draft, setDraft] = useState<{ source: number; text: string; error: string | null }>({
    source: value,
    text: formatNumber(value),
    error: null,
  });
  const current = draft.source === value ? draft : { source: value, text: formatNumber(value), error: null };
  const text = current.text;
  const error = current.error;

  const commit = (raw: string): void => {
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) {
      setDraft({ source: value, text: raw, error: "Enter a finite number." });
      return;
    }
    if (min !== undefined && parsed < min) {
      setDraft({ source: value, text: raw, error: `Value must be at least ${formatNumber(min)}${unit ? ` ${unit}` : ""}.` });
      return;
    }
    if (max !== undefined && parsed > max) {
      setDraft({ source: value, text: raw, error: `Value must be at most ${formatNumber(max)}${unit ? ` ${unit}` : ""}.` });
      return;
    }
    const result = onCommit(parsed);
    if (result !== null) {
      setDraft({ source: value, text: raw, error: result });
      return;
    }
    setDraft({ source: parsed, text: formatNumber(parsed), error: null });
  };

  return (
    <label htmlFor={id} className="block">
      <span className="cf-section-label flex items-baseline justify-between gap-1">
        <span>{label}</span>
        {unit !== undefined ? <span className="normal-case tracking-normal text-ink-faint">{unit}</span> : null}
      </span>
      <input
        id={id}
        type="number"
        inputMode="decimal"
        value={text}
        step={step}
        min={min}
        max={max}
        disabled={disabled}
        onChange={(event) => setDraft({ source: value, text: event.target.value, error: null })}
        onBlur={(event) => commit(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            commit((event.target as HTMLInputElement).value);
          }
        }}
        className={cn("cf-input mt-1 h-8 w-full font-mono text-[11px]", error !== null && "border-danger/60")}
      />
      {error !== null ? (
        <span className="mt-1 block text-[9px] leading-snug text-danger">{error}</span>
      ) : help !== undefined ? (
        <span className="mt-1 block text-[9px] leading-snug text-ink-faint">{help}</span>
      ) : null}
    </label>
  );
}

export function SelectField({
  label,
  value,
  options,
  onChange,
  help,
  disabled = false,
}: {
  label: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onChange: (value: string) => void;
  help?: string;
  disabled?: boolean;
}) {
  const id = `design-select-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  return (
    <label htmlFor={id} className="block">
      <span className="cf-section-label">{label}</span>
      <select
        id={id}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        className="cf-input mt-1 h-8 w-full text-[11px]"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {help !== undefined ? <span className="mt-1 block text-[9px] leading-snug text-ink-faint">{help}</span> : null}
    </label>
  );
}

export function formatNumber(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return "0";
  if (Number.isInteger(value)) return String(value);
  return value.toFixed(digits).replace(/\.?0+$/, "");
}

export function formatPercent(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "n/a";
  return `${(value * 100).toFixed(digits)}%`;
}

export function formatScore(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "n/a";
  return value.toFixed(digits);
}

export function formatCost(value: number): string {
  return Number.isFinite(value) ? `${value.toFixed(0)} units` : "n/a";
}
