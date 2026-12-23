/**
 * Presentation helpers that translate live engine state into 3D visual flags.
 * Pure functions: they never change simulation state.
 */

import type { SimulationEventRecord } from "@/types/simulation";

const RECOVERY_EVENT_TYPES: ReadonlySet<string> = new Set([
  "SPACE_WEATHER_ENDED",
  "COMMUNICATION_INTERFERENCE_ENDED",
  "DEMAND_SURGE_ENDED",
  "SATELLITE_ENABLED",
  "GROUND_STATION_ENABLED",
  "POWER_RESTORED",
  "COMMUNICATION_RESTORED",
]);

export function isRecoveryEventType(eventType: string): boolean {
  return RECOVERY_EVENT_TYPES.has(eventType);
}

export interface RecoveryHighlights {
  nodeKeys: Set<string>;
  linkIds: Set<string>;
}

/**
 * Nodes and links touched by the latest event when that event is a recovery
 * event. Used for the green recovery visual state; cleared by the next event.
 */
export function getRecoveryHighlights(
  eventHistory: readonly SimulationEventRecord[],
): RecoveryHighlights {
  const nodeKeys = new Set<string>();
  const linkIds = new Set<string>();
  const latest = eventHistory[eventHistory.length - 1];
  if (latest === undefined || !isRecoveryEventType(latest.eventType)) {
    return { nodeKeys, linkIds };
  }
  for (const key of latest.affectedNodeKeys) nodeKeys.add(key);
  for (const id of latest.affectedLinkIds) linkIds.add(id);
  if (latest.targetKind === "satellite" || latest.targetKind === "ground-station") {
    nodeKeys.add(`${latest.targetKind}:${latest.targetId}`);
  } else if (latest.targetKind === "link") {
    linkIds.add(latest.targetId);
  }
  return { nodeKeys, linkIds };
}
