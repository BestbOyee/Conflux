"use client";

import { X } from "lucide-react";
import { REAL_WORLD_INTRO_STEPS } from "@/lib/real-world/intro/realWorldIntro";
import { useRealWorldStore } from "@/store/realWorldStore";
import { DataLabelBadge, smallButtonClass } from "./ui";

export function RealWorldIntro() {
  const introOpen = useRealWorldStore((state) => state.introOpen);
  const introStep = useRealWorldStore((state) => state.introStep);
  const setIntroStep = useRealWorldStore((state) => state.setIntroStep);
  const closeIntro = useRealWorldStore((state) => state.closeIntro);

  if (!introOpen) return null;
  const step = REAL_WORLD_INTRO_STEPS[Math.max(0, Math.min(REAL_WORLD_INTRO_STEPS.length - 1, introStep))]!;
  const isFirst = introStep <= 0;
  const isLast = introStep >= REAL_WORLD_INTRO_STEPS.length - 1;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/65 p-3 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rw-intro-title"
    >
      <div className="w-full max-w-lg rounded-xl border border-line bg-abyss p-4 shadow-2xl">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-[9px] font-semibold uppercase tracking-[0.14em] text-ink-faint">
              Real-World Space · first-time introduction
            </div>
            <h2 id="rw-intro-title" className="mt-1 text-[15px] font-semibold text-ink">
              {step.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={closeIntro}
            aria-label="Close introduction"
            className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded border border-line text-ink-faint hover:text-ink"
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-2 flex items-center gap-2">
          <DataLabelBadge label={step.label} />
          <span className="text-[9px] text-ink-faint">
            Step {introStep + 1} of {REAL_WORLD_INTRO_STEPS.length}
          </span>
        </div>

        <p className="mt-3 text-[12px] leading-relaxed text-ink">{step.summary}</p>
        <p className="mt-2 rounded-md border border-line bg-void/40 p-2.5 text-[10px] leading-relaxed text-ink-muted">
          {step.detail}
        </p>
        <p className="mt-2 text-[9px] leading-relaxed text-ink-faint">
          You can reopen this introduction at any time from the Data overview card in the 3D scene.
        </p>

        <div className="mt-4 flex items-center justify-between gap-2">
          <div className="flex gap-1" aria-hidden="true">
            {REAL_WORLD_INTRO_STEPS.map((item, index) => (
              <span
                key={item.id}
                className={
                  index === introStep
                    ? "h-1.5 w-4 rounded-full bg-accent"
                    : "h-1.5 w-1.5 rounded-full bg-line-strong"
                }
              />
            ))}
          </div>
          <div className="flex gap-1.5">
            <button type="button" onClick={closeIntro} className={smallButtonClass()}>
              Skip
            </button>
            <button
              type="button"
              onClick={() => setIntroStep(introStep - 1)}
              disabled={isFirst}
              className={smallButtonClass()}
            >
              Back
            </button>
            <button
              type="button"
              onClick={() => {
                if (isLast) closeIntro();
                else setIntroStep(introStep + 1);
              }}
              className="inline-flex h-7 cursor-pointer items-center justify-center rounded border border-accent/45 bg-accent/15 px-3 text-[10px] font-semibold text-accent-strong hover:bg-accent/20"
            >
              {isLast ? "Finish" : "Next"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
