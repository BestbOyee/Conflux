import type { Metadata } from "next";
import { IntelligenceWorkspace } from "@/components/intelligence/IntelligenceWorkspace";

export const metadata: Metadata = {
  title: "Infrastructure Intelligence",
  description:
    "Dependency analysis, critical infrastructure identification, vulnerability assessment, stress testing, failure propagation, network topology, and explainable recommendations for the simulated space infrastructure.",
};

export default function IntelligencePage() {
  return <IntelligenceWorkspace />;
}
