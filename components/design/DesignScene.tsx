"use client";

import { Suspense, useEffect, useMemo, useRef } from "react";
import { Html, OrbitControls, Preload } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import * as THREE from "three";
import { classifyDesignComponents, designToConfiguration } from "@/lib/simulation/design/designConfig";
import { evaluateGeographicCoveragePoints } from "@/lib/simulation/analysis/resilience";
import { computeNetwork } from "@/lib/simulation/network/networkModel";
import {
  eciToGeodetic,
  eciToScene,
  geodeticToEci,
  gmstRadFromUnixSeconds,
} from "@/lib/simulation/space/coordinateTransforms";
import { groundStationEciMeters } from "@/lib/simulation/space/groundStations";
import {
  getCircularOrbitPlaneKey,
  propagateOrbit,
  sampleCircularOrbitEci,
} from "@/lib/simulation/space/orbitalMechanics";
import type { EngineeringDesign } from "@/types/design";
import type { CommunicationLink } from "@/types/network";
import type { GroundStation, Satellite, SatelliteCategory, Vec3 } from "@/types/space";
import { useInterfaceStore } from "@/store/interfaceStore";
import { Earth } from "../space/Earth";
import { OrbitalPath } from "../space/OrbitalPath";
import { SCENE_CAMERA_POSITION } from "../space/sceneConstants";
import { SpaceEnvironment } from "../space/SpaceEnvironment";
import { ORBIT_PLANE_COLORS, SATELLITE_CATEGORY_COLORS } from "../space/satelliteVisuals";

export interface DesignSceneSelection {
  kind: "satellite" | "ground-station";
  id: string;
}

interface DesignSceneProps {
  design: EngineeringDesign;
  baselineDesign: EngineeringDesign | null;
  proposedDesign: EngineeringDesign | null;
  previewTimeSeconds: number;
  selected: DesignSceneSelection | null;
  onSelect(selection: DesignSceneSelection | null): void;
  placementMode: boolean;
  onPlaceGroundStation(latitudeDeg: number, longitudeDeg: number): void;
}

interface MarkerData {
  id: string;
  name: string;
  kind: "satellite" | "ground-station";
  position: [number, number, number];
  eciPosition: Vec3;
  color: string;
  change: "existing" | "added" | "modified" | "proposed";
  status: string;
  selected: boolean;
}

interface DesignPreviewData {
  error: string | null;
  satellites: MarkerData[];
  stations: MarkerData[];
  links: Array<{ id: string; from: [number, number, number]; to: [number, number, number]; status: string }>;
  planes: Array<{ key: string; orbit: EngineeringDesign["satellites"][number]["orbit"]; color: string; highlighted: boolean; proposed: boolean }>;
  coverage: { covered: Array<[number, number, number]>; degraded: Array<[number, number, number]> };
}

const CHANGE_COLORS: Record<"existing" | "added" | "modified" | "proposed", string | null> = {
  existing: null,
  added: "#22c55e",
  modified: "#f59e0b",
  proposed: "#c084fc",
};

function toSceneTuple(positionEci: Vec3): [number, number, number] {
  const scene = eciToScene(positionEci);
  return [scene.x, scene.y, scene.z];
}

function positionOfRef(
  ref: CommunicationLink["source"],
  satellitePositions: ReadonlyMap<string, Vec3>,
  stationPositions: ReadonlyMap<string, Vec3>,
): Vec3 | null {
  if (ref.kind === "satellite") return satellitePositions.get(ref.id) ?? null;
  return stationPositions.get(ref.id) ?? null;
}

