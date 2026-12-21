import type { Metadata } from "next";
import { FlaskConical } from "lucide-react";
import { ModuleNotice } from "@/components/layout/ModuleNotice";

export const metadata: Metadata = {
  title: "Scenario Lab",
  description: "Predefined disruption experiments available in the simulation workspace.",
};

export default function ExperimentsPage() {
  return (
    <ModuleNotice
      icon={FlaskConical}
      eyebrow="Scenario Lab"
      phase="Phase 4"
      title="Disruption experiments run in the workspace"
      description="Three guided disruption experiments are registered in the scenario system and run with the same event engine as the main workspace. Open the workspace, choose an experiment from the scenario selector, and use the Experiment guide and Disruption controls to run it. Outcomes are calculated by the simulation, not scripted."
      items={[
        "Experiment A — The Missing Satellite: disable a satellite and trace redundancy and lost paths.",
        "Experiment B — The Ground Network Blackout: disable ground stations and identify satellites that lose ground access.",
        "Experiment C — The Capacity Crisis: increase demand, find overloaded resources, and measure unserved demand.",
        "Each experiment includes initial conditions, an objective, completion criteria, and the concepts it demonstrates.",
      ]}
    />
  );
}
