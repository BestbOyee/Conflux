"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { Html, Line, OrbitControls, Preload } from "@react-three/drei";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import * as THREE from "three";
import { eciToScene } from "@/lib/simulation/space/coordinateTransforms";
import { Earth } from "@/components/space/Earth";
import { SpaceEnvironment } from "@/components/space/SpaceEnvironment";
import type {
  ConjunctionRecord,
  ManeuverEvaluation,
  OrbitalDensityAnalysis,
  OrbitalObject,
  OrbitalRegionId,
} from "@/types/sustainability";
import type { SustainabilityLayers } from "@/store/sustainabilityStore";
import {
  SUSTAINABILITY_CATEGORY_COLORS,
  SUSTAINABILITY_CATEGORY_SHAPES,
  categoryLabel,
} from "@/lib/sustainability/catalog/ObjectClassification";
import { propagateOrbitalObject, sampleObjectTrajectory } from "@/lib/sustainability/propagation/ObjectPropagation";
import { formatKm } from "@/components/real-world/ui";

const SUSTAINABILITY_CAMERA_POSITION: [number, number, number] = [-8.8, 5.0, -10.8];
const EARTH_RADIUS_SCENE = 1;
const EARTH_RADIUS_KM = 6_371;
/** 3D marker rendering cap. Counts and density never use this cap. */
export const MAX_SCENE_MARKERS = 70;
export const MAX_SCENE_TRAJECTORY_OBJECTS = 10;

function categoryLayerEnabled(object: OrbitalObject, layers: SustainabilityLayers): boolean {
  switch (object.objectCategory) {
    case "active-satellite":
      return layers.activeSatellites;
    case "inactive-satellite":
      return layers.inactiveSatellites;
    case "rocket-body":
      return layers.rocketBodies;
    case "cataloged-debris":
      return layers.catalogedDebris;
    case "other-object":
      return layers.otherObjects;
    case "hypothetical-satellite":
    case "hypothetical-fragment":
      return layers.hypotheticalObjects;
    default:
      return true;
  }
}

function toTuple(eci: { x: number; y: number; z: number }): [number, number, number] {
  const scene = eciToScene(eci);
  return [scene.x, scene.y, scene.z];
}

function SceneCameraRig({
  controlsRef,
  resetSignal,
}: {
  controlsRef: React.RefObject<OrbitControlsImpl | null>;
  resetSignal: number;
}) {
  const camera = useThree((state) => state.camera);
  useEffect(() => {
    if (controlsRef.current === null) return;
    camera.position.set(...SUSTAINABILITY_CAMERA_POSITION);
    controlsRef.current.target.set(0, 0, 0);
    controlsRef.current.update();
  }, [resetSignal, camera, controlsRef]);
  return null;
}

function MarkerGeometry({
  shape,
  radius,
}: {
  shape: "sphere" | "octahedron" | "box";
  radius: number;
}) {
  if (shape === "box") return <boxGeometry args={[radius * 1.7, radius * 1.7, radius * 1.7]} />;
  if (shape === "octahedron") return <octahedronGeometry args={[radius * 1.35, 0]} />;
  return <sphereGeometry args={[radius, 10, 10]} />;
}

