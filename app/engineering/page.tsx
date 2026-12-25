import { Suspense } from "react";
import type { Metadata } from "next";
import { EngineeringEnvironment } from "@/components/environments/EngineeringEnvironment";
import { parseEngineeringToolParam } from "@/lib/navigation/environments";

export const metadata: Metadata = {
  title: "Engineering",
  description:
    "Design space infrastructure, plan missions and operations, and optimize constellations with shared simulation models.",
};

function EnvironmentLoading() {
  return (
    <div className="flex h-full items-center justify-center text-[11px] text-ink-faint" role="status">
      Loading Engineering…
    </div>
  );
}

async function EngineeringContent({
  searchParams,
}: {
  searchParams: Promise<{ tool?: string | string[] }>;
}) {
  const params = await searchParams;
  return <EngineeringEnvironment initialTool={parseEngineeringToolParam(params.tool)} />;
}

export default function EngineeringPage({
  searchParams,
}: {
  searchParams: Promise<{ tool?: string | string[] }>;
}) {
  return (
    <Suspense fallback={<EnvironmentLoading />}>
      <EngineeringContent searchParams={searchParams} />
    </Suspense>
  );
}
