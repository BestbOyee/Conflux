"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Html, Line, OrbitControls, Preload } from "@react-three/drei";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import * as THREE from "three";
import { eciToScene, geodeticToEci } from "@/lib/simulation/space/coordinateTransforms";
import { SatelliteTracker } from "@/lib/real-world/tracking/SatelliteTracker";
import { categoryColor } from "@/lib/real-world/catalog/CatalogSearch";
import type { ObserverLocation, RealSatelliteRecord } from "@/types/realWorld";
import { Earth } from "@/components/space/Earth";
import { SpaceEnvironment } from "@/components/space/SpaceEnvironment";

interface RealWorldSceneProps {
  records: RealSatelliteRecord[];
  allRecords: RealSatelliteRecord[];
  selectedId: string | null;
  compareIds: string[];
  highlightIds: string[];
  unixSeconds: number;
  observer: ObserverLocation;
  followSelected: boolean;
  onSelect(id: string | null): void;
  resetSignal: number;
}

const tracker = new SatelliteTracker();
const REAL_WORLD_CAMERA_POSITION: [number, number, number] = [-8.5, 4.6, -10.5];

function SceneCameraRig({
  controlsRef,
  followPosition,
  follow,
  resetSignal,
}: {
  controlsRef: React.RefObject<OrbitControlsImpl | null>;
  followPosition: [number, number, number] | null;
  follow: boolean;
  resetSignal: number;
}) {
  const camera = useThree((state) => state.camera);

  useEffect(() => {
    if (controlsRef.current === null) return;
    camera.position.set(...REAL_WORLD_CAMERA_POSITION);
    controlsRef.current.target.set(0, 0, 0);
    controlsRef.current.update();
  }, [resetSignal, camera, controlsRef]);

  useFrame(() => {
    const controls = controlsRef.current;
    if (controls === null || !follow || followPosition === null) return;
    const target = new THREE.Vector3(...followPosition);
    const delta = target.clone().sub(controls.target);
    controls.target.copy(target);
    camera.position.add(delta);
    controls.update();
  });

  return null;
}

function SatelliteMarkers({
  records,
  selectedId,
  compareIds,
  highlightIds,
  unixSeconds,
  onSelect,
}: {
  records: RealSatelliteRecord[];
  selectedId: string | null;
  compareIds: string[];
  highlightIds: string[];
  unixSeconds: number;
  onSelect(id: string | null): void;
}) {
  const tracked = useMemo(
    () => records.map((record) => ({ record, frame: tracker.track(record, unixSeconds) })),
    [records, unixSeconds],
  );
  const compareSet = useMemo(() => new Set(compareIds), [compareIds]);
  const highlightSet = useMemo(() => new Set(highlightIds), [highlightIds]);

  return (
    <>
      {tracked.map(({ record, frame }) => {
        if (frame.scenePosition === null) return null;
        const selected = record.id === selectedId;
        const inCompare = compareSet.has(record.id);
        const highlighted = highlightSet.has(record.id);
        const color = categoryColor(record.category);
        const radius = selected ? 0.032 : inCompare || highlighted ? 0.026 : 0.019;
        return (
          <group key={record.id} position={[frame.scenePosition.x, frame.scenePosition.y, frame.scenePosition.z]}>
            <mesh
              onClick={(event) => {
                event.stopPropagation();
                onSelect(record.id);
              }}
              onPointerOver={() => {
                document.body.style.cursor = "pointer";
              }}
              onPointerOut={() => {
                document.body.style.cursor = "";
              }}
            >
              <sphereGeometry args={[radius, 14, 14]} />
              <meshBasicMaterial color={selected ? "#f8fafc" : color} toneMapped={false} />
            </mesh>
            {inCompare || highlighted ? (
              <mesh>
                <sphereGeometry args={[radius * 1.75, 14, 14]} />
                <meshBasicMaterial
                  color={inCompare ? "#fbbf24" : "#22d3ee"}
                  transparent
                  opacity={0.24}
                  depthWrite={false}
                  toneMapped={false}
                />
              </mesh>
            ) : null}
            {selected ? (
              <Html center distanceFactor={9} style={{ pointerEvents: "none" }}>
                <div className="whitespace-nowrap rounded border border-sky-300/50 bg-[#03060c]/90 px-1.5 py-0.5 text-[9px] font-medium text-sky-100">
                  {record.name}
                </div>
              </Html>
            ) : null}
          </group>
        );
      })}
    </>
  );
}

function Trajectories({
  records,
  selectedRecord,
  unixSeconds,
}: {
  records: RealSatelliteRecord[];
  selectedRecord: RealSatelliteRecord | null;
  unixSeconds: number;
}) {
  const timeBucket = Math.round(unixSeconds / 300) * 300;
  const orbitPaths = useMemo(() => {
    const items: Array<{ id: string; points: Array<[number, number, number]>; color: string; selected: boolean }> = [];
    const seen = new Set<string>();
    const source = selectedRecord !== null ? [selectedRecord, ...records] : records;
    for (const record of source) {
      if (seen.has(record.id)) continue;
      seen.add(record.id);
      const trajectory = tracker.trajectory(record, timeBucket, { points: 96 });
      if (trajectory.points.length < 2) continue;
      items.push({
        id: record.id,
        points: trajectory.points.map((point) => [point.scenePosition.x, point.scenePosition.y, point.scenePosition.z] as [number, number, number]),
        color: record.id === selectedRecord?.id ? "#67e8f9" : categoryColor(record.category),
        selected: record.id === selectedRecord?.id,
      });
    }
    return items;
  }, [records, selectedRecord, timeBucket]);

  return (
    <>
      {orbitPaths.map((item) => (
        <Line
          key={item.id}
          points={item.points}
          color={item.color}
          lineWidth={item.selected ? 1.8 : 0.7}
          transparent
          opacity={item.selected ? 0.9 : 0.16}
          depthWrite={false}
          toneMapped={false}
        />
      ))}
    </>
  );
}

