import type { Metadata } from "next";
import { FlaskConical } from "lucide-react";
import { ModuleNotice } from "@/components/layout/ModuleNotice";

export const metadata: Metadata = {
  title: "Scenario Lab",
  description: "Predefined experiments and disruptions. Scheduled for Phase 5.",
};

export default function ExperimentsPage() {
  return (
    <ModuleNotice
      icon={FlaskConical}
      eyebrow="Scenario Lab"
      phase="Phase 5"
      title="Experiments are scheduled for Phase 5"
      description="The Scenario Lab needs the visibility, network, and failure engines before it can run experiments. Phase 2 adds orbital mechanics, a simulation engine, and a demonstration constellation in the workspace, but not the experiment scenarios yet."
      items={[
        "Experiment 01 — The Broken Constellation: disable satellites and measure the network consequence.",
        "Experiment 02 — The Coverage Challenge: design a constellation under a satellite budget.",
        "Experiment 03 — The Communication Blackout: disable ground stations and evaluate alternatives.",
        "A shared scenario registry with explicit seeds, instructions, and measurable results.",
      ]}
    />
  );
}
