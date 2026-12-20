import { redirect } from "next/navigation";

/** The simulation workspace is the primary view; the root route forwards to it. */
export default function HomePage() {
  redirect("/simulation");
}
