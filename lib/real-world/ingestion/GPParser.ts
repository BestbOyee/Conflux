/**
 * Parse CelesTrak / Space-Track GP OMM JSON records and TLE lines into the
 * common `GpElements` representation. Source-specific parsing lives here and
 * in `TLEParser`; no UI or store code parses raw external formats.
 */

import type { GpElements, RawOmmRecord } from "@/types/realWorld";

export function parseIsoUtcToUnix(epoch: string): number {
  if (typeof epoch !== "string" || epoch.trim().length === 0) {
    throw new RangeError("Epoch must be a non-empty ISO timestamp.");
  }
  const normalized = /[zZ]|[+-]\d{2}:?\d{2}$/.test(epoch.trim())
    ? epoch.trim()
    : `${epoch.trim()}Z`;
  const milliseconds = Date.parse(normalized);
  if (!Number.isFinite(milliseconds)) {
    throw new RangeError(`Invalid epoch timestamp "${epoch}".`);
  }
  return milliseconds / 1_000;
}

function parseNumberLike(value: unknown, field: string): number | null {
  void field;
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const trimmed = String(value).trim();
  if (trimmed.length === 0) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

export interface ParsedGpRecord {
  elements: GpElements;
  raw: RawOmmRecord;
  warnings: string[];
}

export type GpParseResult =
  | { ok: true; records: ParsedGpRecord[]; warnings: string[] }
  | { ok: false; records: []; reason: string };

/** Parse one CelesTrak / Space-Track OMM JSON object. */
export function parseOmmJsonRecord(value: unknown): { ok: true; record: ParsedGpRecord } | { ok: false; reason: string } {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { ok: false, reason: "GP record must be a JSON object." };
  }
  const raw = value as RawOmmRecord;
  const warnings: string[] = [];

  const norad = parseNumberLike(raw.NORAD_CAT_ID, "NORAD_CAT_ID");
  if (norad === null || !Number.isInteger(norad) || norad <= 0) {
    return { ok: false, reason: "Missing or invalid NORAD_CAT_ID." };
  }
  const epochText = typeof raw.EPOCH === "string" ? raw.EPOCH.trim() : "";
  if (epochText.length === 0) {
    return { ok: false, reason: "Missing EPOCH." };
  }
  let epochUnixSeconds: number;
  try {
    epochUnixSeconds = parseIsoUtcToUnix(epochText);
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : "Invalid EPOCH." };
  }
  const meanMotion = parseNumberLike(raw.MEAN_MOTION, "MEAN_MOTION");
  if (meanMotion === null || meanMotion <= 0) {
    return { ok: false, reason: "Missing or invalid MEAN_MOTION." };
  }
  const eccentricity = parseNumberLike(raw.ECCENTRICITY, "ECCENTRICITY");
  if (eccentricity === null || eccentricity < 0 || eccentricity >= 1) {
    return { ok: false, reason: "ECCENTRICITY must be in [0, 1)." };
  }
  const inclination = parseNumberLike(raw.INCLINATION, "INCLINATION");
  if (inclination === null || inclination < 0 || inclination > 180) {
    return { ok: false, reason: "INCLINATION must be in [0, 180] degrees." };
  }
  const raan = parseNumberLike(raw.RA_OF_ASC_NODE, "RA_OF_ASC_NODE");
  if (raan === null) return { ok: false, reason: "Missing or invalid RA_OF_ASC_NODE." };
  const argPerigee = parseNumberLike(raw.ARG_OF_PERICENTER, "ARG_OF_PERICENTER");
  if (argPerigee === null) return { ok: false, reason: "Missing or invalid ARG_OF_PERICENTER." };
  const meanAnomaly = parseNumberLike(raw.MEAN_ANOMALY, "MEAN_ANOMALY");
  if (meanAnomaly === null) return { ok: false, reason: "Missing or invalid MEAN_ANOMALY." };

  const nameRaw = typeof raw.OBJECT_NAME === "string" ? raw.OBJECT_NAME.trim() : "";
  let objectName = nameRaw;
  if (objectName.length === 0) {
    objectName = `UNNAMED ${norad}`;
    warnings.push("OBJECT_NAME was missing; display name uses the catalog identifier.");
  }
  const objectId = typeof raw.OBJECT_ID === "string" && raw.OBJECT_ID.trim().length > 0 ? raw.OBJECT_ID.trim() : null;
  if (objectId === null) warnings.push("OBJECT_ID (international designator) is missing.");

  const ephemerisType = parseNumberLike(raw.EPHEMERIS_TYPE, "EPHEMERIS_TYPE");
  if (ephemerisType !== null && ephemerisType !== 0) {
    warnings.push(`EPHEMERIS_TYPE ${ephemerisType} is not SGP4 (0); propagation may not apply.`);
  }
  const classification =
    typeof raw.CLASSIFICATION_TYPE === "string" && raw.CLASSIFICATION_TYPE.trim().length > 0
      ? raw.CLASSIFICATION_TYPE.trim()
      : null;

  const elements: GpElements = {
    noradCatalogId: norad,
    objectName,
    internationalDesignator: objectId,
    epochIso: epochText,
    epochUnixSeconds,
    meanMotionRevPerDay: meanMotion,
    eccentricity,
    inclinationDeg: inclination,
    raanDeg: raan,
    argumentOfPeriapsisDeg: argPerigee,
    meanAnomalyDeg: meanAnomaly,
    ephemerisType,
    classificationType: classification,
    elementSetNumber: parseNumberLike(raw.ELEMENT_SET_NO, "ELEMENT_SET_NO"),
    revolutionAtEpoch: parseNumberLike(raw.REV_AT_EPOCH, "REV_AT_EPOCH"),
    bstar: parseNumberLike(raw.BSTAR, "BSTAR"),
    meanMotionDot: parseNumberLike(raw.MEAN_MOTION_DOT, "MEAN_MOTION_DOT"),
    meanMotionDdot: parseNumberLike(raw.MEAN_MOTION_DDOT, "MEAN_MOTION_DDOT"),
    sourceFormat: "omm-json",
  };
  return { ok: true, record: { elements, raw, warnings } };
}

