"use client";

import { useState } from "react";
import { History } from "lucide-react";
import { ExplanationButton } from "@/components/education/ExplanationButton";
import { formatElapsedSeconds } from "@/lib/format/time";
import { cn } from "@/lib/utils/cn";
import { useSimulationStore } from "@/store/simulationStore";
import type { SimulationEventRecord, SimulationEventSource } from "@/types/simulation";

const SECTION_LABEL_CLASS =
  "text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-faint";

const SOURCE_LABELS: Record<SimulationEventSource, string> = {
  user: "User",
  scenario: "Scenario",
  automatic: "Auto",
};

const SOURCE_STYLES: Record<SimulationEventSource, string> = {
  user: "border-accent/30 bg-accent/10 text-accent-strong",
  scenario: "border-warn/30 bg-warn/10 text-warn",
  automatic: "border-danger/30 bg-danger/10 text-danger",
};

function sourceBadge(record: SimulationEventRecord) {
  return (
    <span
      className={cn(
        "shrink-0 rounded border px-1 py-0.5 font-mono text-[9px] uppercase tracking-[0.06em]",
        SOURCE_STYLES[record.source],
      )}
    >
      {SOURCE_LABELS[record.source]}
    </span>
  );
}

/**
 * Chronological event history and selected-event details. Shows direct
 * effects separately from indirect network consequences.
 */
export function EventHistory() {
  const eventHistory = useSimulationStore((state) => state.simulationState.eventHistory);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const latest = eventHistory.length > 0 ? (eventHistory[eventHistory.length - 1] ?? null) : null;
  const selected =
    eventHistory.find((record) => record.id === selectedId) ?? latest ?? null;

  return (
    <section
      className="border-b border-line px-4 py-3"
      aria-label="Event history"
      data-tutorial-id="event-history"
      data-explain-id="event-history"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <h3 className={SECTION_LABEL_CLASS}>Event history</h3>
          <ExplanationButton explanationId="cascading-failures" />
        </div>
        <span className="inline-flex items-center gap-1 font-mono text-[10px] text-ink-faint">
          <History aria-hidden="true" className="h-3 w-3" strokeWidth={1.75} />
          {eventHistory.length} {eventHistory.length === 1 ? "event" : "events"}
        </span>
      </div>

      {eventHistory.length === 0 ? (
        <p className="mt-1.5 text-[11px] text-ink-faint">
          No events yet. Apply a disruption to start the record.
        </p>
      ) : (
        <>
          <ul aria-label="Event chronology" className="mt-2 max-h-36 space-y-1 overflow-y-auto pr-1">
            {eventHistory.map((record) => {
              const isSelected = selected?.id === record.id;
              return (
                <li key={record.id}>
                  <button
                    type="button"
                    data-tutorial-action="review-event"
                    onClick={() => setSelectedId(record.id)}
                    aria-pressed={isSelected}
                    className={cn(
                      "flex w-full cursor-pointer items-start gap-2 rounded border px-2 py-1.5 text-left transition-colors",
                      isSelected
                        ? "border-accent/35 bg-accent/10"
                        : "border-line/60 bg-panel/30 hover:border-line hover:bg-white/[0.03]",
                    )}
                  >
                    <span className="mt-0.5 shrink-0 font-mono text-[9px] tabular-nums text-ink-faint">
                      {formatElapsedSeconds(record.occurredAtSimSeconds)}
                    </span>
                    <span className="min-w-0 flex-1 text-[10px] leading-snug text-ink-muted">
                      {record.description}
                    </span>
                    {sourceBadge(record)}
                  </button>
                </li>
              );
            })}
          </ul>

          {selected !== null ? (
            <div className="mt-2.5 rounded-md border border-line/70 bg-void/35 px-3 py-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-mono text-[10px] text-ink">{selected.eventType}</div>
                  <div className="mt-0.5 truncate text-[10px] text-ink-faint">
                    {selected.targetKind} · {selected.targetId}
                  </div>
                </div>
                {sourceBadge(selected)}
              </div>
              <p className="mt-1.5 text-[10px] leading-relaxed text-ink-muted">
                {selected.description}
              </p>
              {selected.causedByEventId !== null ? (
                <p className="mt-1 text-[10px] text-ink-faint">
                  Caused by{" "}
                  <button
                    type="button"
                    onClick={() => setSelectedId(selected.causedByEventId)}
                    className="cursor-pointer font-mono text-accent-strong underline decoration-accent/40 hover:text-accent"
                  >
                    {selected.causedByEventId}
                  </button>
                </p>
              ) : null}

              <div className="mt-2 border-t border-line/70 pt-2">
                <div className="text-[10px] font-semibold text-ink-faint">Direct effects</div>
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[10px] leading-relaxed text-ink-muted">
                  {selected.directEffects.map((effect, index) => (
                    <li key={`${selected.id}-direct-${index}`}>{effect}</li>
                  ))}
                </ul>
              </div>

              <div className="mt-2 border-t border-line/70 pt-2">
                <div className="text-[10px] font-semibold text-ink-faint">
                  Indirect consequences · {selected.consequences.length}
                </div>
                {selected.consequences.length === 0 ? (
                  <p className="mt-1 text-[10px] leading-relaxed text-ink-faint">
                    No indirect consequences detected.
                  </p>
                ) : (
                  <ul className="mt-1 space-y-1">
                    {selected.consequences.map((consequence) => (
                      <li
                        key={consequence.id}
                        className="rounded border border-warn/20 bg-warn/[0.04] px-2 py-1.5 text-[10px] leading-relaxed text-ink-muted"
                      >
                        <div className="font-mono text-[9px] uppercase tracking-[0.06em] text-warn">
                          {consequence.kind} · {consequence.targetId}
                        </div>
                        <div className="mt-0.5">{consequence.description}</div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {selected.affectedNodeKeys.length > 0 || selected.affectedLinkIds.length > 0 ? (
                <div className="mt-2 border-t border-line/70 pt-2 text-[10px] text-ink-faint">
                  Affected nodes: {selected.affectedNodeKeys.length} · affected links:{" "}
                  {selected.affectedLinkIds.length}
                </div>
              ) : null}
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
