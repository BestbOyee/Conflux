"use client";

import { useInterfaceStore } from "@/store/interfaceStore";
import type { EntitySelection } from "@/types/simulation";

/** Read and change the selected infrastructure object. */
export function useSelectedEntity(): {
  selectedEntity: EntitySelection | null;
  selectEntity: (selection: EntitySelection | null) => void;
} {
  const selectedEntity = useInterfaceStore((state) => state.selectedEntity);
  const selectEntity = useInterfaceStore((state) => state.selectEntity);
  return { selectedEntity, selectEntity };
}
