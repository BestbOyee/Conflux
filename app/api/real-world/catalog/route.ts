/**
 * Server-side catalog endpoint for Real-World Space.
 *
 * - Runs only on the server (Node runtime); optional Space-Track credentials
 *   come from server environment variables and are never returned to clients.
 * - Keeps a memory cache per source for one CelesTrak update window (~2 h).
 * - Returns cached data, fresh network data or the clearly labeled bundled
 *   offline snapshot with degraded status. Ordinary source failures return a
 *   usable 200 payload; only invalid requests return 4xx.
 */

import { NextResponse, type NextRequest } from "next/server";
import { MemoryCatalogCache } from "@/lib/real-world/ingestion/CatalogCache";
import { loadRealWorldCatalog } from "@/lib/real-world/ingestion/DataIngestionService";

type AllowedSource = "celestrak" | "spacetrack" | "bundled-snapshot";

const ALLOWED_SOURCES: readonly AllowedSource[] = ["celestrak", "spacetrack", "bundled-snapshot"];

// Module-scoped caches persist across requests in a warm server process.
const serverCaches: Record<AllowedSource, MemoryCatalogCache> = {
  celestrak: new MemoryCatalogCache(),
  spacetrack: new MemoryCatalogCache(),
  "bundled-snapshot": new MemoryCatalogCache(),
};

function isAllowedSource(value: string | null): value is AllowedSource {
  return value !== null && (ALLOWED_SOURCES as readonly string[]).includes(value);
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const params = request.nextUrl.searchParams;
  const sourceParam = params.get("source");
  if (sourceParam !== null && !isAllowedSource(sourceParam)) {
    return NextResponse.json(
      { error: "Unsupported data source. Use celestrak, spacetrack or bundled-snapshot." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
  const sourceId: AllowedSource = isAllowedSource(sourceParam) ? sourceParam : "celestrak";
  const forceRefresh = params.get("refresh") === "1";

  const credentials =
    sourceId === "spacetrack"
      ? {
          username: process.env.SPACETRACK_USERNAME ?? "",
          password: process.env.SPACETRACK_PASSWORD ?? "",
        }
      : undefined;

  try {
    const result = await loadRealWorldCatalog({
      sourceId,
      cache: serverCaches[sourceId],
      forceRefresh,
      spaceTrackCredentials: credentials,
    });
    return NextResponse.json(result, {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
        "X-Conflux-Real-World-Delivery": result.delivery,
      },
    });
  } catch (error) {
    // Credentials and raw request details are not included in the response.
    return NextResponse.json(
      {
        error: "Real-world catalog request could not be completed.",
        detail: error instanceof Error ? error.message : "Unknown server error.",
      },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
