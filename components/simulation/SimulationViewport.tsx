"use client";

import {
  useRef,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from "react";
import dynamic from "next/dynamic";
import { LoaderCircle, X } from "lucide-react";
import {
  AFFECTED_HIGHLIGHT_COLOR,
  ANALYSIS_HIGHLIGHT_COLOR,
  CONGESTION_HIGH_COLOR,
  CONGESTION_MODERATE_COLOR,
  DEGRADED_LINK_COLOR,
  DISCONNECTED_NODE_COLOR,
  ENVIRONMENT_SATELLITE_COLOR,
  FAILED_LINK_COLOR,
  GROUND_STATION_COLOR,
  INTER_SATELLITE_LINK_COLOR,
  OVERLOADED_LINK_COLOR,
  PROPOSED_SATELLITE_COLOR,
  RECOVERY_COLOR,
  SATELLITE_GROUND_LINK_COLOR,
  TEMPORARY_UNAVAILABLE_LINK_COLOR,
} from "@/components/space/networkVisuals";
import { SATELLITE_CATEGORY_COLORS } from "@/components/space/satelliteVisuals";
import { GeographicInspector } from "@/components/space/geography/GeographicInspector";
import { GeographicSearch } from "@/components/space/geography/GeographicSearch";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useTutorialStore } from "@/store/tutorialStore";
import { LayerControls } from "./LayerControls";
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

