import type { Metadata } from "next";
import { ExploreEnvironment } from "@/components/environments/ExploreEnvironment";

export const metadata: Metadata = {
  title: "Explore · Space Sustainability",
  description:
    "Explore Earth's orbital environment with real and clearly labeled hypothetical objects, orbital density, geometric conjunction screening, isolated avoidance maneuvers, debris experiments, and long-term sustainability models.",
};

export default function SustainabilityPage() {
  return <ExploreEnvironment initialSection="sustainability" />;
}