function OrbitalMarkers({
  objects,
  unixSeconds,
  selectedObjectId,
  compareObjectId,
  screeningSelectedIds,
  onSelect,
}: {
  objects: OrbitalObject[];
  unixSeconds: number;
  selectedObjectId: string | null;
  compareObjectId: string | null;
  screeningSelectedIds: string[];
  onSelect(id: string | null): void;
}) {
  const screeningSet = useMemo(
    () => new Set(screeningSelectedIds.slice(0, 24)),
    [screeningSelectedIds],
  );
  const propagated = useMemo(
    () =>
      objects.map((object) => {
        const result = propagateOrbitalObject(object, unixSeconds);
        return { object, state: result.state };
      }),
    [objects, unixSeconds],
  );
  return (
    <>
      {propagated.map(({ object, state }) => {
        if (state === null) return null;
        const selected = object.id === selectedObjectId;
        const compare = object.id === compareObjectId;
        const inScreening = screeningSet.has(object.id);
        const hypothetical =
          object.objectCategory === "hypothetical-satellite" ||
          object.objectCategory === "hypothetical-fragment";
        const color = selected
          ? "#f8fafc"
          : SUSTAINABILITY_CATEGORY_COLORS[object.objectCategory] ?? "#94a3b8";
        const shape = SUSTAINABILITY_CATEGORY_SHAPES[object.objectCategory] ?? "sphere";
        const radius = selected ? 0.032 : compare ? 0.027 : inScreening ? 0.024 : 0.018;
        const position = toTuple(state.positionEciMeters);
        return (
          <group key={object.id} position={position}>
            <mesh
              onClick={(event) => {
                event.stopPropagation();
                onSelect(object.id);
              }}
              onPointerOver={() => {
                document.body.style.cursor = "pointer";
              }}
              onPointerOut={() => {
                document.body.style.cursor = "";
              }}
            >
              <MarkerGeometry shape={shape} radius={radius} />
              <meshBasicMaterial
                color={color}
                toneMapped={false}
                transparent={hypothetical}
                opacity={hypothetical ? 0.82 : 1}
              />
            </mesh>
            {hypothetical && !selected ? (
              <mesh>
                <MarkerGeometry shape={shape} radius={radius * 1.45} />
                <meshBasicMaterial color={color} wireframe transparent opacity={0.45} depthWrite={false} toneMapped={false} />
              </mesh>
            ) : null}
            {compare ? (
              <mesh>
                <sphereGeometry args={[radius * 1.9, 14, 14]} />
                <meshBasicMaterial color="#fbbf24" transparent opacity={0.22} depthWrite={false} toneMapped={false} />
              </mesh>
            ) : null}
            {inScreening && !selected ? (
              <mesh>
                <sphereGeometry args={[radius * 1.65, 12, 12]} />
                <meshBasicMaterial color="#22d3ee" transparent opacity={0.16} depthWrite={false} toneMapped={false} />
              </mesh>
            ) : null}
            {selected || compare ? (
              <Html center distanceFactor={9} style={{ pointerEvents: "none" }}>
                <div
                  className={
                    compare
                      ? "whitespace-nowrap rounded border border-amber-300/60 bg-[#03060c]/90 px-1.5 py-0.5 text-[9px] font-medium text-amber-100"
                      : "whitespace-nowrap rounded border border-sky-300/60 bg-[#03060c]/90 px-1.5 py-0.5 text-[9px] font-medium text-sky-100"
                  }
                >
                  {object.name}
                  <span className="ml-1 text-[7px] uppercase tracking-[0.06em] opacity-80">
                    {hypothetical ? "HYPOTHETICAL" : "REAL CATALOG"} · {categoryLabel(object.objectCategory)}
                  </span>
                </div>
              </Html>
            ) : null}
          </group>
        );
      })}
    </>
  );
}

function SelectedTrajectories({
  objects,
  unixSeconds,
  selectedObjectId,
  compareObjectId,
}: {
  objects: OrbitalObject[];
  unixSeconds: number;
  selectedObjectId: string | null;
  compareObjectId: string | null;
}) {
  // Trajectory paths are refreshed once per 5-minute simulation bucket to
  // avoid recalculating full periods on every playback tick.
  const timeBucket = Math.round(unixSeconds / 300) * 300;
  const lines = useMemo(() => {
    return objects.map((object) => {
      const samples = sampleObjectTrajectory(object, timeBucket, { points: 100 });
      const points = samples.map((sample) => toTuple(sample.positionEciMeters));
      const selected = object.id === selectedObjectId;
      const compare = object.id === compareObjectId;
      return {
        id: object.id,
        points,
        color: selected ? "#67e8f9" : compare ? "#fbbf24" : SUSTAINABILITY_CATEGORY_COLORS[object.objectCategory] ?? "#94a3b8",
        lineWidth: selected || compare ? 1.8 : 1,
        opacity: selected || compare ? 0.9 : 0.45,
      };
    });
  }, [objects, selectedObjectId, compareObjectId, timeBucket]);
  return (
    <>
      {lines.map((line) =>
        line.points.length >= 2 ? (
          <Line
            key={line.id}
            points={line.points}
            color={line.color}
            lineWidth={line.lineWidth}
            transparent
            opacity={line.opacity}
            depthWrite={false}
            toneMapped={false}
          />
        ) : null,
      )}
    </>
  );
}

