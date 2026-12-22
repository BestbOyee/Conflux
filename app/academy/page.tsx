import type { Metadata } from "next";
import { AcademyCatalog } from "@/components/tutorial/AcademyCatalog";

export const metadata: Metadata = {
  title: "CONFLUX Academy",
  description:
    "Five interactive guided tutorial missions that teach the real CONFLUX simulation, disruption, resilience analysis, and optimization workflows.",
};

export default function AcademyPage() {
  return <AcademyCatalog />;
}
