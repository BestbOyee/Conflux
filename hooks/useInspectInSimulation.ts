"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { useInterfaceStore } from "@/store/interfaceStore";
import type { EntitySelection } from "@/types/simulation";
import type { InfrastructureVulnerability } from "@/types/intelligence";

/**
 * Cross-environment transition: select an infrastructure object and jump to
 * Simulation with the real state preserved. Only presentation/selection state
 * changes; the active scenario, simulated time, disruptions, and clock are
 * untouched.
 */
export function useInspectInSimulation() {
  const router = useRouter();
  return useCallback(
    (selection: EntitySelection | null): void => {
      const store = useInterfaceStore.getState();
      if (selection !== null) {
        store.selectEntity(selection);
      }
      store.setInspectorTab("inspect");
      store.setWorkspaceMode("infrastructure");
      router.push("/simulation");
    },
    [router],
  );
}

/** Convert a network node key (`kind:id`) into an EntitySelection. */
export function entitySelectionFromNodeKey(key: string): EntitySelection | null {
  const separator = key.indexOf(":");
  if (separator <= 0) return null;
  const kind = key.slice(0, separator);
  const id = key.slice(separator + 1);
  if (id.length === 0) return null;
  if (kind === "satellite" || kind === "ground-station") {
    return { kind, id };
  }
  return null;
}

/** First affected entity of a vulnerability, preferring nodes over links. */
export function primaryAffectedSelection(
  vulnerability: Pick<InfrastructureVulnerability, "affectedNodeKeys" | "affectedLinkIds">,
): EntitySelection | null {
  for (const key of vulnerability.affectedNodeKeys) {
    const selection = entitySelectionFromNodeKey(key);
    if (selection !== null) return selection;
  }
  const linkId = vulnerability.affectedLinkIds[0];
  return linkId === undefined ? null : { kind: "communication-link", id: linkId };
}