function AltitudeBands({ filterRegion }: { filterRegion: OrbitalRegionId | "all" }) {
  const leoRadius = EARTH_RADIUS_SCENE * (1 + 2_000 / EARTH_RADIUS_KM);
  const geoInner = EARTH_RADIUS_SCENE * (1 + 35_586 / EARTH_RADIUS_KM);
  const geoOuter = EARTH_RADIUS_SCENE * (1 + 35_986 / EARTH_RADIUS_KM);
  const geoCenter = EARTH_RADIUS_SCENE * (1 + 35_786 / EARTH_RADIUS_KM);
  const leoActive = filterRegion === "leo";
  const geoActive = filterRegion === "geo" || filterRegion === "all";
  return (
    <group>
      <mesh>
        <sphereGeometry args={[leoRadius, 40, 20]} />
        <meshBasicMaterial
          color={leoActive ? "#38bdf8" : "#94a3b8"}
          wireframe
          transparent
          opacity={leoActive ? 0.28 : 0.07}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <mesh>
        <sphereGeometry args={[geoInner, 48, 24]} />
        <meshBasicMaterial
          color={filterRegion === "meo" ? "#fbbf24" : "#94a3b8"}
          wireframe
          transparent
          opacity={filterRegion === "meo" ? 0.14 : 0.035}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <mesh>
        <sphereGeometry args={[geoOuter, 48, 24]} />
        <meshBasicMaterial
          color={geoActive ? "#5eead4" : "#94a3b8"}
          wireframe
          transparent
          opacity={geoActive ? 0.14 : 0.04}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[geoCenter, 0.008, 8, 160]} />
        <meshBasicMaterial
          color={geoActive ? "#5eead4" : "#64748b"}
          transparent
          opacity={geoActive ? 0.75 : 0.35}
          toneMapped={false}
        />
      </mesh>
      <Html position={[leoRadius, 0.18, 0]} distanceFactor={16} style={{ pointerEvents: "none" }}>
        <div className="whitespace-nowrap rounded border border-line/80 bg-[#03060c]/80 px-1 py-0.5 text-[8px] text-sky-200">
          LEO · apogee ≤ 2,000 km
        </div>
      </Html>
      <Html position={[geoCenter, 0.35, 0]} distanceFactor={26} style={{ pointerEvents: "none" }}>
        <div className="whitespace-nowrap rounded border border-teal-400/30 bg-[#03060c]/80 px-1 py-0.5 text-[8px] text-teal-200">
          GEO belt · mean 35,586–35,986 km
        </div>
      </Html>
      {filterRegion === "high" ? (
        <Html position={[0, 4.2, 0]} distanceFactor={20} style={{ pointerEvents: "none" }}>
          <div className="whitespace-nowrap rounded border border-violet-400/30 bg-[#03060c]/80 px-1 py-0.5 text-[8px] text-violet-200">
            High / highly elliptical region extends above the GEO belt
          </div>
        </Html>
      ) : null}
    </group>
  );
}

