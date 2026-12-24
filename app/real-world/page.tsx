import type { Metadata } from "next";
import { RealWorldWorkspace } from "@/components/real-world/RealWorldWorkspace";

export const metadata: Metadata = {
  title: "Real-World Space",
  description:
    "Explore real satellite orbital data from public GP catalogs, view SGP4-calculated positions and trajectories in 3D, search and filter a real catalog, inspect data provenance and freshness, predict geometric passes, compare real configurations with designs, explore orbital distributions, and run an isolated Digital Twin simulation with clearly labeled hypothetical assumptions.",
};

export default function RealWorldPage() {
  return <RealWorldWorkspace />;
}
