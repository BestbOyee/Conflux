import { Suspense } from "react";
import type { Metadata } from "next";
import { ExploreEnvironment } from "@/components/environments/ExploreEnvironment";
import {
  parseAcademyViewParam,
  parseExploreSectionParam,
} from "@/lib/navigation/environments";

export const metadata: Metadata = {
  title: "Explore",
  description:
    "Real-world satellite catalog and Digital Twin, orbital sustainability, Academy missions, and guided experiments.",
};

function EnvironmentLoading() {
  return (
    <div className="flex h-full items-center justify-center text-[11px] text-ink-faint" role="status">
      Loading Explore…
    </div>
  );
}

async function ExploreContent({
  searchParams,
}: {
  searchParams: Promise<{ section?: string | string[]; view?: string | string[] }>;
}) {
  const params = await searchParams;
  return (
    <ExploreEnvironment
      initialSection={parseExploreSectionParam(params.section)}
      initialAcademyView={parseAcademyViewParam(params.view)}
    />
  );
}

export default function ExplorePage({
  searchParams,
}: {
  searchParams: Promise<{ section?: string | string[]; view?: string | string[] }>;
}) {
  return (
    <Suspense fallback={<EnvironmentLoading />}>
      <ExploreContent searchParams={searchParams} />
    </Suspense>
  );
}
