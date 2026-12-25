import type { Metadata } from "next";
import { EngineeringEnvironment } from "@/components/environments/EngineeringEnvironment";

export const metadata: Metadata = {
  title: "Engineering · Infrastructure Designer",
  description:
    "Design custom satellite constellations and ground station infrastructure, set objectives, constraints, and budgets, evaluate designs with the real engines in isolation, optimize, test resilience, and compare saved reports.",
};

export default function DesignPage() {
  return <EngineeringEnvironment initialTool="designer" />;
}
