import type { Metadata } from "next";
import { SimulationWorkspace } from "@/components/simulation/SimulationWorkspace";

export const metadata: Metadata = {
  title: "Simulation Workspace",
  description: "Interactive Earth and satellite constellation view with a controlled simulation clock, orbital propagation, and satellite inspector.",
};

export default function SimulationPage() {
  return <SimulationWorkspace />;
}