function DensityIndicators({ density }: { density: OrbitalDensityAnalysis | null }) {
  if (density === null) return null;
  const shells = density.altitudeShells
    .filter((shell) => shell.count > 0 && shell.maxAltitudeKm <= 100_000)
    .sort(
      (left, right) =>
        right.objectsPerMillionKm3 - left.objectsPerMillionKm3 ||
        right.count - left.count ||
        left.label.localeCompare(right.label),
    )
    .slice(0, 3);
  if (shells.length === 0) return null;
  return (
    <group>
      {shells.map((shell, index) => {
        const midAltitudeKm = (shell.minAltitudeKm + shell.maxAltitudeKm) / 2;
        const radius = EARTH_RADIUS_SCENE * (1 + midAltitudeKm / EARTH_RADIUS_KM);
        const color = index === 0 ? "#fb7185" : index === 1 ? "#fbbf24" : "#38bdf8";
        return (
          <group key={shell.label}>
            <mesh>
              <sphereGeometry args={[radius, 36, 18]} />
              <meshBasicMaterial
                color={color}
                wireframe
                transparent
                opacity={index === 0 ? 0.2 : index === 1 ? 0.12 : 0.08}
                depthWrite={false}
                toneMapped={false}
              />
            </mesh>
            <Html
              position={[radius * 0.72, radius * 0.72, 0]}
              distanceFactor={20}
              style={{ pointerEvents: "none" }}
            >
              <div className="whitespace-nowrap rounded border border-rose-400/35 bg-[#03060c]/85 px-1 py-0.5 text-[8px] text-rose-100">
                {shell.label}: {shell.count} obj · {shell.objectsPerMillionKm3.toExponential(1)} /10⁶ km³
              </div>
            </Html>
          </group>
        );
      })}
    </group>
  );
}

function ConjunctionOverlay({
  conjunction,
  pairObjects,
  unixSeconds,
}: {
  conjunction: ConjunctionRecord;
  pairObjects: OrbitalObject[];
  unixSeconds: number;
}) {
  const caTime = conjunction.closestApproachUnixSeconds;
  const geometry = useMemo(() => {
    const firstPos = toTuple(conjunction.firstPositionEciMeters);
    const secondPos = toTuple(conjunction.secondPositionEciMeters);
    const first = pairObjects.find((object) => object.id === conjunction.first.objectId) ?? null;
    const second = pairObjects.find((object) => object.id === conjunction.second.objectId) ?? null;
    const firstNow = first === null ? null : propagateOrbitalObject(first, unixSeconds).state;
    const secondNow = second === null ? null : propagateOrbitalObject(second, unixSeconds).state;
    const mid: [number, number, number] = [
      (firstPos[0] + secondPos[0]) / 2,
      (firstPos[1] + secondPos[1]) / 2,
      (firstPos[2] + secondPos[2]) / 2,
    ];
    return {
      firstPos,
      secondPos,
      firstNow: firstNow === null ? null : toTuple(firstNow.positionEciMeters),
      secondNow: secondNow === null ? null : toTuple(secondNow.positionEciMeters),
      mid,
    };
  }, [conjunction, pairObjects, unixSeconds]);
  const atClosestApproach = Math.abs(unixSeconds - caTime) < 5;
  return (
    <group>
      <Line
        points={[geometry.firstPos, geometry.secondPos]}
        color="#fbbf24"
        lineWidth={1.8}
        transparent
        opacity={0.95}
        depthWrite={false}
        toneMapped={false}
      />
      <mesh position={geometry.firstPos}>
        <sphereGeometry args={[0.022, 12, 12]} />
        <meshBasicMaterial color="#fde68a" toneMapped={false} />
      </mesh>
      <mesh position={geometry.secondPos}>
        <sphereGeometry args={[0.022, 12, 12]} />
        <meshBasicMaterial color="#fde68a" toneMapped={false} />
      </mesh>
      {atClosestApproach && geometry.firstNow !== null && geometry.secondNow !== null ? (
        <Line
          points={[geometry.firstNow, geometry.secondNow]}
          color="#f8fafc"
          lineWidth={1.4}
          transparent
          opacity={0.85}
          depthWrite={false}
          toneMapped={false}
        />
      ) : null}
      <Html position={geometry.mid} distanceFactor={12} style={{ pointerEvents: "none" }}>
        <div className="whitespace-nowrap rounded border border-amber-300/55 bg-[#03060c]/90 px-1.5 py-0.5 text-[8px] font-medium text-amber-100">
          Geometric closest approach · {formatKm(conjunction.minimumSeparationMeters, 2)}
          {atClosestApproach ? " · at current time" : " · marker at CA time"}
        </div>
      </Html>
    </group>
  );
}

