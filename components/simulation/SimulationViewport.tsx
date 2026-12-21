"use client";

import dynamic from "next/dynamic";
import { LoaderCircle } from "lucide-react";
import {
  AFFECTED_HIGHLIGHT_COLOR,
  FAILED_LINK_COLOR,
  GROUND_STATION_COLOR,
  INTER_SATELLITE_LINK_COLOR,
  SATELLITE_GROUND_LINK_COLOR,
} from "@/components/space/networkVisuals";
import { SATELLITE_CATEGORY_COLORS } from "@/components/space/satelliteVisuals";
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
          <div
            aria-label="Scene legend"
            className="mt-0.5 flex flex-col gap-1 rounded border border-line/70 bg-void/55 px-2 py-1.5 text-[9px] leading-none text-ink-faint backdrop-blur-sm"
          >
            <span className="flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: SATELLITE_CATEGORY_COLORS.communication }}
              />
              Satellite
            </span>
            <span className="flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 rotate-45"
                style={{ backgroundColor: GROUND_STATION_COLOR }}
              />
              Ground station
            </span>
            <span className="flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="h-[2px] w-3 rounded-full"
                style={{ backgroundColor: SATELLITE_GROUND_LINK_COLOR }}
              />
              Sat-ground link
            </span>
            <span className="flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="h-[2px] w-3 rounded-full"
                style={{ backgroundColor: INTER_SATELLITE_LINK_COLOR }}
              />
              Inter-satellite link
            </span>
            <span className="flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="h-[2px] w-3 rounded-full"
                style={{ backgroundColor: FAILED_LINK_COLOR }}
              />
              Failed link
            </span>
            <span className="flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full border"
                style={{ borderColor: AFFECTED_HIGHLIGHT_COLOR }}
              />
              Latest-event affected
            </span>
          </div>
        </div>

        <div className="absolute inset-x-3 bottom-3 flex items-end justify-between gap-3 sm:inset-x-4 sm:bottom-4">
          <span className="rounded border border-line/70 bg-void/55 px-2.5 py-1.5 text-[10px] text-ink-faint backdrop-blur-sm">
            <span className="sm:hidden">Drag to orbit · Pinch to zoom</span>
            <span className="hidden sm:inline">Drag to orbit · Scroll to zoom · Click a node or link to inspect</span>
          </span>
          <span className="hidden rounded border border-line/70 bg-void/55 px-2.5 py-1.5 font-mono text-[10px] text-ink-faint backdrop-blur-sm sm:inline">
            1 scene unit = 6,371 km
          </span>
        </div>
      </div>
    </div>
  );
}