function computePreview(
  design: EngineeringDesign,
  baselineDesign: EngineeringDesign | null,
  proposedDesign: EngineeringDesign | null,
  previewTimeSeconds: number,
  selected: DesignSceneSelection | null,
): DesignPreviewData {
  const empty: DesignPreviewData = {
    error: null,
    satellites: [],
    stations: [],
    links: [],
    planes: [],
    coverage: { covered: [], degraded: [] },
  };
  try {
    const config = designToConfiguration(design);
    const unixSeconds = design.epochUnixSeconds + Math.max(0, previewTimeSeconds);
    const classification = baselineDesign
      ? classifyDesignComponents(design, baselineDesign)
      : {
          satellites: design.satellites.map((definition) => ({
            definition,
            change: "existing" as const,
          })),
          groundStations: design.groundStations.map((station) => ({
            station,
            change: "existing" as const,
          })),
        };
    const changeBySatelliteId = new Map(
      classification.satellites.map((entry) => [entry.definition.id, entry.change]),
    );
    const changeByStationId = new Map(
      classification.groundStations.map((entry) => [entry.station.id, entry.change]),
    );
    const runtimeSatellites: Satellite[] = design.satellites.map((definition) => {
      const orbitState = propagateOrbit(definition.orbit, unixSeconds);
      return {
        ...definition,
        status: "operational",
        currentPowerWh: definition.powerCapacityWh,
        positionEciMeters: orbitState.positionEciMeters,
        velocityEciMetersPerSecond: orbitState.velocityEciMetersPerSecond,
      };
    });
    const runtimeStations: GroundStation[] = design.groundStations.map((station) => ({
      ...station,
      visibleSatelliteIds: [],
      activeLinkIds: [],
    }));
    const network = computeNetwork({
      satellites: runtimeSatellites,
      groundStations: runtimeStations,
      unixSeconds,
      interSatelliteLinksEnabled: config.interSatelliteLinksEnabled,
      failedLinkIds: config.failedLinkIds,
      demandByNodeKey: config.demandByNodeKey,
    });
    const satellitePositions = new Map<string, Vec3>(
      runtimeSatellites.map((satellite) => [satellite.id, satellite.positionEciMeters]),
    );
    const stationPositions = new Map<string, Vec3>(
      runtimeStations.map((station) => [station.id, groundStationEciMeters(station, unixSeconds)]),
    );

    const satellites: MarkerData[] = runtimeSatellites.map((satellite) => {
      const change = changeBySatelliteId.get(satellite.id) ?? "existing";
      const categoryColor =
        SATELLITE_CATEGORY_COLORS[satellite.category as SatelliteCategory] ?? "#38bdf8";
      return {
        id: satellite.id,
        name: satellite.name,
        kind: "satellite",
        position: toSceneTuple(satellite.positionEciMeters),
        eciPosition: satellite.positionEciMeters,
        color: CHANGE_COLORS[change] ?? categoryColor,
        change,
        status: satellite.status,
        selected: selected?.kind === "satellite" && selected.id === satellite.id,
      };
    });
    const stations: MarkerData[] = runtimeStations.map((station) => {
      const change = changeByStationId.get(station.id) ?? "existing";
      const positionEci = stationPositions.get(station.id)!;
      return {
        id: station.id,
        name: station.name,
        kind: "ground-station",
        position: toSceneTuple(positionEci),
        eciPosition: positionEci,
        color:
          CHANGE_COLORS[change] ??
          (station.status === "offline"
            ? "#64748b"
            : station.status === "degraded"
              ? "#f59e0b"
              : "#38bdf8"),
        change,
        status: station.status,
        selected: selected?.kind === "ground-station" && selected.id === station.id,
      };
    });

    const links: DesignPreviewData["links"] = [];
    for (const link of network.links) {
      if (link.status !== "active" && link.status !== "failed") continue;
      const sourcePosition = positionOfRef(link.source, satellitePositions, stationPositions);
      const destinationPosition = positionOfRef(
        link.destination,
        satellitePositions,
        stationPositions,
      );
      if (sourcePosition === null || destinationPosition === null) continue;
      links.push({
        id: link.id,
        from: toSceneTuple(sourcePosition),
        to: toSceneTuple(destinationPosition),
        status: link.status,
      });
    }

    const planes = new Map<
      string,
      { key: string; orbit: EngineeringDesign["satellites"][number]["orbit"]; color: string; highlighted: boolean; proposed: boolean }
    >();
    const selectedSatellite =
      selected?.kind === "satellite"
        ? design.satellites.find((satellite) => satellite.id === selected.id) ?? null
        : null;
    const selectedPlaneKey = selectedSatellite
      ? getCircularOrbitPlaneKey(selectedSatellite.orbit)
      : null;
    design.satellites.forEach((satellite, index) => {
      const key = getCircularOrbitPlaneKey(satellite.orbit);
      if (!planes.has(key)) {
        planes.set(key, {
          key,
          orbit: satellite.orbit,
          color: ORBIT_PLANE_COLORS[index % ORBIT_PLANE_COLORS.length] ?? "#60a5fa",
          highlighted: key === selectedPlaneKey,
          proposed: false,
        });
      }
    });
    if (proposedDesign) {
      const currentSatelliteIds = new Set(design.satellites.map((satellite) => satellite.id));
      for (const satellite of proposedDesign.satellites) {
        if (currentSatelliteIds.has(satellite.id)) continue;
        try {
          const key = `proposed-${getCircularOrbitPlaneKey(satellite.orbit)}`;
          if (!planes.has(key)) {
            planes.set(key, {
              key,
              orbit: satellite.orbit,
              color: "#c084fc",
              highlighted: false,
              proposed: true,
            });
          }
        } catch {
          // Ignore invalid proposed orbit for preview; evaluation validates properly.
        }
      }
    }

    const coverage: DesignPreviewData["coverage"] = { covered: [], degraded: [] };
    try {
      const points = evaluateGeographicCoveragePoints({
        satellites: runtimeSatellites,
        groundStations: runtimeStations,
        links: network.links,
        unixSeconds,
        options: { samplingStepDeg: 30, minimumElevationDeg: 10 },
      });
      for (const point of points) {
        if (!point.operational && !point.geometric) continue;
        const positionEci = geodeticToEci(
          {
            latitudeRad: point.latitudeRad,
            longitudeRad: point.longitudeRad,
            altitudeMeters: 0,
          },
          unixSeconds,
        );
        const tuple = toSceneTuple(positionEci);
        if (point.operational) coverage.covered.push(tuple);
        else coverage.degraded.push(tuple);
      }
    } catch {
      // Coverage overlay is presentation only; network and markers still render.
    }

    // Proposed optimizer components not yet in the current draft.
    if (proposedDesign) {
      const currentSatelliteIds = new Set(design.satellites.map((satellite) => satellite.id));
      const currentStations = new Map(
        design.groundStations.map((station) => [station.id, JSON.stringify(station)]),
      );
      for (const satellite of proposedDesign.satellites) {
        if (currentSatelliteIds.has(satellite.id)) continue;
        try {
          const state = propagateOrbit(satellite.orbit, unixSeconds);
          satellites.push({
            id: `proposed-${satellite.id}`,
            name: satellite.name,
            kind: "satellite",
            position: toSceneTuple(state.positionEciMeters),
            eciPosition: state.positionEciMeters,
            color: "#c084fc",
            change: "proposed",
            status: "proposed",
            selected: false,
          });
        } catch {
          // Ignore invalid proposed orbit.
        }
      }
      for (const station of proposedDesign.groundStations) {
        if (currentStations.get(station.id) === JSON.stringify(station)) continue;
        const positionEci = groundStationEciMeters(station, unixSeconds);
        stations.push({
          id: `proposed-${station.id}`,
          name: station.name,
          kind: "ground-station",
          position: toSceneTuple(positionEci),
          eciPosition: positionEci,
          color: "#c084fc",
          change: "proposed",
          status: "proposed",
          selected: false,
        });
      }
    }

    return { error: null, satellites, stations, links, planes: [...planes.values()], coverage };
  } catch (error) {
    return {
      ...empty,
      error: `Preview unavailable: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

function LinkLines({
  links,
  failed,
}: {
  links: DesignPreviewData["links"];
  failed: boolean;
}) {
  const geometry = useMemo(() => {
    const positions: number[] = [];
    for (const link of links) {
      if ((link.status === "failed") !== failed) continue;
      positions.push(...link.from, ...link.to);
    }
    const result = new THREE.BufferGeometry();
    result.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    return result;
  }, [links, failed]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  if (geometry.getAttribute("position").count === 0) return null;
  return (
    <lineSegments geometry={geometry} renderOrder={3}>
      <lineBasicMaterial
        color={failed ? "#f87171" : "#38bdf8"}
        transparent
        opacity={failed ? 0.4 : 0.45}
        depthWrite={false}
        toneMapped={false}
      />
    </lineSegments>
  );
}

function CoveragePoints({
  points,
  color,
}: {
  points: Array<[number, number, number]>;
  color: string;
}) {
  const geometry = useMemo(() => {
    const positions: number[] = [];
    for (const point of points) positions.push(...point);
    const result = new THREE.BufferGeometry();
    result.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    return result;
  }, [points]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  if (points.length === 0) return null;
  return (
    <points geometry={geometry} renderOrder={2}>
      <pointsMaterial
        color={color}
        size={0.022}
        sizeAttenuation
        transparent
        opacity={0.8}
        depthWrite={false}
        toneMapped={false}
      />
    </points>
  );
}

function Marker({
  marker,
  onSelect,
}: {
  marker: MarkerData;
  onSelect: (selection: DesignSceneSelection) => void;
}) {
  const isSatellite = marker.kind === "satellite";
  const size = isSatellite ? 0.012 : 0.011;
  const isProposed = marker.change === "proposed";
  const isAdded = marker.change === "added";
  const isModified = marker.change === "modified";
  return (
    <group position={marker.position}>
      <mesh
        renderOrder={6}
        onClick={(event) => {
          event.stopPropagation();
          if (isProposed) return;
          onSelect({ kind: marker.kind, id: marker.id });
        }}
        onPointerOver={() => {
          if (!isProposed) document.body.style.cursor = "pointer";
        }}
        onPointerOut={() => {
          document.body.style.cursor = "";
        }}
      >
        {isSatellite ? (
          <sphereGeometry args={[size, 12, 12]} />
        ) : (
          <cylinderGeometry args={[size * 0.9, size * 1.15, size * 1.5, 8]} />
        )}
        {isProposed ? (
          <meshBasicMaterial color={marker.color} wireframe toneMapped={false} />
        ) : (
          <meshBasicMaterial color={marker.color} toneMapped={false} />
        )}
      </mesh>
      {(isAdded || isModified) && !isProposed ? (
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <ringGeometry args={[size * 1.75, size * 2.15, 24]} />
          <meshBasicMaterial
            color={marker.color}
            side={THREE.DoubleSide}
            transparent
            opacity={0.85}
            toneMapped={false}
          />
        </mesh>
      ) : null}
      {marker.selected ? (
        <>
          <mesh>
            <sphereGeometry args={[size * 2.2, 12, 12]} />
            <meshBasicMaterial color="#ffffff" wireframe toneMapped={false} />
          </mesh>
          <Html center distanceFactor={7} style={{ pointerEvents: "none" }}>
            <div className="whitespace-nowrap rounded border border-white/20 bg-abyss/90 px-1.5 py-0.5 text-[9px] font-medium text-white shadow">
              {marker.name}
            </div>
          </Html>
        </>
      ) : null}
    </group>
  );
}

function EarthSurfacePlacement({
  unixSeconds,
  onPlace,
}: {
  unixSeconds: number;
  onPlace: (latitudeDeg: number, longitudeDeg: number) => void;
}) {
  return (
    <mesh
      renderOrder={1}
      onClick={(event) => {
        event.stopPropagation();
        try {
          const geodetic = scenePointToGeodetic(event.point, unixSeconds);
          onPlace(geodetic.latitudeDeg, geodetic.longitudeDeg);
        } catch {
          // Click was not a usable surface point.
        }
      }}
      onPointerOver={() => {
        document.body.style.cursor = "crosshair";
      }}
      onPointerOut={() => {
        document.body.style.cursor = "";
      }}
    >
      <sphereGeometry args={[1.002, 48, 32]} />
      <meshBasicMaterial color="#38bdf8" transparent opacity={0.08} depthWrite={false} />
    </mesh>
  );
}

function DesignSceneContent({
  design,
  baselineDesign,
  proposedDesign,
  previewTimeSeconds,
  selected,
  onSelect,
  placementMode,
  onPlaceGroundStation,
}: DesignSceneProps) {
  const layers = useInterfaceStore((state) => state.layerVisibility);
  const data = useMemo(
    () => computePreview(design, baselineDesign, proposedDesign, previewTimeSeconds, selected),
    [design, baselineDesign, proposedDesign, previewTimeSeconds, selected],
  );
  const unixSeconds = design.epochUnixSeconds + Math.max(0, previewTimeSeconds);
  const clockOverride = useMemo(
    () => ({ epochUnixSeconds: design.epochUnixSeconds, timeSeconds: Math.max(0, previewTimeSeconds) }),
    [design.epochUnixSeconds, previewTimeSeconds],
  );

  return (
    <>
      <color attach="background" args={["#03060c"]} />
      <SpaceEnvironment clockOverride={clockOverride} />
      <Suspense fallback={null}>
        <Earth clockOverride={clockOverride} />
      </Suspense>
      {layers.orbitalTrajectories
        ? data.planes.map((plane) => (
            <OrbitalPath
              key={plane.key}
              orbit={plane.orbit}
              color={plane.proposed ? "#c084fc" : plane.color}
              highlighted={plane.highlighted}
            />
          ))
        : null}
      {layers.geographicCoverage ? <CoveragePoints points={data.coverage.covered} color="#22d3ee" /> : null}
      {(layers.degradedCoverageAreas || layers.geographicCoverage) && data.coverage.degraded.length > 0 ? (
        <CoveragePoints points={data.coverage.degraded} color="#fbbf24" />
      ) : null}
      {layers.activeLinks ? <LinkLines links={data.links} failed={false} /> : null}
      {layers.failedInfrastructure ? <LinkLines links={data.links} failed /> : null}
      {layers.satelliteMarkers
        ? data.satellites.map((marker) => (
            <Marker key={`${marker.change}-${marker.id}`} marker={marker} onSelect={onSelect} />
          ))
        : null}
      {layers.groundStationMarkers
        ? data.stations.map((marker) => (
            <Marker key={`${marker.change}-${marker.id}`} marker={marker} onSelect={onSelect} />
          ))
        : null}
      {placementMode ? (
        <EarthSurfacePlacement unixSeconds={unixSeconds} onPlace={onPlaceGroundStation} />
      ) : null}
      {data.error !== null ? (
        <Html center>
          <div className="max-w-[220px] rounded border border-warn/40 bg-abyss/90 px-2 py-1 text-center text-[10px] text-warn">
            {data.error}
          </div>
        </Html>
      ) : null}
    </>
  );
}

export default function DesignScene(props: DesignSceneProps) {
  const pointerDownRef = useRef<{ x: number; y: number } | null>(null);
  const { onSelect, placementMode } = props;
  return (
    <Canvas
      className={placementMode ? "cursor-crosshair" : "cursor-grab active:cursor-grabbing"}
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
        if (placementMode) return;
        const down = pointerDownRef.current;
        if (down !== null && Math.hypot(event.clientX - down.x, event.clientY - down.y) > 5) {
          return;
        }
        onSelect(null);
      }}
      role="img"
      aria-label="3D preview of the engineering design: Earth, designed satellite orbits, satellites, ground stations, active communication links, and optional coverage points. Drag to orbit, scroll to zoom, and select a component. In ground station placement mode, click the globe to choose a location."
    >
      <DesignSceneContent {...props} />
      <OrbitControls
        makeDefault
        enableDamping
        dampingFactor={0.08}
        enablePan={false}
        rotateSpeed={0.55}
        zoomSpeed={0.7}
        minDistance={1.3}
        maxDistance={20}
      />
      <Preload all />
    </Canvas>
  );
}

// Unused helper retained for clarity of coordinate math in tests.
export function scenePointToGeodetic(
  point: { x: number; y: number; z: number },
  unixSeconds: number,
) {
  const normalized = new THREE.Vector3(point.x, point.y, point.z).normalize();
  const geodetic = eciToGeodetic(
    {
      x: normalized.x * 6_371_000,
      y: -normalized.z * 6_371_000,
      z: normalized.y * 6_371_000,
    },
    unixSeconds,
  );
  return {
    latitudeDeg: (geodetic.latitudeRad * 180) / Math.PI,
    longitudeDeg: (geodetic.longitudeRad * 180) / Math.PI,
  };
}

// Re-export helpers that are useful for tests without pulling simulation stores.
export const __designSceneTestHelpers = {
  computePreview,
  scenePointToGeodetic,
  gmstRadFromUnixSeconds,
};

// Keep imported helpers referenced for type-safety and future use.
void sampleCircularOrbitEci;
