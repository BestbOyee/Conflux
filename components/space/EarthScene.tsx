"use client";

import { Suspense, useCallback, useRef } from "react";
import { OrbitControls, Preload } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { useIntelligenceReport } from "@/hooks/useIntelligenceReport";
import { scenePointToGeodeticAtTime } from "@/lib/geography/coordinateTransforms";
import { recommendedDprRange } from "@/lib/rendering/renderingQuality";
import { useEarthStore } from "@/store/earthStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";
import { CommunicationLinkLayer } from "./CommunicationLinkLayer";
import { CongestedOrbitalLayer } from "./CongestedOrbitalLayer";
import { CoverageLayer } from "./CoverageLayer";
import { Earth } from "./earth/Earth";
import { EarthCameraController } from "./earth/EarthCameraController";
import { EnvironmentalEffectsLayer } from "./EnvironmentalEffectsLayer";
import { GroundStationLayer } from "./GroundStationLayer";
import { IntelligenceOverlayLayer } from "./IntelligenceOverlayLayer";
import { PreviewInfrastructureLayer } from "./PreviewInfrastructureLayer";
import { AgentOverlayLayer } from "./AgentOverlayLayer";
import { SatelliteLayer } from "./SatelliteLayer";
import { SpaceEnvironment } from "./SpaceEnvironment";
import { SCENE_CAMERA_POSITION } from "./sceneConstants";

/**
 * Interactive Earth scene. Loaded with `ssr: false` from SimulationViewport.
 *
 * Frame: ECI (inertial) mapped to Three.js Y-up with Earth radius = 1 unit.
 * Satellites are propagated every frame from orbital elements via
 * lib/simulation/space/orbitalMechanics.ts and positioned with `eciToScene`.
 * Ground stations are placed from geodetic coordinates via `geodeticToEci` and
 * `eciToScene`, so they rotate with the GMST-oriented Earth mesh. Active links
 * come only from the engine's communication graph; no connection is hardcoded
 * in the scene. Layer toggles read the presentation store and never alter the
 * simulation engine.
 *
 * Phase 16 adds the high-fidelity Earth layers (day/night shader, terrain,
 * atmosphere, clouds, geography), geographic search/inspection, and smooth
 * camera focus. The globe click only updates presentation selection; all
 * satellite, station, link, and coverage geometry still comes from the same
 * simulation transform chain.
 */
const INTELLIGENCE_OVERLAY_OPTIONS = {
  includeRecommendations: false,
  coverageStepDeg: 30,
  dependencySampleStepDeg: 30,
} as const;

/**
 * Camera bounds keep the globe in view and prevent zooming inside the Earth
 * mesh. The closer minimum distance allows viewing terrain detail at High
 * quality; the maximum keeps the largest demonstration orbit visible.
 */
const SCENE_MIN_DISTANCE = 1.15;
const SCENE_MAX_DISTANCE = 8;

export default function EarthScene() {
  const selectEntity = useInterfaceStore((state) => state.selectEntity);
  const selectGeographicLocation = useEarthStore((state) => state.selectGeographicLocation);
  const effectiveQuality = useEarthStore((state) => state.effectiveQuality);
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const pointerDownRef = useRef<{ x: number; y: number } | null>(null);
  const intelligenceOverlayEnabled = useInterfaceStore(
    (state) =>
      state.layerVisibility.criticalInfrastructure ||
      state.layerVisibility.vulnerableInfrastructure ||
      state.layerVisibility.dependencyConnections ||
      state.layerVisibility.capacityBottlenecks ||
      state.layerVisibility.coverageWeaknesses,
  );
  const intelligenceReport = useIntelligenceReport(
    intelligenceOverlayEnabled ? INTELLIGENCE_OVERLAY_OPTIONS : null,
  );

  const handleSurfaceClick = useCallback(
    (point: { x: number; y: number; z: number }): void => {
      const clock = useSimulationStore.getState().clock;
      const unixSeconds = clock.epochUnixSeconds + clock.timeSeconds;
      try {
        const geodetic = scenePointToGeodeticAtTime(point, unixSeconds);
        selectGeographicLocation(geodetic);
      } catch {
        // The Earth's center has no geographic coordinates; ignore.
      }
    },
    [selectGeographicLocation],
  );

  const dpr = recommendedDprRange(effectiveQuality);

  return (
    <Canvas
      className="cursor-grab active:cursor-grabbing"
      dpr={dpr}
      camera={{ position: SCENE_CAMERA_POSITION, fov: 38, near: 0.05, far: 200 }}
      gl={{ antialias: true, powerPreference: "high-performance" }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.02;
        gl.domElement.addEventListener("pointerdown", (event) => {
          pointerDownRef.current = { x: event.clientX, y: event.clientY };
        });
      }}
      onPointerMissed={(event) => {
        // Do not clear selections when the pointer was dragged to rotate the camera.
        const down = pointerDownRef.current;
        if (down !== null && Math.hypot(event.clientX - down.x, event.clientY - down.y) > 5) {
          return;
        }
        selectEntity(null);
        selectGeographicLocation(null);
      }}
      role="img"
      aria-label="Interactive 3D view of Earth with realistic terrain, atmosphere, clouds, day and night illumination, satellites, ground stations, active and failed communication links in an inertial reference frame, including optional network connectivity, geographic coverage, analytical highlights, and proposed infrastructure previews. Drag to orbit, right-drag to pan, scroll or pinch to zoom, click the globe to inspect a geographic location, and select a satellite, ground station, link, or orbit path."
    >
      <color attach="background" args={["#03060c"]} />
      <SpaceEnvironment />

      <Suspense fallback={null}>
        <Earth onSurfaceClick={handleSurfaceClick} />
        <CoverageLayer />
      </Suspense>

      <EnvironmentalEffectsLayer />
      <CongestedOrbitalLayer />
      <GroundStationLayer intelligenceReport={intelligenceReport} />
      <CommunicationLinkLayer />
      <SatelliteLayer intelligenceReport={intelligenceReport} />
      <IntelligenceOverlayLayer report={intelligenceReport} />
      <PreviewInfrastructureLayer />
      <AgentOverlayLayer />

      <OrbitControls
        ref={controlsRef}
        makeDefault
        enableDamping
        dampingFactor={0.1}
        enablePan
        panSpeed={0.5}
        screenSpacePanning={false}
        rotateSpeed={0.55}
        zoomSpeed={0.7}
        minDistance={SCENE_MIN_DISTANCE}
        maxDistance={SCENE_MAX_DISTANCE}
      />
      <EarthCameraController controlsRef={controlsRef} />
      <Preload all />
    </Canvas>
  );
}
