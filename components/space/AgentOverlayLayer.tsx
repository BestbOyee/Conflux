"use client";

import { useMemo } from "react";
import { Html, Line } from "@react-three/drei";
import type { Agent } from "@/types/agents";
import type { GroundStation, Satellite } from "@/types/space";
import { eciToScene } from "@/lib/simulation/space/coordinateTransforms";
import { groundStationEciMeters } from "@/lib/simulation/space/groundStations";
import { propagateOrbit } from "@/lib/simulation/space/orbitalMechanics";
import { useAutonomyStore } from "@/store/autonomyStore";
import { useSimulationStore } from "@/store/simulationStore";
import {
  LIFECYCLE_COLORS,
  LIFECYCLE_GLYPHS,
  NATURAL_LIFECYCLE_LABELS,
  agentAssignmentLabel,
} from "@/components/autonomy/agentUi";

type Vec3 = [number, number, number];

const CONTROL_ANCHOR: Vec3 = [0, 1.28, 0];

function anchorForAgent(
  agent: Agent,
  satellitesById: Map<string, Satellite>,
  stationsById: Map<string, GroundStation>,
  unixSeconds: number,
): Vec3 {
  if (agent.assignment.kind === "satellite" && agent.assignment.id !== null) {
    const satellite = satellitesById.get(agent.assignment.id);
    if (satellite !== undefined) {
      const { positionEciMeters } = propagateOrbit(satellite.orbit, unixSeconds);
      const scene = eciToScene(positionEciMeters);
      return [scene.x, scene.y, scene.z];
    }
  }
  if (agent.assignment.kind === "ground-station" && agent.assignment.id !== null) {
    const station = stationsById.get(agent.assignment.id);
    if (station !== undefined) {
      const scene = eciToScene(groundStationEciMeters(station, unixSeconds));
      return [scene.x, scene.y, scene.z];
    }
  }
  return CONTROL_ANCHOR;
}

function alertMarkerGeometry(state: Agent["lifecycleState"]): "box" | "octahedron" | "torus" {
  if (state === "awaiting-approval" || state === "blocked") return "box";
  if (state === "executing" || state === "recovering") return "octahedron";
  return "torus";
}

/**
 * Agent overlay for the existing 3D Earth scene. Agent rings sit on actual
 * assigned satellites and ground stations at positions propagated from the
 * simulation; coordination lines come from queued or recently delivered agent
 * messages, not decorative links.
 */