function ObserverMarker({ observer, unixSeconds }: { observer: ObserverLocation; unixSeconds: number }) {
  const position = useMemo(() => {
    const eci = geodeticToEci(
      {
        latitudeRad: (observer.latitudeDeg * Math.PI) / 180,
        longitudeRad: (observer.longitudeDeg * Math.PI) / 180,
        altitudeMeters: observer.altitudeMeters,
      },
      unixSeconds,
    );
    const scene = eciToScene(eci);
    return [scene.x, scene.y, scene.z] as [number, number, number];
  }, [observer, unixSeconds]);
  return (
    <group position={position}>
      <mesh>
        <sphereGeometry args={[0.014, 10, 10]} />
        <meshBasicMaterial color="#38bdf8" toneMapped={false} />
      </mesh>
      <Html center distanceFactor={11} style={{ pointerEvents: "none" }}>
        <div className="whitespace-nowrap rounded border border-sky-400/40 bg-[#03060c]/85 px-1.5 py-0.5 text-[8px] text-sky-200">
          Observer · ASSUMED · {observer.name.replace(" (illustrative)", "")}
        </div>
      </Html>
    </group>
  );
}

function SceneContents({
  records,
  selectedRecord,
  selectedId,
  compareIds,
  highlightIds,
  unixSeconds,
  observer,
  followSelected,
  onSelect,
  resetSignal,
}: {
  records: RealSatelliteRecord[];
  selectedRecord: RealSatelliteRecord | null;
  selectedId: string | null;
  compareIds: string[];
  highlightIds: string[];
  unixSeconds: number;
  observer: ObserverLocation;
  followSelected: boolean;
  onSelect(id: string | null): void;
  resetSignal: number;
}) {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const followFrame = useMemo(() => {
    if (!followSelected || selectedRecord === null) return null;
    const frame = tracker.track(selectedRecord, unixSeconds);
    return frame.scenePosition === null
      ? null
      : ([frame.scenePosition.x, frame.scenePosition.y, frame.scenePosition.z] as [number, number, number]);
  }, [followSelected, selectedRecord, unixSeconds]);

  return (
    <>
      <SpaceEnvironment clockOverride={{ epochUnixSeconds: 0, timeSeconds: unixSeconds }} />
      <Suspense fallback={null}>
        <Earth clockOverride={{ epochUnixSeconds: 0, timeSeconds: unixSeconds }} />
      </Suspense>
      <ObserverMarker observer={observer} unixSeconds={unixSeconds} />
      <Trajectories records={records} selectedRecord={selectedRecord} unixSeconds={unixSeconds} />
      <SatelliteMarkers
        records={records}
        selectedId={selectedId}
        compareIds={compareIds}
        highlightIds={highlightIds}
        unixSeconds={unixSeconds}
        onSelect={onSelect}
      />
      <SceneCameraRig
        controlsRef={controlsRef}
        followPosition={followFrame}
        follow={followSelected}
        resetSignal={resetSignal}
      />
      <OrbitControls
        ref={controlsRef}
        makeDefault
        enableDamping
        dampingFactor={0.08}
        enablePan={false}
        rotateSpeed={0.55}
        zoomSpeed={0.7}
        minDistance={1.25}
        maxDistance={42}
      />
      <Preload all />
    </>
  );
}

export default function RealWorldScene(props: RealWorldSceneProps) {
  const selectedRecord = useMemo(
    () => props.allRecords.find((record) => record.id === props.selectedId) ?? null,
    [props.allRecords, props.selectedId],
  );
  const [webglError, setWebglError] = useState(false);

  if (webglError) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#03060c] p-4 text-center text-[11px] text-ink-faint">
        The 3D view could not start in this browser. Catalog, tracking, pass prediction and Digital Twin
        calculations still work in the panel.
      </div>
    );
  }

  return (
    <Canvas
      className="cursor-grab active:cursor-grabbing"
      dpr={[1, 2]}
      camera={{ position: REAL_WORLD_CAMERA_POSITION, fov: 42, near: 0.05, far: 260 }}
      gl={{ antialias: true, powerPreference: "high-performance" }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.02;
        gl.domElement.addEventListener("webglcontextlost", (event) => {
          event.preventDefault();
          setWebglError(true);
        });
      }}
      onPointerMissed={() => undefined}
    >
      <SceneContents
        records={props.records}
        selectedRecord={selectedRecord}
        selectedId={props.selectedId}
        compareIds={props.compareIds}
        highlightIds={props.highlightIds}
        unixSeconds={props.unixSeconds}
        observer={props.observer}
        followSelected={props.followSelected}
        onSelect={props.onSelect}
        resetSignal={props.resetSignal}
      />
    </Canvas>
  );
}
