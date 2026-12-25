import type { Metadata } from "next";
import { ExploreEnvironment } from "@/components/environments/ExploreEnvironment";

export const metadata: Metadata = {
  title: "Explore · CONFLUX Academy",
  description:
    "Six interactive guided tutorial missions that teach the real CONFLUX simulation, disruption, resilience analysis, operations, and optimization workflows.",
};

export default function AcademyPage() {
  return <ExploreEnvironment initialSection="academy" initialAcademyView="academy" />;
}
