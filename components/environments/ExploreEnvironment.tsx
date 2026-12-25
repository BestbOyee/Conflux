"use client";

import { useEffect, useState } from "react";
import { FlaskConical, Globe2, GraduationCap, Leaf } from "lucide-react";
import { RealWorldWorkspace } from "@/components/real-world/RealWorldWorkspace";
import { SustainabilityWorkspace } from "@/components/sustainability/SustainabilityWorkspace";
import { AcademyCatalog } from "@/components/tutorial/AcademyCatalog";
import { ExperimentCatalog } from "@/components/experiments/ExperimentCatalog";
import { useInterfaceStore } from "@/store/interfaceStore";
import {
  ACADEMY_VIEWS,
  EXPLORE_SECTIONS,
  parseAcademyView,
  parseExploreSection,
  replaceQueryParamSafe,
  type AcademyViewId,
  type ExploreSectionId,
} from "@/lib/navigation/environmentUi";
import { EnvironmentLayout, EnvironmentSubNav } from "./EnvironmentFrame";
import { cn } from "@/lib/utils/cn";

const SECTION_ICONS = {
  "real-world": Globe2,
  sustainability: Leaf,
  academy: GraduationCap,
} as const;

const ACADEMY_ICONS = {
  academy: GraduationCap,
  experiments: FlaskConical,
} as const;

/**
 * Environment D — Explore.
 * Real-world catalog and Digital Twin, orbital sustainability, and Academy
 * learning and experiments. Real-world observations remain clearly separated
 * from hypothetical simulation parameters.
 */
export function ExploreEnvironment({
  initialSection = "real-world",
  initialAcademyView = "academy",
}: {
  initialSection?: ExploreSectionId;
  initialAcademyView?: AcademyViewId;
}) {
  const [selection, setSelection] = useState<{
    baseSection: ExploreSectionId;
    baseView: AcademyViewId;
    section: ExploreSectionId;
    view: AcademyViewId;
  } | null>(null);
  const matchesSelection =
    selection !== null &&
    selection.baseSection === initialSection &&
    selection.baseView === initialAcademyView;
  const section = matchesSelection ? selection.section : initialSection;
  const academyView = matchesSelection ? selection.view : initialAcademyView;
  const setWorkspaceMode = useInterfaceStore((state) => state.setWorkspaceMode);

  useEffect(() => {
    if (section === "real-world") {
      setWorkspaceMode("real-world");
    } else if (section === "sustainability") {
      setWorkspaceMode("sustainability");
    } else if (academyView === "experiments") {
      setWorkspaceMode("experiments");
    } else {
      setWorkspaceMode("real-world");
    }
  }, [section, academyView, setWorkspaceMode]);

  const selectSection = (next: ExploreSectionId): void => {
    setSelection({
      baseSection: initialSection,
      baseView: initialAcademyView,
      section: next,
      view: academyView,
    });
    replaceQueryParamSafe("section", next);
  };

  const selectAcademyView = (next: AcademyViewId): void => {
    setSelection({
      baseSection: initialSection,
      baseView: initialAcademyView,
      section,
      view: next,
    });
    replaceQueryParamSafe("view", next === "academy" ? null : next);
  };

  return (
    <EnvironmentLayout
      srHeading="Explore environment"
      subNav={
        <EnvironmentSubNav
          label="Explore sections"
          items={EXPLORE_SECTIONS.map((entry) => ({
            ...entry,
            icon: SECTION_ICONS[entry.id],
          }))}
          activeId={section}
          onChange={selectSection}
        />
      }
    >
      {section === "real-world" ? <RealWorldWorkspace /> : null}
      {section === "sustainability" ? <SustainabilityWorkspace /> : null}
      {section === "academy" ? (
        <div className="flex h-full min-h-0 flex-col">
          <div
            role="tablist"
            aria-label="Academy and experiments"
            className="flex shrink-0 items-center gap-1 border-b border-line/70 bg-panel/25 px-3 py-1.5 sm:px-5"
          >
            {ACADEMY_VIEWS.map((entry) => {
              const Icon = ACADEMY_ICONS[entry.id];
              const active = academyView === entry.id;
              return (
                <button
                  key={entry.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  title={entry.description}
                  onClick={() => selectAcademyView(entry.id)}
                  className={cn(
                    "inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[11px] transition-colors",
                    active
                      ? "bg-accent/[0.12] font-medium text-accent-strong"
                      : "text-ink-muted hover:bg-white/[0.04] hover:text-ink",
                  )}
                >
                  <Icon aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
                  {entry.label}
                </button>
              );
            })}
          </div>
          <div className="min-h-0 flex-1">
            {academyView === "academy" ? <AcademyCatalog /> : <ExperimentCatalog />}
          </div>
        </div>
      ) : null}
    </EnvironmentLayout>
  );
}

export function parseExploreSectionParam(
  value: string | string[] | undefined,
): ExploreSectionId {
  const raw = Array.isArray(value) ? value[0] : value;
  return parseExploreSection(raw) ?? "real-world";
}

export function parseAcademyViewParam(value: string | string[] | undefined): AcademyViewId {
  const raw = Array.isArray(value) ? value[0] : value;
  return parseAcademyView(raw) ?? "academy";
}
