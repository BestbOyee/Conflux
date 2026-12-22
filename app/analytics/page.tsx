import type { Metadata } from "next";
import { ResilienceWorkspace } from "@/components/analytics/ResilienceWorkspace";

export const metadata: Metadata = {
  title: "Analytics",
  description:
    "Resilience analysis, bottleneck detection, network optimization, scenario comparison, and multi-time evaluation.",
};

export default function AnalyticsPage() {
  return <ResilienceWorkspace />;
}
