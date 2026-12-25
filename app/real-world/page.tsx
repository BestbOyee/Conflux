import type { Metadata } from "next";
import { ExploreEnvironment } from "@/components/environments/ExploreEnvironment";

export const metadata: Metadata = {
  title: "Explore · Real-World Space",
  description:
    "Explore real satellite orbital data from public GP catalogs, SGP4-calculated positions, pass predictions, data provenance, and an isolated Digital Twin simulation with clearly labeled hypothetical assumptions.",
};

export default function RealWorldPage() {
  return <ExploreEnvironment initialSection="real-world" />;
}
