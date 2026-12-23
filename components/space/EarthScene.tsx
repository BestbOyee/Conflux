"use client";

import { Suspense, useRef } from "react";
import { OrbitControls, Preload } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import * as THREE from "three";
import { useIntelligenceReport } from "@/hooks/useIntelligenceReport";
import { useInterfaceStore } from "@/store/interfaceStore";
import { CommunicationLinkLayer } from "./CommunicationLinkLayer";
import { CongestedOrbitalLayer } from "./CongestedOrbitalLayer";
import { CoverageLayer } from "./CoverageLayer";
import { Earth } from "./Earth";
import { EnvironmentalEffectsLayer } from "./EnvironmentalEffectsLayer";
import { GroundStationLayer } from "./GroundStationLayer";
import { IntelligenceOverlayLayer } from "./IntelligenceOverlayLayer";
import { PreviewInfrastructureLayer } from "./PreviewInfrastructureLayer";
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
 */
const INTELLIGENCE_OVERLAY_OPTIONS = {
  includeRecommendations: false,
  coverageStepDeg: 30,
  dependencySampleStepDeg: 30,
} as const;

export default function EarthScene() {
  const selectEntity = useInterfaceStore((state) => state.selectEntity);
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

  return (
    <Canvas
      className="cursor-grab active:cursor-grabbing"
      dpr={[1, 2]}
      camera={{ position: SCENE_CAMERA_POSITION, fov: 38, near: 0.1, far: 200 }}
      gl={{ antialias: true, powerPreference: "high-performance" }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.02;
        gl.domElement.addEventListener("pointerdown", (event) => {
          pointerDownRef.current = { x: event.clientX, y: event.clientY };
        });
      }}
      onPointerMissed={(event) => {
        // Do not clear the selection when the pointer was dragged to rotate the camera.
        const down = pointerDownRef.current;
        if (down !== null && Math.hypot(event.clientX - down.x, event.clientY - down.y) > 5) {
          return;
        }
        selectEntity(null);
      }}
      role="img"
      aria-label="Interactive 3D view of Earth, satellites, ground stations, active and failed communication links in an inertial reference frame, including optional network connectivity, geographic coverage, analytical highlights, and proposed infrastructure previews. Drag to orbit, scroll or pinch to zoom, and select a satellite, ground station, or link."
    >
      <color attach="background" args={["#03060c"]} />
      <SpaceEnvironment />

      <Suspense fallback={null}>
        <Earth />
        <CoverageLayer />
      </Suspense>

      <EnvironmentalEffectsLayer />
      <CongestedOrbitalLayer />
      <GroundStationLayer intelligenceReport={intelligenceReport} />
      <CommunicationLinkLayer />
      <SatelliteLayer intelligenceReport={intelligenceReport} />
      <IntelligenceOverlayLayer report={intelligenceReport} />
      <PreviewInfrastructureLayer />

      <OrbitControls
        makeDefault
        enableDamping
        dampingFactor={0.08}
        enablePan={false}
        rotateSpeed={0.55}
        zoomSpeed={0.7}
        minDistance={1.3}
        maxDistance={12}
      />
      <Preload all />
    </Canvas>
  );
}
