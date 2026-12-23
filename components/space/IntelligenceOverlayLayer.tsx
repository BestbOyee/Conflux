"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Html, useCursor } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import {
  eciToScene,
  geodeticToEcef,
  gmstRadFromUnixSeconds,
} from "@/lib/simulation/space/coordinateTransforms";
import { groundStationEciMeters } from "@/lib/simulation/space/groundStations";
import { propagateOrbit } from "@/lib/simulation/space/orbitalMechanics";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";
import type { InfrastructureIntelligenceReport } from "@/types/intelligence";
import type { CommunicationLink, NetworkNodeRef } from "@/types/network";
import type { GroundStation, OrbitalElements } from "@/types/space";

const DEPENDENCY_ONLY_ROUTE_COLOR = "#c4b5fd";
const DEPENDENCY_ALTERNATIVE_COLOR = "#60a5fa";
const BOTTLENECK_COLOR = "#f0abfc";
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const sourceScene = new THREE.Vector3();
const destinationScene = new THREE.Vector3();
const direction = new THREE.Vector3();
const midpoint = new THREE.Vector3();

interface NodeGeometryLookup {
  satelliteOrbits: Map<string, OrbitalElements>;
  stations: Map<string, GroundStation>;
}

function endpointScenePosition(
  ref: NetworkNodeRef,
  lookup: NodeGeometryLookup,
  unixSeconds: number,
  target: THREE.Vector3,
): THREE.Vector3 | null {
  if (ref.kind === "satellite") {
    const orbit = lookup.satelliteOrbits.get(ref.id);
    if (orbit === undefined) return null;
    const { positionEciMeters } = propagateOrbit(orbit, unixSeconds);
    const scene = eciToScene(positionEciMeters);
    return target.set(scene.x, scene.y, scene.z);
  }
  const station = lookup.stations.get(ref.id);
  if (station === undefined) return null;
  const scene = eciToScene(groundStationEciMeters(station, unixSeconds));
  return target.set(scene.x, scene.y, scene.z);
}

interface DependencyLineProps {
  edgeId: string;
  source: NetworkNodeRef;
  destination: NetworkNodeRef;
  onlyRoute: boolean;
  lookup: NodeGeometryLookup;
  onSelect: (ref: NetworkNodeRef) => void;
}

