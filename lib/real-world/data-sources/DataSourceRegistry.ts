/**
 * Registry of external/offline data source adapters and source metadata.
 * Client code uses only the metadata; server code creates adapters.
 */

import type { CatalogGroupId, CatalogSourceInfo, RealWorldDataSourceId } from "@/types/realWorld";
import type { DataSourceAdapter } from "./DataSourceAdapter";
import { CelesTrakAdapter, CELESTRAK_SOURCE_INFO } from "./CelesTrakAdapter";
import { SpaceTrackAdapter, SPACETRACK_SOURCE_INFO } from "./SpaceTrackAdapter";
import { BundledSnapshotAdapter, BUNDLED_SNAPSHOT_SOURCE_INFO } from "./BundledSnapshotAdapter";

export const DATA_SOURCE_INFO: Record<RealWorldDataSourceId, CatalogSourceInfo> = {
  celestrak: CELESTRAK_SOURCE_INFO,
  spacetrack: SPACETRACK_SOURCE_INFO,
  "bundled-snapshot": BUNDLED_SNAPSHOT_SOURCE_INFO,
  "tle-import": {
    id: "tle-import",
    name: "User-imported TLE",
    url: "local://tle-import",
    usageNote: "TLE text imported locally by the user; no external request is made.",
    provides: "Two-line element sets provided by the user (2LE or 3LE text).",
    limitations: [
      "TLE supports only 5-digit numeric NORAD catalog numbers.",
      "The user is responsible for the accuracy and provenance of imported elements.",
      "Imported elements do not describe operational status, capacity or power.",
    ],
    retrievalMethod: "Local text parse using fixed-column TLE fields and checksum validation.",
  },
};

export interface AdapterFactoryOptions {
  noradIds?: readonly number[];
  group?: CatalogGroupId;
  spaceTrackCredentials?: { username: string; password: string };
}

export function createDataSourceAdapter(
  sourceId: RealWorldDataSourceId,
  options: AdapterFactoryOptions = {},
): DataSourceAdapter | null {
  switch (sourceId) {
    case "celestrak":
      return new CelesTrakAdapter({ noradIds: options.noradIds, group: options.group });
    case "spacetrack":
      return new SpaceTrackAdapter({ noradIds: options.noradIds });
    case "bundled-snapshot":
      return new BundledSnapshotAdapter();
    case "tle-import":
    default:
      return null;
  }
}

export function isNetworkDataSource(sourceId: RealWorldDataSourceId): boolean {
  return sourceId === "celestrak" || sourceId === "spacetrack";
}