export function AgentOverlayLayer() {
  const snapshot = useAutonomyStore((state) => state.snapshot);
  const selectedAgentId = useAutonomyStore((state) => state.selectedAgentId);
  const satellites = useSimulationStore((state) => state.simulationState.satellites);
  const groundStations = useSimulationStore((state) => state.simulationState.groundStations);
  const epochUnixSeconds = useSimulationStore((state) => state.simulationState.epochUnixSeconds);
  const simulationTimeSeconds = useSimulationStore((state) => state.simulationState.simulationTimeSeconds);

  const overlay = useMemo(() => {
    if (snapshot === null || snapshot.agents.length === 0) return null;
    const unixSeconds = epochUnixSeconds + simulationTimeSeconds;
    const satellitesById = new Map(satellites.map((satellite) => [satellite.id, satellite]));
    const stationsById = new Map(groundStations.map((station) => [station.id, station]));
    const agentsById = new Map(snapshot.agents.map((agent) => [agent.id, agent]));
    const positions = new Map<string, Vec3>();
    for (const agent of snapshot.agents) {
      if (agent.assignment.id === null) continue;
      if (agent.assignment.kind === "satellite" && !satellitesById.has(agent.assignment.id)) continue;
      if (agent.assignment.kind === "ground-station" && !stationsById.has(agent.assignment.id)) continue;
      positions.set(agent.id, anchorForAgent(agent, satellitesById, stationsById, unixSeconds));
    }
    const links = snapshot.messages
      .filter((message) => {
        if (message.deliveryStatus === "queued") return true;
        if (message.deliveryStatus === "delivered") {
          return message.deliveredAtSimSeconds !== null && snapshot.simTimeSeconds - message.deliveredAtSimSeconds <= 20;
        }
        return false;
      })
      .reverse()
      .slice(0, 8)
      .flatMap((message) => {
        const from = agentsById.get(message.senderAgentId);
        if (from === undefined) return [];
        return message.recipientAgentIds.flatMap((recipientAgentId) => {
          const to = agentsById.get(recipientAgentId);
          if (to === undefined) return [];
          const fromPosition = positions.get(from.id) ?? anchorForAgent(from, satellitesById, stationsById, unixSeconds);
          const toPosition = positions.get(to.id) ?? anchorForAgent(to, satellitesById, stationsById, unixSeconds);
          return [{ id: `${message.id}:${to.id}`, message, fromPosition, toPosition }];
        });
      });
    return { positions, links, agentsById };
  }, [snapshot, satellites, groundStations, epochUnixSeconds, simulationTimeSeconds]);

  if (overlay === null || snapshot === null) return null;

  return (
    <group name="autonomy-agent-overlay">
      {overlay.links.map(({ id, message, fromPosition, toPosition }) => (
        <Line
          key={id}
          points={[fromPosition, toPosition]}
          color={message.deliveryStatus === "queued" ? "#facc15" : "#22d3ee"}
          lineWidth={message.deliveryStatus === "queued" ? 1.6 : 1.1}
          dashed={message.deliveryStatus === "queued"}
          dashSize={0.05}
          gapSize={0.03}
          transparent
          opacity={0.78}
        />
      ))}
      {snapshot.agents.map((agent) => {
        const position = overlay.positions.get(agent.id);
        if (position === undefined) return null;
        const selected = agent.id === selectedAgentId;
        const isAlert = ["awaiting-approval", "blocked", "degraded", "failed"].includes(agent.lifecycleState);
        const color = LIFECYCLE_COLORS[agent.lifecycleState];
        const showLabel = selected || isAlert;
        const shape = alertMarkerGeometry(agent.lifecycleState);
        return (
          <group key={agent.id} position={position}>
            {shape === "torus" ? (
              <mesh rotation={[Math.PI / 2, 0, 0]} renderOrder={20}>
                <torusGeometry args={[selected ? 0.075 : 0.055, selected ? 0.006 : 0.004, 6, 28]} />
                <meshBasicMaterial color={color} transparent opacity={selected ? 0.98 : 0.78} depthWrite={false} toneMapped={false} />
              </mesh>
            ) : shape === "octahedron" ? (
              <mesh renderOrder={20}>
                <octahedronGeometry args={[selected ? 0.062 : 0.046, 0]} />
                <meshBasicMaterial color={color} wireframe transparent opacity={0.95} depthWrite={false} toneMapped={false} />
              </mesh>
            ) : (
              <mesh renderOrder={20}>
                <boxGeometry args={[selected ? 0.105 : 0.082, selected ? 0.105 : 0.082, selected ? 0.015 : 0.01]} />
                <meshBasicMaterial color={color} wireframe transparent opacity={0.95} depthWrite={false} toneMapped={false} />
              </mesh>
            )}
            {selected ? (
              <mesh renderOrder={19}>
                <sphereGeometry args={[0.09, 16, 16]} />
                <meshBasicMaterial color={color} transparent opacity={0.14} depthWrite={false} toneMapped={false} />
              </mesh>
            ) : null}
            {showLabel ? (
              <Html center distanceFactor={5} zIndexRange={[30, 0]}>
                <div
                  className="pointer-events-none whitespace-nowrap rounded border bg-abyss/90 px-1.5 py-0.5 text-[9px] font-medium text-ink shadow-lg backdrop-blur-sm"
                  style={{ borderColor: color }}
                >
                  <span aria-hidden="true" style={{ color }}>
                    {LIFECYCLE_GLYPHS[agent.lifecycleState]}
                  </span>{" "}
                  {selected ? agent.name : agent.name.split(" ")[0]}{" "}
                  <span className="text-ink-faint">· {NATURAL_LIFECYCLE_LABELS[agent.lifecycleState]}</span>
                  {selected ? (
                    <div className="mt-0.5 max-w-[190px] truncate text-[8px] font-normal text-ink-faint">
                      {agentAssignmentLabel(agent)} · {agent.objectives[0]?.label ?? "No objective"}
                    </div>
                  ) : null}
                </div>
              </Html>
            ) : null}
          </group>
        );
      })}
    </group>
  );
}
