"use client";

import { Suspense, useMemo } from "react";
import { Canvas } from "@react-three/fiber";
import { Line, OrbitControls, Preload } from "@react-three/drei";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { useRef } from "react";
import * as THREE from "three";
import { eciToScene, geodeticToEci } from "@/lib/simulation/space/coordinateTransforms";
import type { DigitalTwinSnapshot } from "@/types/realWorld";
import type { Vec3 } from "@/types/space";
import { Earth } from "@/components/space/Earth";
import { SpaceEnvironment } from "@/components/space/SpaceEnvironment";

function toTuple(vector: Vec3): [number, number, number] {
  const scene = eciToScene(vector);
  return [scene.x, scene.y, scene.z];
}

export default function DigitalTwinScene({ snapshot }: { snapshot: DigitalTwinSnapshot }) {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const state = snapshot.state;
  const unixSeconds = snapshot.unixSeconds;

  const satellitePositions = useMemo(() => {
    const map = new Map<string, [number, number, number]>();
    for (const satellite of state.satellites) {
      map.set(satellite.id, toTuple(satellite.positionEciMeters));
    }
    return map;
  }, [state.satellites]);

  const stationPositions = useMemo(() => {
    const map = new Map<string, [number, number, number]>();
    for (const station of state.groundStations) {
      const eci = geodeticToEci(
        {
          latitudeRad: station.latitudeRad,
          longitudeRad: station.longitudeRad,
          altitudeMeters: station.altitudeMeters,
        },
        unixSeconds,
      );
      map.set(station.id, toTuple(eci));
    }
    return map;
  }, [state.groundStations, unixSeconds]);

  const activeLinks = useMemo(
    () =>
      state.links
        .filter((link) => link.status === "active")
        .map((link) => {
          const from =
            link.source.kind === "satellite"
              ? satellitePositions.get(link.source.id)
              : stationPositions.get(link.source.id);
          const to =
            link.destination.kind === "satellite"
              ? satellitePositions.get(link.destination.id)
              : stationPositions.get(link.destination.id);
          return from !== undefined && to !== undefined ? { id: link.id, from, to } : null;
        })
        .filter((entry): entry is { id: string; from: [number, number, number]; to: [number, number, number] } => entry !== null),
    [state.links, satellitePositions, stationPositions],
  );

  return (
    <Canvas
      dpr={[1, 2]}
      camera={{ position: [-6.4, 3.6, -8.2], fov: 42, near: 0.05, far: 200 }}
      gl={{ antialias: true, powerPreference: "high-performance" }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.02;
      }}
    >
      <SpaceEnvironment clockOverride={{ epochUnixSeconds: 0, timeSeconds: unixSeconds }} />
      <Suspense fallback={null}>
        <Earth clockOverride={{ epochUnixSeconds: 0, timeSeconds: unixSeconds }} />
      </Suspense>
      {activeLinks.map((link) => (
        <Line
          key={link.id}
          points={[link.from, link.to]}
          color="#38bdf8"
          lineWidth={0.8}
          transparent
          opacity={0.42}
          depthWrite={false}
          toneMapped={false}
        />
      ))}
      {state.satellites.map((satellite) => {
        const position = satellitePositions.get(satellite.id);
        if (position === undefined) return null;
        const color =
          satellite.status === "operational" ? "#4ade80" : satellite.status === "degraded" ? "#fbbf24" : "#f87171";
        return (
          <group key={satellite.id} position={position}>
            <mesh>
              <sphereGeometry args={[0.028, 12, 12]} />
              <meshBasicMaterial color={color} toneMapped={false} />
            </mesh>
          </group>
        );
      })}
      {state.groundStations.map((station) => {
        const position = stationPositions.get(station.id);
        if (position === undefined) return null;
        return (
          <group key={station.id} position={position}>
            <mesh>
              <sphereGeometry args={[0.022, 10, 10]} />
              <meshBasicMaterial color={station.status === "offline" ? "#f87171" : "#fbbf24"} toneMapped={false} />
            </mesh>
          </group>
        );
      })}
      <OrbitControls
        ref={controlsRef}
        makeDefault
        enableDamping
        dampingFactor={0.08}
        enablePan={false}
        rotateSpeed={0.55}
        zoomSpeed={0.7}
        minDistance={1.25}
        maxDistance={34}
      />
      <Preload all />
    </Canvas>
  );
}
