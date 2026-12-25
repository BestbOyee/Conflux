import { Suspense } from "react";
import type { Metadata } from "next";
import { IntelligenceEnvironment } from "@/components/environments/IntelligenceEnvironment";
import { parseIntelligenceSectionParam } from "@/lib/navigation/environments";

export const metadata: Metadata = {
  title: "Intelligence",
  description:
    "System analysis, resilience and risk, and autonomous systems connected to the live simulated infrastructure.",
};

function EnvironmentLoading() {
  return (
    <div className="flex h-full items-center justify-center text-[11px] text-ink-faint" role="status">
      Loading Intelligence…
    </div>
  );
}

async function IntelligenceContent({
  searchParams,
}: {
  searchParams: Promise<{ section?: string | string[] }>;
}) {
  const params = await searchParams;
  return <IntelligenceEnvironment initialSection={parseIntelligenceSectionParam(params.section)} />;
}

export default function IntelligencePage({
  searchParams,
}: {
  searchParams: Promise<{ section?: string | string[] }>;
}) {
  return (
    <Suspense fallback={<EnvironmentLoading />}>
      <IntelligenceContent searchParams={searchParams} />
    </Suspense>
  );
}
