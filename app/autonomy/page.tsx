import type { Metadata } from "next";
import { IntelligenceEnvironment } from "@/components/environments/IntelligenceEnvironment";

export const metadata: Metadata = {
  title: "Intelligence · Autonomous Systems",
  description:
    "Deterministic multi-agent coordination, mission control, decision policies, human authorization, and decision history connected to the simulated infrastructure.",
};

export default function AutonomyPage() {
  return <IntelligenceEnvironment initialSection="autonomy" />;
}
