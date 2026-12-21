import type { Metadata } from "next";
import { ChartNoAxesCombined } from "lucide-react";
import { ModuleNotice } from "@/components/layout/ModuleNotice";

export const metadata: Metadata = {
  title: "Analytics",
  description: "Coverage, connectivity, and resilience analytics. Scheduled for Phase 5.",
};

export default function AnalyticsPage() {
  return (
    <ModuleNotice
      icon={ChartNoAxesCombined}
      eyebrow="Analytics"
      phase="Phase 5"
      title="Advanced analytics are scheduled for Phase 5"
      description="Live network metrics, event history, before-and-after comparisons, and hypothetical node-removal impact are available in the simulation workspace. Coverage, bottleneck analysis, and resilience scoring are computed in Phase 5, so this section shows no placeholder values."
      items={[
        "Geographic coverage and coverage gap detection.",
        "Bottleneck detection and a transparently derived resilience score.",
        "Resilience optimization and recovery strategies across disruptions.",
        "Longitudinal analysis across scenarios and experiment runs.",
      ]}
    />
  );
}
