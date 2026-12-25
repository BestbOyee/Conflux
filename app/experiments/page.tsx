import type { Metadata } from "next";
import { ExploreEnvironment } from "@/components/environments/ExploreEnvironment";

export const metadata: Metadata = {
  title: "Explore · Experiments",
  description:
    "Guided disruption and resilience experiments, including Design a Resilient Constellation.",
};

export default function ExperimentsPage() {
  return <ExploreEnvironment initialSection="academy" initialAcademyView="experiments" />;
}
