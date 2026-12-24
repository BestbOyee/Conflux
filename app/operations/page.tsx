import type { Metadata } from "next";
import { OperationsWorkspace } from "@/components/operations/OperationsWorkspace";

export const metadata: Metadata = {
  title: "Operations Control",
  description:
    "Operate space infrastructure over simulated time: plan missions, schedule operational events, manage satellites and ground stations, plan maintenance, allocate priority communication resources, test interventions, read analytics, and complete operational challenges.",
};

export default function OperationsPage() {
  return <OperationsWorkspace />;
}
