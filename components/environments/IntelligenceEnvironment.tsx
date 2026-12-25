"use client";

import { useEffect, useState } from "react";
import { Bot, Radar, ShieldAlert } from "lucide-react";
import { IntelligenceWorkspace } from "@/components/intelligence/IntelligenceWorkspace";
import { ResilienceWorkspace } from "@/components/analytics/ResilienceWorkspace";
import { AutonomyWorkspace } from "@/components/autonomy/AutonomyWorkspace";
import { useInterfaceStore } from "@/store/interfaceStore";
import {
  INTELLIGENCE_SECTIONS,
  parseIntelligenceSection,
  replaceQueryParamSafe,
  type IntelligenceSectionId,
} from "@/lib/navigation/environmentUi";
import { EnvironmentLayout, EnvironmentSubNav } from "./EnvironmentFrame";

const SECTION_ICONS = {
  analysis: Radar,
  resilience: ShieldAlert,
  autonomy: Bot,
} as const;

/**
 * Environment C — Intelligence.
 * Starts from a concise overview and lets the user open details of one
 * analysis, agent, or decision. Vulnerability and infrastructure selections
 * are shared with Simulation through the interface store.
 */
export function IntelligenceEnvironment({
  initialSection = "analysis",
}: {
  initialSection?: IntelligenceSectionId;
}) {
  const [selection, setSelection] = useState<{
    base: IntelligenceSectionId;
    section: IntelligenceSectionId;
  } | null>(null);
  const section =
    selection !== null && selection.base === initialSection ? selection.section : initialSection;
  const setWorkspaceMode = useInterfaceStore((state) => state.setWorkspaceMode);

  useEffect(() => {
    if (section === "analysis") {
      setWorkspaceMode("intelligence");
    } else if (section === "resilience") {
      setWorkspaceMode("analysis");
    } else {
      setWorkspaceMode("autonomy");
    }
  }, [section, setWorkspaceMode]);

  const selectSection = (next: IntelligenceSectionId): void => {
    setSelection({ base: initialSection, section: next });
    replaceQueryParamSafe("section", next);
  };

  return (
    <EnvironmentLayout
      srHeading="Intelligence environment"
      subNav={
        <EnvironmentSubNav
          label="Intelligence sections"
          items={INTELLIGENCE_SECTIONS.map((entry) => ({
            ...entry,
            icon: SECTION_ICONS[entry.id],
            tutorialId: entry.id === "resilience" ? "nav-resilience" : undefined,
          }))}
          activeId={section}
          onChange={selectSection}
        />
      }
    >
      {section === "analysis" ? <IntelligenceWorkspace /> : null}
      {section === "resilience" ? <ResilienceWorkspace lockedGroup="analysis" /> : null}
      {section === "autonomy" ? <AutonomyWorkspace /> : null}
    </EnvironmentLayout>
  );
}

export function parseIntelligenceSectionParam(
  value: string | string[] | undefined,
): IntelligenceSectionId {
  const raw = Array.isArray(value) ? value[0] : value;
  return parseIntelligenceSection(raw) ?? "analysis";
}