export function SimulationViewport({
  showLayerControls = true,
}: {
  showLayerControls?: boolean;
}) {
  const analysisHighlight = useInterfaceStore((state) => state.analysisHighlight);
  const previewInfrastructure = useInterfaceStore((state) => state.previewInfrastructure);
  const clearAnalysisVisuals = useInterfaceStore((state) => state.clearAnalysisVisuals);
  const hasAnalysisOverlay = analysisHighlight !== null || previewInfrastructure !== null;
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const rotateRecordedRef = useRef(false);
  const pinchRef = useRef<{ distance: number; recorded: boolean } | null>(null);

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    rotateRecordedRef.current = false;
    if (pointersRef.current.size === 2) {
      const points = [...pointersRef.current.values()];
      const first = points[0];
      const second = points[1];
      pinchRef.current =
        first !== undefined && second !== undefined
          ? { distance: Math.hypot(first.x - second.x, first.y - second.y), recorded: false }
          : null;
    }
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const previous = pointersRef.current.get(event.pointerId);
    if (previous === undefined) return;
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointersRef.current.size === 1) {
      if (
        !rotateRecordedRef.current &&
        Math.hypot(event.clientX - previous.x, event.clientY - previous.y) > 5
      ) {
        rotateRecordedRef.current = true;
        useTutorialStore.getState().recordViewportInteraction("rotate");
      }
      return;
    }
    if (pointersRef.current.size >= 2) {
      const points = [...pointersRef.current.values()];
      const first = points[0];
      const second = points[1];
      if (first === undefined || second === undefined) return;
      const distance = Math.hypot(first.x - second.x, first.y - second.y);
      if (pinchRef.current === null) {
        pinchRef.current = { distance, recorded: false };
      } else if (!pinchRef.current.recorded && Math.abs(distance - pinchRef.current.distance) > 8) {
        pinchRef.current.recorded = true;
        useTutorialStore.getState().recordViewportInteraction("zoom");
      }
    }
  };

  const handlePointerEnd = (event: ReactPointerEvent<HTMLDivElement>): void => {
    pointersRef.current.delete(event.pointerId);
    if (pointersRef.current.size < 2) pinchRef.current = null;
    rotateRecordedRef.current = false;
  };

  const handleWheel = (event: ReactWheelEvent<HTMLDivElement>): void => {
    if (event.deltaY !== 0) {
      useTutorialStore.getState().recordViewportInteraction("zoom");
    }
  };

  return (
    <div
      data-tutorial-id="viewport"
      data-explain-id="viewport"
      className="absolute inset-0 overflow-hidden bg-void"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onWheel={handleWheel}
    >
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

        <div className="pointer-events-auto absolute right-3 top-3 flex flex-col items-end gap-1.5 sm:right-4 sm:top-4">
          <div className="flex items-center gap-1.5">
            <GeographicSearch />
            {showLayerControls ? <LayerControls /> : null}
          </div>
          <details className="relative rounded border border-line/70 bg-void/75 px-2 py-1 text-[10px] leading-none text-ink-faint backdrop-blur-sm">
            <summary className="cursor-pointer list-none select-none py-0.5 text-[10px] font-medium text-ink-muted hover:text-ink">
              Legend & view info
            </summary>
            <div
              aria-label="Scene legend"
              className="mt-1.5 flex w-48 flex-col gap-1.5 border-t border-line/60 pt-2 text-[10px]"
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
                Permanent failure
              </span>
              <span className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="h-[2px] w-3 rounded-full"
                  style={{ backgroundColor: TEMPORARY_UNAVAILABLE_LINK_COLOR }}
                />
                Temporary outage
              </span>
              <span className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="h-[2px] w-3 rounded-full"
                  style={{ backgroundColor: DEGRADED_LINK_COLOR }}
                />
                Degraded link
              </span>
              <span className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="h-[2px] w-3 rounded-full"
                  style={{ backgroundColor: OVERLOADED_LINK_COLOR }}
                />
                Overloaded link
              </span>
              <span className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full border"
                  style={{ borderColor: ENVIRONMENT_SATELLITE_COLOR }}
                />
                Environment-affected
              </span>
              <span className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full border"
                  style={{ borderColor: RECOVERY_COLOR }}
                />
                Recovery
              </span>
              <span className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full border"
                  style={{ borderColor: DISCONNECTED_NODE_COLOR }}
                />
                Disconnected (layer)
              </span>
              <span className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full border"
                  style={{ borderColor: CONGESTION_MODERATE_COLOR }}
                />
                <span
                  aria-hidden="true"
                  className="-ml-2 h-2 w-2 rounded-full border"
                  style={{ borderColor: CONGESTION_HIGH_COLOR }}
                />
                Congested shells (not collision risk)
              </span>
              <span className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full border"
                  style={{ borderColor: AFFECTED_HIGHLIGHT_COLOR }}
                />
                Latest-event affected
              </span>
              <span className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full border"
                  style={{ borderColor: ANALYSIS_HIGHLIGHT_COLOR }}
                />
                Analysis highlight
              </span>
              <span className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: PROPOSED_SATELLITE_COLOR }}
                />
                Proposed addition
              </span>
              <span className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full border border-cyan-300"
                />
                Ground-connected ring
              </span>
              <span className="mt-1 border-t border-line/60 pt-1.5 font-mono text-[9px] text-ink-faint">
                Frame ECI · 1 unit = 6,371 km
              </span>
            </div>
          </details>
        </div>

        {hasAnalysisOverlay ? (
          <div className="pointer-events-auto absolute left-1/2 top-3 flex max-w-[calc(100%-1.5rem)] -translate-x-1/2 items-center gap-2 rounded-md border border-accent/35 bg-void/85 px-2.5 py-1.5 text-[10px] text-ink shadow-lg backdrop-blur sm:top-4">
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 shrink-0 rounded-full"
              style={{
                backgroundColor: analysisHighlight?.color ?? PROPOSED_SATELLITE_COLOR,
              }}
            />
            <span className="min-w-0 truncate">
              {analysisHighlight?.label ?? previewInfrastructure?.label ?? "Analysis overlay"}
            </span>
            <button
              type="button"
              onClick={clearAnalysisVisuals}
              aria-label="Clear analysis overlay"
              className="inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded text-ink-faint transition-colors hover:bg-white/[0.06] hover:text-ink"
            >
              <X aria-hidden="true" className="h-3 w-3" />
            </button>
          </div>
        ) : null}

        <div className="absolute inset-x-3 bottom-3 flex items-end justify-between gap-3 sm:inset-x-4 sm:bottom-4">
          <div className="flex min-w-0 flex-col items-start gap-1.5">
            <div
              aria-label="Core scene legend"
              className="flex max-w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-line/70 bg-void/70 px-2.5 py-1.5 text-[10px] leading-none text-ink-muted backdrop-blur-sm"
            >
              <span className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: SATELLITE_CATEGORY_COLORS.communication }}
                />
                Satellite
              </span>
              <span className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 shrink-0 rotate-45"
                  style={{ backgroundColor: GROUND_STATION_COLOR }}
                />
                Ground station
              </span>
              <span className="flex items-center gap-1.5">
                <span aria-hidden="true" className="flex shrink-0 items-center gap-0.5">
                  <span
                    className="h-[2px] w-2 rounded-full"
                    style={{ backgroundColor: SATELLITE_GROUND_LINK_COLOR }}
                  />
                  <span
                    className="h-[2px] w-2 rounded-full"
                    style={{ backgroundColor: INTER_SATELLITE_LINK_COLOR }}
                  />
                </span>
                Healthy links
              </span>
              <span className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="h-[2px] w-3 shrink-0 rounded-full"
                  style={{ backgroundColor: FAILED_LINK_COLOR }}
                />
                Failure / outage
              </span>
            </div>
            <span className="rounded border border-line/70 bg-void/65 px-2.5 py-1.5 text-[10px] text-ink-faint backdrop-blur-sm">
              <span className="sm:hidden">Drag to orbit · Pinch to zoom · Tap to select or inspect a location</span>
              <span className="hidden sm:inline">Drag to orbit · Right-drag to pan · Scroll to zoom · Click a node, link, orbit path, or the globe to inspect</span>
            </span>
          </div>
          <GeographicInspector />
        </div>
      </div>
    </div>
  );
}
