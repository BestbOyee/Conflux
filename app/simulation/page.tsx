import type { Metadata } from "next";
import { SimulationWorkspace } from "@/components/simulation/SimulationWorkspace";

export const metadata: Metadata = {
  title: "Simulation Workspace",
  description: "Interactive Earth, satellite constellation, ground stations, and live communication network with orbital propagation, visibility rules, network metrics, and infrastructure inspection.",
};

export default function SimulationPage() {
  return <SimulationWorkspace />;
}
