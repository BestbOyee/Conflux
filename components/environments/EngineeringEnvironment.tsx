"use client";

import { useEffect, useState } from "react";
import { DraftingCompass, ListChecks, SlidersHorizontal } from "lucide-react";
import { DesignLaboratory } from "@/components/design/DesignLaboratory";
import { OperationsWorkspace } from "@/components/operations/OperationsWorkspace";
import { ResilienceWorkspace } from "@/components/analytics/ResilienceWorkspace";
import { useAnalyticsStore } from "@/store/analyticsStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import {
  ENGINEERING_TOOLS,
  parseEngineeringTool,
  replaceQueryParamSafe,
  type EngineeringToolId,
} from "@/lib/navigation/environmentUi";
import { EnvironmentLayout, EnvironmentSubNav } from "./EnvironmentFrame";

const TOOL_ICONS = {
  designer: DraftingCompass,
  planner: ListChecks,
  optimization: SlidersHorizontal,
} as const;

/**
 * Environment B — Engineering.
 * Three contextual tools share the same infrastructure models, simulation
 * engine, and stores. Switching tools never duplicates state.
 */
export function EngineeringEnvironment({
  initialTool = "designer",
}: {
  initialTool?: EngineeringToolId;
}) {
  const [selection, setSelection] = useState<{
    base: EngineeringToolId;
    tool: EngineeringToolId;
  } | null>(null);
  const tool =
    selection !== null && selection.base === initialTool ? selection.tool : initialTool;
  const setWorkspaceMode = useInterfaceStore((state) => state.setWorkspaceMode);
  const setAnalyticsTab = useAnalyticsStore((state) => state.setActiveTab);

  useEffect(() => {
    if (tool === "designer") {
      setWorkspaceMode("design");
    } else if (tool === "planner") {
      setWorkspaceMode("operations");
    } else {
      setWorkspaceMode("optimization");
      const currentTab = useAnalyticsStore.getState().activeTab;
      if (currentTab !== "optimize" && currentTab !== "design") setAnalyticsTab("optimize");
    }
  }, [tool, setWorkspaceMode, setAnalyticsTab]);

  const selectTool = (next: EngineeringToolId): void => {
    setSelection({ base: initialTool, tool: next });
    replaceQueryParamSafe("tool", next);
  };

  return (
    <EnvironmentLayout
      srHeading="Engineering environment"
      subNav={
        <EnvironmentSubNav
          label="Engineering tools"
          items={ENGINEERING_TOOLS.map((entry) => ({
            ...entry,
            icon: TOOL_ICONS[entry.id],
            tutorialId: entry.id === "optimization" ? "nav-optimization" : undefined,
          }))}
          activeId={tool}
          onChange={selectTool}
        />
      }
    >
      {tool === "designer" ? <DesignLaboratory /> : null}
      {tool === "planner" ? <OperationsWorkspace /> : null}
      {tool === "optimization" ? <ResilienceWorkspace lockedGroup="optimization" /> : null}
    </EnvironmentLayout>
  );
}

export function parseEngineeringToolParam(value: string | string[] | undefined): EngineeringToolId {
  const raw = Array.isArray(value) ? value[0] : value;
  return parseEngineeringTool(raw) ?? "designer";
}
