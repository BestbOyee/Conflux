import type { Metadata } from "next";
import { EngineeringEnvironment } from "@/components/environments/EngineeringEnvironment";

export const metadata: Metadata = {
  title: "Engineering · Mission and Operations Planner",
  description:
    "Operate space infrastructure over simulated time: plan missions, schedule operational events, manage assets, plan maintenance, allocate communication resources, and complete operational challenges.",
};

export default function OperationsPage() {
  return <EngineeringEnvironment initialTool="planner" />;
}
