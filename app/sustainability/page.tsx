import type { Metadata } from "next";
import { SustainabilityWorkspace } from "@/components/sustainability/SustainabilityWorkspace";

export const metadata: Metadata = {
  title: "Space Sustainability",
  description:
    "Explore Earth's orbital environment with real catalog objects and clearly labeled hypothetical objects, calculate orbital density, run deterministic geometric conjunction screening with SGP4 and two-body propagation, evaluate isolated avoidance maneuvers, generate seeded hypothetical debris, and model long-term orbital sustainability scenarios and mitigation tradeoffs.",
};

export default function SustainabilityPage() {
  return <SustainabilityWorkspace />;
}
