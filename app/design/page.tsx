import type { Metadata } from "next";
import { DesignLaboratory } from "@/components/design/DesignLaboratory";

export const metadata: Metadata = {
  title: "Engineering Design Laboratory",
  description:
    "Design custom satellite constellations and ground station infrastructure, set engineering objectives, constraints, and budgets, evaluate designs with the real simulation and disruption engines in isolation, run heuristic optimization, test resilience, complete design challenges, and compare saved reports.",
};

export default function DesignPage() {
  return <DesignLaboratory />;
}
