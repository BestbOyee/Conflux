"use client";

import { HelpCircle } from "lucide-react";
import { getExplanation } from "@/lib/tutorial/explanationRegistry";
import { cn } from "@/lib/utils/cn";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useTutorialStore } from "@/store/tutorialStore";

/** Open a concept explanation and record it for validated tutorial steps. */
export function openExplanationForUser(explanationId: string): void {
  useInterfaceStore.getState().openExplanation(explanationId);
  useTutorialStore.getState().recordExplanationOpened(explanationId);
}

interface ExplanationButtonProps {
  explanationId: string;
  /** Accessible label override. Defaults to the concept term. */
  label?: string;
  /** "icon" is compact for inspector rows; "chip" shows the term text. */
  mode?: "icon" | "chip";
  className?: string;
}

/**
 * Reusable access point to the centralized explanation registry. Used from
 * inspectors, analytics cards, controls, and tutorial step cards.
 */
export function ExplanationButton({
  explanationId,
  label,
  mode = "icon",
  className,
}: ExplanationButtonProps) {
  const entry = getExplanation(explanationId);
  if (entry === null) return null;
  const accessibleLabel = label ?? entry.term;

  return (
    <button
      type="button"
      data-explain-id={explanationId}
      title={`Explain: ${entry.term}`}
      aria-label={`Explain ${accessibleLabel}`}
      onClick={(event) => {
        event.stopPropagation();
        openExplanationForUser(explanationId);
      }}
      className={cn(
        mode === "chip"
          ? "inline-flex cursor-pointer items-center gap-1 rounded border border-line px-1.5 py-0.5 text-[9px] font-medium text-accent-strong transition-colors hover:border-accent/45 hover:bg-accent/[0.08]"
          : "inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-line/70 bg-white/[0.03] align-middle text-ink-muted transition-colors hover:border-accent/45 hover:bg-accent/10 hover:text-accent-strong",
        className,
      )}
    >
      <HelpCircle aria-hidden="true" className={mode === "chip" ? "h-3 w-3" : "h-3.5 w-3.5"} strokeWidth={2} />
      {mode === "chip" ? <span>{entry.term}</span> : null}
    </button>
  );
}