/**
 * Parse a CelesTrak / Space-Track GP JSON payload. The payload can be an array
 * of OMM objects or one object. Malformed records are reported individually
 * instead of crashing the whole ingestion.
 */
export function parseGpJsonPayload(value: unknown, sourceLabel = "GP JSON"): GpParseResult {
  const list = Array.isArray(value) ? value : value !== null && typeof value === "object" ? [value] : null;
  if (list === null) {
    return { ok: false, records: [], reason: `${sourceLabel} payload must be a JSON array or object.` };
  }
  if (list.length === 0) {
    return { ok: false, records: [], reason: `${sourceLabel} payload is empty.` };
  }
  const records: ParsedGpRecord[] = [];
  const warnings: string[] = [];
  let rejectedCount = 0;
  for (const item of list) {
    const parsed = parseOmmJsonRecord(item);
    if (parsed.ok) {
      records.push(parsed.record);
      warnings.push(...parsed.record.warnings);
    } else {
      rejectedCount += 1;
      warnings.push(`Rejected record: ${parsed.reason}`);
    }
  }
  if (records.length === 0) {
    return {
      ok: false,
      records: [],
      reason: `${sourceLabel} contained no valid GP records.${rejectedCount > 0 ? ` ${rejectedCount} record(s) rejected.` : ""}`,
    };
  }
  return { ok: true, records, warnings };
}

/** Parse a JSON string into parsed GP records with explicit validation errors. */
export function parseGpJsonText(text: string, sourceLabel = "GP JSON"): GpParseResult {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, records: [], reason: `${sourceLabel} response is not valid JSON.` };
  }
  return parseGpJsonPayload(value, sourceLabel);
}
