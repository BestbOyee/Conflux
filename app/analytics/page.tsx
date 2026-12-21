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
      title="Analytics are scheduled for Phase 5"
      description="Live network metrics are available in the simulation workspace. Coverage, resilience, bottleneck analytics, and comparison charts are computed in Phase 5, so this section shows no placeholder values."
      items={[
        "Geographic coverage and coverage gap detection.",
        "Connected components, reachability, and active communication links.",
        "Bottleneck detection and a transparently derived resilience score.",
        "Before-and-after comparisons for disruption experiments.",
      ]}
    />
  );
}
