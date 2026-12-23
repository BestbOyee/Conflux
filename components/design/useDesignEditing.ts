"use client";

import { useCallback } from "react";
import { useDesignStore } from "@/store/designStore";
import { cloneDesign } from "@/lib/simulation/design/designConfig";
import type { EngineeringDesign } from "@/types/design";

/**
 * Safe draft editing helper. Validation helpers in designConfig throw on invalid
 * input; those errors are returned for inline display and the draft is left
 * unchanged. Nothing is persisted until the user explicitly saves.
 */
export function useApplyEdit() {
  const updateCurrentDesign = useDesignStore((state) => state.updateCurrentDesign);
  return useCallback(
    (updater: (design: EngineeringDesign) => EngineeringDesign): string | null => {
      const current = useDesignStore.getState().currentDesign;
      if (current === null) return "No active design.";
      try {
        const next = updater(cloneDesign(current));
        updateCurrentDesign(() => next);
        return null;
      } catch (error) {
        return error instanceof Error ? error.message : String(error);
      }
    },
    [updateCurrentDesign],
  );
}
