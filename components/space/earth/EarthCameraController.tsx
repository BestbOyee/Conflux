"use client";

import { useCallback, useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { geodeticDegreesToSceneAtTime } from "@/lib/geography/coordinateTransforms";
import { eciToScene } from "@/lib/simulation/space/coordinateTransforms";
import { groundStationEciMeters } from "@/lib/simulation/space/groundStations";
import { propagateOrbit } from "@/lib/simulation/space/orbitalMechanics";
import { useEarthStore, type CameraFocusTarget } from "@/store/earthStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";
import { SCENE_CAMERA_POSITION } from "../sceneConstants";

const CAMERA_ANIMATION_DURATION_MS = 560;
const HOME_CAMERA_POSITION = new THREE.Vector3(...SCENE_CAMERA_POSITION);
const FOCUS_DISTANCE = 1.6;
const SATELLITE_FOCUS_MIN_DISTANCE = 1.75;
const SATELLITE_FOCUS_EXTRA_DISTANCE = 0.7;
const ZERO_TARGET = new THREE.Vector3(0, 0, 0);
const MAX_PAN_TARGET_RADIUS = 0.35;

interface CameraAnimation {
  startedAtMs: number;
  fromSpherical: THREE.Spherical;
  fromTarget: THREE.Vector3;
  target: CameraFocusTarget;
}

interface EarthCameraControllerProps {
  controlsRef: React.RefObject<OrbitControlsImpl | null>;
}

function smoothstep(progress: number): number {
  return progress < 0.5 ? 2 * progress * progress : 1 - (-2 * progress + 2) ** 2 / 2;
}

function resolveTargetScenePosition(
  target: CameraFocusTarget,
  unixSeconds: number,
): THREE.Vector3 | null {
  if (target.kind === "reset") {
    return HOME_CAMERA_POSITION.clone();
  }
  if (target.kind === "geographic") {
    const scene = geodeticDegreesToSceneAtTime(
      target.latitudeDeg,
      target.longitudeDeg,
      unixSeconds,
    );
    const position = new THREE.Vector3(scene.x, scene.y, scene.z);
    if (position.lengthSq() === 0) return null;
    return position.normalize().multiplyScalar(FOCUS_DISTANCE);
  }
  if (target.kind === "ground-station") {
    const station = useSimulationStore
      .getState()
      .simulationState.groundStations.find((entry) => entry.id === target.id);
    if (station === undefined) return null;
    const eci = groundStationEciMeters(station, unixSeconds);
    const scene = eciToScene(eci);
    const position = new THREE.Vector3(scene.x, scene.y, scene.z);
    if (position.lengthSq() === 0) return null;
    return position.normalize().multiplyScalar(FOCUS_DISTANCE);
  }
  const satellite = useSimulationStore
    .getState()
    .simulationState.satellites.find((entry) => entry.id === target.id);
  if (satellite === undefined) return null;
  const propagated = propagateOrbit(satellite.orbit, unixSeconds);
  const scene = eciToScene(propagated.positionEciMeters);
  const position = new THREE.Vector3(scene.x, scene.y, scene.z);
  const radius = position.length();
  if (radius === 0) return null;
  const distance = Math.min(
    5,
    Math.max(SATELLITE_FOCUS_MIN_DISTANCE, radius + SATELLITE_FOCUS_EXTRA_DISTANCE),
  );
  return position.normalize().multiplyScalar(distance);
}

/**
 * Smooth camera focus and reset controller for the main Earth scene.
 *
 * - Existing `requestViewReset()` requests animate back to the home framing.
 * - Geographic search, location inspector, and infrastructure focus requests
 *   from the Earth store animate the camera onto the target while keeping the
 *   orbit target centered on Earth.
 * - User pointer/wheel input cancels an in-flight animation.
 * - Right-drag panning is allowed but the orbit target is clamped near Earth so
 *   the globe cannot be lost off-screen.
 */
export function EarthCameraController({ controlsRef }: EarthCameraControllerProps) {
  const camera = useThree((state) => state.camera);
  const viewResetNonce = useInterfaceStore((state) => state.viewResetNonce);
  const focusRequest = useEarthStore((state) => state.cameraFocusRequest);
  const animationRef = useRef<CameraAnimation | null>(null);
  const lastResetNonceRef = useRef(viewResetNonce);
  const lastFocusNonceRef = useRef(focusRequest?.nonce ?? 0);

  const startAnimation = useCallback(
    (target: CameraFocusTarget): void => {
      const controls = controlsRef.current;
      animationRef.current = {
        startedAtMs: performance.now(),
        fromSpherical: new THREE.Spherical().setFromVector3(camera.position.clone()),
        fromTarget: controls === null ? ZERO_TARGET.clone() : controls.target.clone(),
        target,
      };
    },
    [camera, controlsRef],
  );

  useEffect(() => {
    if (viewResetNonce === lastResetNonceRef.current) return;
    lastResetNonceRef.current = viewResetNonce;
    startAnimation({ kind: "reset" });
  }, [viewResetNonce, startAnimation]);

  useEffect(() => {
    if (focusRequest === null) return;
    if (focusRequest.nonce === lastFocusNonceRef.current) return;
    lastFocusNonceRef.current = focusRequest.nonce;
    startAnimation(focusRequest.target);
  }, [focusRequest, startAnimation]);

  useEffect(() => {
    const controls = controlsRef.current;
    if (controls === null) return;
    const cancel = (): void => {
      animationRef.current = null;
    };
    controls.addEventListener("start", cancel);
    return () => {
      controls.removeEventListener("start", cancel);
    };
  }, [controlsRef]);

  useFrame(() => {
    const controls = controlsRef.current;
    if (controls === null) return;

    // Clamp panning target near Earth so the globe stays in view.
    if (controls.target.length() > MAX_PAN_TARGET_RADIUS) {
      controls.target.setLength(MAX_PAN_TARGET_RADIUS);
    }

    const animation = animationRef.current;
    if (animation === null) return;

    const progress = Math.min(
      1,
      Math.max(0, (performance.now() - animation.startedAtMs) / CAMERA_ANIMATION_DURATION_MS),
    );
    const eased = smoothstep(progress);
    const clock = useSimulationStore.getState().clock;
    const unixSeconds = clock.epochUnixSeconds + clock.timeSeconds;
    const destination = resolveTargetScenePosition(animation.target, unixSeconds);

    if (destination === null) {
      animationRef.current = null;
      return;
    }

    const toSpherical = new THREE.Spherical().setFromVector3(destination);
    let thetaDelta = toSpherical.theta - animation.fromSpherical.theta;
    while (thetaDelta > Math.PI) thetaDelta -= Math.PI * 2;
    while (thetaDelta < -Math.PI) thetaDelta += Math.PI * 2;
    const spherical = new THREE.Spherical(
      THREE.MathUtils.lerp(animation.fromSpherical.radius, toSpherical.radius, eased),
      THREE.MathUtils.lerp(animation.fromSpherical.phi, toSpherical.phi, eased),
      animation.fromSpherical.theta + thetaDelta * eased,
    );
    camera.position.setFromSpherical(spherical);
    controls.target.lerpVectors(animation.fromTarget, ZERO_TARGET, eased);
    controls.update();

    if (progress >= 1) {
      animationRef.current = null;
    }
  });

  return null;
}
