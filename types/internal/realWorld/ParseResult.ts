/**
 * Internal adapter parse-result contract. Kept separate from UI domain types so
 * adapters and the ingestion service share one shape without leaking source
 * response details into components.
 */

import type { GpElements } from "@/types/realWorld";

export interface ParseResultRecord {
  elements: GpElements;
  raw: unknown;
  warnings: string[];
}
