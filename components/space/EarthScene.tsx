"use client";

import { Suspense, useEffect, useRef } from "react";
import { OrbitControls, Preload } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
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
 */
const INTELLIGENCE_OVERLAY_OPTIONS = {
  includeRecommendations: false,
  coverageStepDeg: 30,
  dependencySampleStepDeg: 30,
} as const;

/** Camera bounds keep the globe in view and prevent zooming inside the Earth mesh. */
const SCENE_MIN_DISTANCE = 1.75;
const SCENE_MAX_DISTANCE = 8;
const CAMERA_RESET_DURATION_MS = 480;
const HOME_CAMERA_POSITION = new THREE.Vector3(...SCENE_CAMERA_POSITION);
const HOME_CAMERA_TARGET = new THREE.Vector3(0, 0, 0);

/**
 * Smoothly re-centers the camera on request. Interpolates spherical direction
 * and radius around the Earth so the camera never cuts through the globe.
 */
function CameraResetRig({
  resetNonce,
  controlsRef,
}: {
  resetNonce: number;
  controlsRef: React.RefObject<OrbitControlsImpl | null>;
}) {
  const camera = useThree((state) => state.camera);
  const lastNonceRef = useRef(resetNonce);
  const animationRef = useRef<{
    startedAtMs: number;
    fromSpherical: THREE.Spherical;
    fromTarget: THREE.Vector3;
  } | null>(null);

  useEffect(() => {
    if (resetNonce === lastNonceRef.current) {
      return;
    }
    lastNonceRef.current = resetNonce;
    const controls = controlsRef.current;
    animationRef.current = {
      startedAtMs: performance.now(),
      fromSpherical: new THREE.Spherical().setFromVector3(camera.position.clone()),
      fromTarget: controls === null ? HOME_CAMERA_TARGET.clone() : controls.target.clone(),
    };
  }, [camera, controlsRef, resetNonce]);

  useFrame(() => {
    const animation = animationRef.current;
    const controls = controlsRef.current;
    if (animation === null || controls === null) {
      return;
    }
    const progress = Math.min(
      1,
      Math.max(0, (performance.now() - animation.startedAtMs) / CAMERA_RESET_DURATION_MS),
    );
    const eased = progress < 0.5 ? 2 * progress * progress : 1 - (-2 * progress + 2) ** 2 / 2;
    const toSpherical = new THREE.Spherical().setFromVector3(HOME_CAMERA_POSITION);
    let thetaDelta = toSpherical.theta - animation.fromSpherical.theta;
    while (thetaDelta > Math.PI) thetaDelta -= Math.PI * 2;
    while (thetaDelta < -Math.PI) thetaDelta += Math.PI * 2;
    const spherical = new THREE.Spherical(
      THREE.MathUtils.lerp(animation.fromSpherical.radius, toSpherical.radius, eased),
      THREE.MathUtils.lerp(animation.fromSpherical.phi, toSpherical.phi, eased),
      animation.fromSpherical.theta + thetaDelta * eased,
    );
    camera.position.setFromSpherical(spherical);
    controls.target.lerpVectors(animation.fromTarget, HOME_CAMERA_TARGET, eased);
    controls.update();
    if (progress >= 1) {
      animationRef.current = null;
    }
  });

  return null;
}

export default function EarthScene() {
  const selectEntity = useInterfaceStore((state) => state.selectEntity);
  const viewResetNonce = useInterfaceStore((state) => state.viewResetNonce);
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
      aria-label="Interactive 3D view of Earth, satellites, ground stations, active and failed communication links in an inertial reference frame, including optional network connectivity, geographic coverage, analytical highlights, and proposed infrastructure previews. Drag to orbit, scroll or pinch to zoom, and select a satellite, ground station, link, or orbit path."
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
      <AgentOverlayLayer />

      <OrbitControls
        ref={controlsRef}
        makeDefault
        enableDamping
        dampingFactor={0.1}
        enablePan={false}
        rotateSpeed={0.55}
        zoomSpeed={0.7}
        minDistance={SCENE_MIN_DISTANCE}
        maxDistance={SCENE_MAX_DISTANCE}
      />
      <CameraResetRig resetNonce={viewResetNonce} controlsRef={controlsRef} />
      <Preload all />
    </Canvas>
  );
}
