"use client";

import dynamic from "next/dynamic";
import { LoaderCircle } from "lucide-react";
import { SimulationStatus } from "./SimulationStatus";

/**
 * The WebGL scene is loaded only in the browser (`ssr: false`), so Three.js and
 * texture loading never run during server prerendering. Everything else in the
 * workspace stays server-renderable.
 */
const EarthScene = dynamic(() => import("@/components/space/EarthScene"), {
  ssr: false,
  loading: () => <ViewportLoading />,
});

function ViewportLoading() {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-void">
      <LoaderCircle aria-hidden="true" className="h-5 w-5 animate-spin text-accent" strokeWidth={1.75} />
      <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-ink-faint">
        Initialising Earth view
      </span>
    </div>
  );
}

export function SimulationViewport() {
  return (
    <div className="absolute inset-0 overflow-hidden bg-void">
      <EarthScene />

      {/* Overlay layer: never blocks pointer or wheel input to the 3D canvas. */}
      <div className="pointer-events-none absolute inset-0">
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_58%,rgba(2,4,10,0.55)_100%)]"
        />

        <div className="absolute left-3 top-3 sm:left-4 sm:top-4">
          <SimulationStatus />
        </div>

        <div className="absolute right-3 top-3 hidden flex-col items-end gap-1.5 sm:right-4 sm:top-4 sm:flex">
          <span className="rounded border border-line/80 bg-void/60 px-2 py-1 font-mono text-[10px] uppercase tracking-[0.14em] text-ink-muted backdrop-blur-sm">
            Frame · ECI
          </span>
          <span className="rounded border border-line/80 bg-void/60 px-2 py-1 font-mono text-[10px] uppercase tracking-[0.14em] text-ink-muted backdrop-blur-sm">
            R⊕ 6,371 km
          </span>
        </div>

        <div className="absolute inset-x-3 bottom-3 flex items-end justify-between gap-3 sm:inset-x-4 sm:bottom-4">
          <span className="rounded border border-line/70 bg-void/55 px-2.5 py-1.5 text-[10px] text-ink-faint backdrop-blur-sm">
            <span className="sm:hidden">Drag to orbit · Pinch to zoom</span>
            <span className="hidden sm:inline">Drag to orbit · Scroll to zoom</span>
          </span>
          <span className="hidden rounded border border-line/70 bg-void/55 px-2.5 py-1.5 font-mono text-[10px] text-ink-faint backdrop-blur-sm sm:inline">
            1 scene unit = 6,371 km
          </span>
        </div>
      </div>
    </div>
  );
}
