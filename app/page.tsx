import type { Metadata } from "next";
import { LandingPage } from "@/components/landing/LandingPage";

export const metadata: Metadata = {
  title: "CONFLUX — Space Infrastructure Systems Lab",
  description:
    "CONFLUX is a deterministic simulation and engineering platform for satellite constellations, ground stations, communication networks, and orbital sustainability.",
};

export default function HomePage() {
  return <LandingPage />;
}