function ManeuverTrajectories({
  evaluation,
}: {
  evaluation: ManeuverEvaluation;
}) {
  const original = useMemo(
    () => evaluation.originalTrajectorySamples.map((sample) => toTuple(sample.positionEciMeters)),
    [evaluation.originalTrajectorySamples],
  );
  const modified = useMemo(
    () => evaluation.modifiedTrajectorySamples.map((sample) => toTuple(sample.positionEciMeters)),
    [evaluation.modifiedTrajectorySamples],
  );
  return (
    <group>
      {original.length >= 2 ? (
        <Line
          points={original}
          color="#38bdf8"
          lineWidth={1.5}
          transparent
          opacity={0.75}
          depthWrite={false}
          toneMapped={false}
        />
      ) : null}
      {modified.length >= 2 ? (
        <Line
          points={modified}
          color="#c084fc"
          lineWidth={2}
          transparent
          opacity={0.95}
          depthWrite={false}
          toneMapped={false}
        />
      ) : null}
    </group>
  );
}

function SceneContents({
  markerObjects,
  highlightObjects,
  trajectoryObjects,
  density,
  layers,
  unixSeconds,
  selectedObjectId,
  compareObjectId,
  screeningSelectedIds,
  selectedConjunction,
  maneuverEvaluation,
  onSelect,
  resetSignal,
  filterRegion,
}: {
  markerObjects: OrbitalObject[];
  highlightObjects: OrbitalObject[];
  trajectoryObjects: OrbitalObject[];
  density: OrbitalDensityAnalysis | null;
  layers: SustainabilityLayers;
  unixSeconds: number;
  selectedObjectId: string | null;
  compareObjectId: string | null;
  screeningSelectedIds: string[];
  selectedConjunction: ConjunctionRecord | null;
  maneuverEvaluation: ManeuverEvaluation | null;
  onSelect(id: string | null): void;
  resetSignal: number;
  filterRegion: OrbitalRegionId | "all";
}) {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  return (
    <>
      <SpaceEnvironment clockOverride={{ epochUnixSeconds: 0, timeSeconds: unixSeconds }} />
      <Suspense fallback={null}>
        <Earth clockOverride={{ epochUnixSeconds: 0, timeSeconds: unixSeconds }} />
      </Suspense>
      {layers.altitudeBands ? <AltitudeBands filterRegion={filterRegion} /> : null}
      {layers.densityIndicators ? <DensityIndicators density={density} /> : null}
      {layers.trajectories ? (
        <SelectedTrajectories
          objects={trajectoryObjects}
          unixSeconds={unixSeconds}
          selectedObjectId={selectedObjectId}
          compareObjectId={compareObjectId}
        />
      ) : null}
      {layers.trajectories && maneuverEvaluation !== null && maneuverEvaluation.status === "evaluated" ? (
        <ManeuverTrajectories evaluation={maneuverEvaluation} />
      ) : null}
      {layers.selectedConjunctions && selectedConjunction !== null ? (
        <ConjunctionOverlay
          conjunction={selectedConjunction}
          pairObjects={highlightObjects}
          unixSeconds={unixSeconds}
        />
      ) : null}
      <OrbitalMarkers
        objects={markerObjects}
        unixSeconds={unixSeconds}
        selectedObjectId={selectedObjectId}
        compareObjectId={compareObjectId}
        screeningSelectedIds={screeningSelectedIds}
        onSelect={onSelect}
      />
      <SceneCameraRig controlsRef={controlsRef} resetSignal={resetSignal} />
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

export interface SustainabilitySceneProps {
  /** Objects passing the current environment filter (all loaded visible set). */
  objects: OrbitalObject[];
  /** Objects that must stay visible even when filtered out: selection, compare and conjunction pair. */
  highlightObjects: OrbitalObject[];
  /** Visible objects selected for conjunction screening (used to draw selected trajectories). */
  screeningObjects: OrbitalObject[];
  layers: SustainabilityLayers;
  density: OrbitalDensityAnalysis | null;
  filterRegion: OrbitalRegionId | "all";
  unixSeconds: number;
  selectedObjectId: string | null;
  compareObjectId: string | null;
  screeningSelectedIds: string[];
  selectedConjunction: ConjunctionRecord | null;
  maneuverEvaluation: ManeuverEvaluation | null;
  onSelect(id: string | null): void;
  resetSignal: number;
}

export default function SustainabilityScene(props: SustainabilitySceneProps) {
  const [webglError, setWebglError] = useState(false);
  const markerObjects = useMemo(() => {
    const priorityIds = new Set<string>();
    if (props.selectedObjectId !== null) priorityIds.add(props.selectedObjectId);
    if (props.compareObjectId !== null) priorityIds.add(props.compareObjectId);
    if (props.selectedConjunction !== null) {
      priorityIds.add(props.selectedConjunction.first.objectId);
      priorityIds.add(props.selectedConjunction.second.objectId);
    }
    const enabled = props.objects.filter((object) => categoryLayerEnabled(object, props.layers));
    const selectedForScreen = new Set(props.screeningSelectedIds.slice(0, 24));
    const ordered = [
      ...enabled.filter((object) => priorityIds.has(object.id) || selectedForScreen.has(object.id)),
      ...enabled.filter((object) => !priorityIds.has(object.id) && !selectedForScreen.has(object.id)),
    ];
    const shown: OrbitalObject[] = [];
    const shownIds = new Set<string>();
    for (const object of ordered) {
      if (shownIds.has(object.id)) continue;
      if (shown.length >= MAX_SCENE_MARKERS) break;
      shown.push(object);
      shownIds.add(object.id);
    }
    for (const object of props.highlightObjects) {
      if (shownIds.has(object.id)) continue;
      if (priorityIds.has(object.id)) {
        shown.push(object);
        shownIds.add(object.id);
      }
    }
    return shown;
  }, [
    props.objects,
    props.highlightObjects,
    props.layers,
    props.selectedObjectId,
    props.compareObjectId,
    props.selectedConjunction,
    props.screeningSelectedIds,
  ]);

  const trajectoryObjects = useMemo(() => {
    const ids = new Set<string>();
    if (props.selectedObjectId !== null) ids.add(props.selectedObjectId);
    if (props.compareObjectId !== null) ids.add(props.compareObjectId);
    if (props.selectedConjunction !== null) {
      ids.add(props.selectedConjunction.first.objectId);
      ids.add(props.selectedConjunction.second.objectId);
    }
    for (const object of props.screeningObjects.slice(0, 6)) ids.add(object.id);
    const pool = new Map<string, OrbitalObject>();
    for (const object of props.objects) pool.set(object.id, object);
    for (const object of props.highlightObjects) pool.set(object.id, object);
    for (const object of props.screeningObjects) pool.set(object.id, object);
    return [...ids]
      .map((id) => pool.get(id))
      .filter((object): object is OrbitalObject => object !== undefined)
      .slice(0, MAX_SCENE_TRAJECTORY_OBJECTS);
  }, [
    props.selectedObjectId,
    props.compareObjectId,
    props.selectedConjunction,
    props.screeningObjects,
    props.objects,
    props.highlightObjects,
  ]);

  if (webglError) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#03060c] p-4 text-center text-[11px] text-ink-faint">
        The 3D view could not start in this browser. Catalog, density, conjunction screening, maneuver
        evaluation, debris generation and sustainability calculations still work in the panel.
      </div>
    );
  }

  return (
    <Canvas
      className="cursor-grab active:cursor-grabbing"
      dpr={[1, 2]}
      camera={{ position: SUSTAINABILITY_CAMERA_POSITION, fov: 42, near: 0.05, far: 320 }}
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
        markerObjects={markerObjects}
        highlightObjects={props.highlightObjects}
        trajectoryObjects={trajectoryObjects}
        density={props.density}
        layers={props.layers}
        unixSeconds={props.unixSeconds}
        selectedObjectId={props.selectedObjectId}
        compareObjectId={props.compareObjectId}
        screeningSelectedIds={props.screeningSelectedIds}
        selectedConjunction={props.selectedConjunction}
        maneuverEvaluation={props.maneuverEvaluation}
        onSelect={props.onSelect}
        resetSignal={props.resetSignal}
        filterRegion={props.filterRegion}
      />
    </Canvas>
  );
}
