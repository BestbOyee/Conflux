"use client";

import { useEffect } from "react";
import { BookOpen, X } from "lucide-react";
import { getExplanation } from "@/lib/tutorial/explanationRegistry";
import { useInterfaceStore } from "@/store/interfaceStore";
import { openExplanationForUser } from "./ExplanationButton";

const CATEGORY_LABELS = {
  orbit: "Orbit",
  network: "Network",
  measurement: "Measurement",
  design: "Design",
  method: "Method",
} as const;

/**
 * Shared compact concept explanation dialog. Opened from inspector and
 * analytics explanation buttons, tutorial step cards, and the help panel.
 */
export function ExplanationDialog() {
  const activeExplanationId = useInterfaceStore((state) => state.activeExplanationId);
  const closeExplanation = useInterfaceStore((state) => state.closeExplanation);
  const entry = getExplanation(activeExplanationId);

  useEffect(() => {
    if (entry === null) return;
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") closeExplanation();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [entry, closeExplanation]);

  if (entry === null) return null;

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="explanation-dialog-title"
    >
      <button
        type="button"
        aria-label="Close explanation"
        className="absolute inset-0 cursor-pointer bg-black/60 backdrop-blur-sm"
        onClick={closeExplanation}
      />
      <div className="cf-panel cf-scroll-region relative z-10 max-h-[85dvh] w-full max-w-md overflow-y-auto border-line-strong bg-panel p-4 shadow-2xl shadow-black/60">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[9px] font-semibold uppercase tracking-[0.18em] text-accent">
              <BookOpen aria-hidden="true" className="h-3 w-3" />
              {CATEGORY_LABELS[entry.category]} concept
            </div>
            <h2
              id="explanation-dialog-title"
              className="mt-1 text-[15px] font-semibold tracking-tight text-ink"
            >
              {entry.term}
            </h2>
          </div>
          <button
            type="button"
            autoFocus
            aria-label="Close explanation"
            onClick={closeExplanation}
            className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded text-ink-faint transition-colors hover:bg-white/5 hover:text-ink"
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 space-y-3 text-[11px] leading-relaxed">
          <section>
            <h3 className="cf-section-label">Plain-language definition</h3>
            <p className="mt-1 text-ink">{entry.definition}</p>
          </section>
          <section>
            <h3 className="cf-section-label">Why it matters</h3>
            <p className="mt-1 text-ink-muted">{entry.whyItMatters}</p>
          </section>
          <section>
            <h3 className="cf-section-label">In CONFLUX</h3>
            <p className="mt-1 text-ink-muted">{entry.inConflux}</p>
          </section>
          {entry.example !== undefined ? (
            <section className="cf-panel-inset p-2.5">
              <h3 className="cf-section-label">Practical example</h3>
              <p className="mt-1 text-ink-muted">{entry.example}</p>
            </section>
          ) : null}
          {entry.relatedIds.length > 0 ? (
            <section>
              <h3 className="cf-section-label">Related concepts</h3>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {entry.relatedIds.map((relatedId) => {
                  const related = getExplanation(relatedId);
                  if (related === null) return null;
                  return (
                    <button
                      key={relatedId}
                      type="button"
                      onClick={() => openExplanationForUser(relatedId)}
                      className="cursor-pointer rounded border border-line px-2 py-1 text-[10px] text-ink-muted transition-colors hover:border-accent/40 hover:text-ink"
                    >
                      {related.term}
                    </button>
                  );
                })}
              </div>
            </section>
          ) : null}
          <p className="text-[9px] leading-relaxed text-ink-faint">
            CONFLUX metrics are model-based. Where a value is sampled or a heuristic, the
            explanation says so.
          </p>
        </div>
      </div>
    </div>
  );
}
