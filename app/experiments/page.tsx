import type { Metadata } from "next";
import { ExperimentCatalog } from "@/components/experiments/ExperimentCatalog";

export const metadata: Metadata = {
  title: "Scenario Lab",
  description:
    "Guided disruption and resilience experiments, including Design a Resilient Constellation.",
};

export default function ExperimentsPage() {
  return <ExperimentCatalog />;
}