function DependencyLine({
  edgeId,
  source,
  destination,
  onlyRoute,
  lookup,
  onSelect,
}: DependencyLineProps) {
  const clock = useSimulationStore((state) => state.clock);
  const [hovered, setHovered] = useState(false);
  useCursor(hovered);
  const geometry = useMemo(() => {
    const created = new THREE.BufferGeometry();
    created.setAttribute(
      "position",
      new THREE.BufferAttribute(new Float32Array(6), 3),
    );
    return created;
  }, []);
  const material = useMemo(
    () =>
      new THREE.LineBasicMaterial({
        color: onlyRoute ? DEPENDENCY_ONLY_ROUTE_COLOR : DEPENDENCY_ALTERNATIVE_COLOR,
        transparent: true,
        opacity: onlyRoute ? 0.68 : 0.45,
        depthWrite: false,
        toneMapped: false,
      }),
    [onlyRoute],
  );
  const lineObject = useMemo(() => new THREE.Line(geometry, material), [geometry, material]);
  const lineRef = useRef<THREE.Line>(null);
  const hitRef = useRef<THREE.Mesh>(null);
  const labelRef = useRef<THREE.Group>(null);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  useFrame(() => {
    const unixSeconds = clock.epochUnixSeconds + clock.timeSeconds;
    const start = endpointScenePosition(source, lookup, unixSeconds, sourceScene);
    const end = endpointScenePosition(destination, lookup, unixSeconds, destinationScene);
    const line = lineRef.current;
    const hit = hitRef.current;
    if (line === null || start === null || end === null) {
      if (line !== null) line.visible = false;
      if (hit !== null) hit.visible = false;
      return;
    }
    line.visible = true;
    const position = geometry.getAttribute("position");
    if (position instanceof THREE.BufferAttribute) {
      position.setXYZ(0, start.x, start.y, start.z);
      position.setXYZ(1, end.x, end.y, end.z);
      position.needsUpdate = true;
      geometry.computeBoundingSphere();
    }
    midpoint.addVectors(start, end).multiplyScalar(0.5);
    if (hit !== null) {
      hit.visible = true;
      hit.position.copy(midpoint);
    }
    if (labelRef.current !== null) {
      labelRef.current.position.copy(midpoint);
    }
  });

  return (
    <group name={`intelligence-dependency-${edgeId}`}>
      <primitive ref={lineRef} object={lineObject} />
      {/* Midpoint hit target makes each dependency connection selectable. */}
      <mesh
        ref={hitRef}
        renderOrder={14}
        onClick={(event) => {
          event.stopPropagation();
          onSelect(destination);
        }}
        onPointerOver={(event) => {
          event.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={() => setHovered(false)}
      >
        <sphereGeometry args={[0.02, 8, 8]} />
        <meshBasicMaterial transparent opacity={0.01} depthWrite={false} colorWrite={false} />
      </mesh>
      <group ref={labelRef}>
        {hovered ? (
          <Html position={[0, 0, 0]} center zIndexRange={[5, 0]} style={{ pointerEvents: "none" }}>
            <div className="pointer-events-none whitespace-nowrap rounded border border-violet-300/45 bg-abyss/95 px-1.5 py-0.5 text-[9px] text-violet-100">
              {onlyRoute ? "Sole operational route" : "Operational route with alternatives"} · click to inspect target
            </div>
          </Html>
        ) : null}
      </group>
    </group>
  );
}

function BottleneckLinkHalo({
  link,
  lookup,
  onSelect,
}: {
  link: CommunicationLink;
  lookup: NodeGeometryLookup;
  onSelect: (linkId: string) => void;
}) {
  const clock = useSimulationStore((state) => state.clock);
  const [hovered, setHovered] = useState(false);
  useCursor(hovered);
  const meshRef = useRef<THREE.Mesh>(null);
  const hitRef = useRef<THREE.Mesh>(null);
  const labelRef = useRef<THREE.Group>(null);

  useFrame(() => {
    const mesh = meshRef.current;
    const hit = hitRef.current;
    if (mesh === null || hit === null) return;
    const unixSeconds = clock.epochUnixSeconds + clock.timeSeconds;
    const start = endpointScenePosition(link.source, lookup, unixSeconds, sourceScene);
    const end = endpointScenePosition(link.destination, lookup, unixSeconds, destinationScene);
    if (start === null || end === null) {
      mesh.visible = false;
      hit.visible = false;
      return;
    }
    direction.subVectors(end, start);
    const length = direction.length();
    if (length <= 1e-9) {
      mesh.visible = false;
      hit.visible = false;
      return;
    }
    midpoint.addVectors(start, end).multiplyScalar(0.5);
    direction.normalize();
    mesh.visible = true;
    mesh.position.copy(midpoint);
    mesh.quaternion.setFromUnitVectors(Y_AXIS, direction);
    mesh.scale.set(0.0058, length, 0.0058);
    hit.visible = true;
    hit.position.copy(midpoint);
    hit.quaternion.copy(mesh.quaternion);
    hit.scale.set(0.02, length, 0.02);
    if (labelRef.current !== null) {
      labelRef.current.position.copy(midpoint);
    }
  });

  return (
    <group name={`intelligence-bottleneck-${link.id}`}>
      <mesh ref={meshRef} renderOrder={10}>
        <cylinderGeometry args={[1, 1, 1, 6, 1, true]} />
        <meshBasicMaterial
          color={BOTTLENECK_COLOR}
          transparent
          opacity={0.82}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <mesh
        ref={hitRef}
        renderOrder={14}
        onClick={(event) => {
          event.stopPropagation();
          onSelect(link.id);
        }}
        onPointerOver={(event) => {
          event.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={() => setHovered(false)}
      >
        <cylinderGeometry args={[1, 1, 1, 6, 1, true]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>
      <group ref={labelRef}>
        {hovered ? (
          <Html position={[0, 0, 0]} center zIndexRange={[5, 0]} style={{ pointerEvents: "none" }}>
            <div className="pointer-events-none whitespace-nowrap rounded border border-fuchsia-300/45 bg-abyss/95 px-1.5 py-0.5 text-[9px] text-fuchsia-100">
              Capacity bottleneck · {(link.utilization * 100).toFixed(0)}% · {link.unservedDemandMbps.toFixed(0)} Mbps unserved
            </div>
          </Html>
        ) : null}
      </group>
    </group>
  );
}

function CoverageWeaknessPoints({
  report,
}: {
  report: InfrastructureIntelligenceReport;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const clock = useSimulationStore((state) => state.clock);
  const openExplanation = useInterfaceStore((state) => state.openExplanation);
  const weakPoints = useMemo(
    () =>
      report.coverageWeaknessPoints
        .filter((point) => !point.groundNetworkAccess)
        .map((point) => {
          const scene = eciToScene(
            geodeticToEcef({
              latitudeRad: point.latitudeRad,
              longitudeRad: point.longitudeRad,
              altitudeMeters: 0,
            }),
            1.015,
          );
          return {
            key: `${point.latitudeRad.toFixed(3)}:${point.longitudeRad.toFixed(3)}`,
            x: scene.x,
            y: scene.y,
            z: scene.z,
            operational: point.operational,
          };
        }),
    [report],
  );
  const amberGeometry = useMemo(() => new THREE.OctahedronGeometry(0.009, 0), []);
  const greyGeometry = useMemo(() => new THREE.OctahedronGeometry(0.007, 0), []);
  const amberMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: "#fbbf24",
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );
  const greyMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: "#94a3b8",
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );

  useEffect(() => {
    return () => {
      amberGeometry.dispose();
      greyGeometry.dispose();
      amberMaterial.dispose();
      greyMaterial.dispose();
    };
  }, [amberGeometry, greyGeometry, amberMaterial, greyMaterial]);

  useFrame(() => {
    if (groupRef.current !== null) {
      groupRef.current.rotation.set(
        0,
        gmstRadFromUnixSeconds(clock.epochUnixSeconds + clock.timeSeconds),
        0,
      );
    }
  });

  if (weakPoints.length === 0) return null;

  return (
    <group ref={groupRef} name="intelligence-coverage-weaknesses">
      {weakPoints.map((point) => (
        <mesh
          key={point.key}
          geometry={point.operational ? amberGeometry : greyGeometry}
          material={point.operational ? amberMaterial : greyMaterial}
          position={[point.x, point.y, point.z]}
          renderOrder={6}
          onClick={(event) => {
            event.stopPropagation();
            openExplanation("vulnerability-assessment");
          }}
        />
      ))}
    </group>
  );
}

/**
 * Phase 8 presentation-only 3D intelligence overlay.
 *
 * Renders only what the pure report calculated: dependency routes, capacity
 * bottlenecks, and sampled coverage weaknesses. Critical/vulnerable node rings
 * are rendered by the existing satellite/station components using the same
 * report. Toggling layers never changes simulation state.
 */
export function IntelligenceOverlayLayer({
  report,
}: {
  report: InfrastructureIntelligenceReport | null;
}) {
  const layers = useInterfaceStore((state) => state.layerVisibility);
  const selectedEntity = useInterfaceStore((state) => state.selectedEntity);
  const selectEntity = useInterfaceStore((state) => state.selectEntity);
  const setInspectorTab = useInterfaceStore((state) => state.setInspectorTab);
  const satellites = useSimulationStore((state) => state.simulationState.satellites);
  const groundStations = useSimulationStore((state) => state.simulationState.groundStations);
  const links = useSimulationStore((state) => state.simulationState.links);

  const lookup = useMemo<NodeGeometryLookup>(
    () => ({
      satelliteOrbits: new Map(satellites.map((satellite) => [satellite.id, satellite.orbit])),
      stations: new Map(groundStations.map((station) => [station.id, station])),
    }),
    [satellites, groundStations],
  );

  const selectedNodeKey =
    selectedEntity !== null &&
    (selectedEntity.kind === "satellite" || selectedEntity.kind === "ground-station")
      ? `${selectedEntity.kind}:${selectedEntity.id}`
      : null;

  const dependencyEdges = useMemo(() => {
    if (report === null || !layers.dependencyConnections) return [];
    const operational = report.dependencies.edges.filter(
      (edge) => edge.kind === "operational-ground-access",
    );
    const filtered =
      selectedNodeKey === null
        ? operational
        : operational.filter(
            (edge) =>
              `${edge.from.kind}:${edge.from.id}` === selectedNodeKey ||
              `${edge.to.kind}:${edge.to.id}` === selectedNodeKey,
          );
    return [...filtered]
      .sort(
        (left, right) =>
          Number(right.isOnlyRoute) - Number(left.isOnlyRoute) || left.id.localeCompare(right.id),
      )
      .slice(0, selectedNodeKey === null ? 24 : 36);
  }, [report, layers.dependencyConnections, selectedNodeKey]);

  const bottleneckLinks = useMemo(() => {
    if (report === null || !layers.capacityBottlenecks) return [];
    const ids = new Set(report.dependencies.sharedBottleneckGroups.map((group) => group.linkId));
    return links
      .filter((link) => link.status === "active" && ids.has(link.id))
      .sort((left, right) => left.id.localeCompare(right.id));
  }, [report, layers.capacityBottlenecks, links]);

  if (report === null) return null;

  const selectNode = (ref: NetworkNodeRef): void => {
    selectEntity({ kind: ref.kind, id: ref.id });
    setInspectorTab("inspect");
  };
  const selectLink = (linkId: string): void => {
    selectEntity({ kind: "communication-link", id: linkId });
    setInspectorTab("inspect");
  };

  return (
    <group name="intelligence-analysis-layer">
      {layers.dependencyConnections
        ? dependencyEdges.map((edge) => (
            <DependencyLine
              key={edge.id}
              edgeId={edge.id}
              source={edge.from}
              destination={edge.to}
              onlyRoute={edge.isOnlyRoute}
              lookup={lookup}
              onSelect={selectNode}
            />
          ))
        : null}
      {layers.capacityBottlenecks
        ? bottleneckLinks.map((link) => (
            <BottleneckLinkHalo key={link.id} link={link} lookup={lookup} onSelect={selectLink} />
          ))
        : null}
      {layers.coverageWeaknesses ? <CoverageWeaknessPoints report={report} /> : null}
    </group>
  );
}
