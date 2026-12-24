/**
 * Fixed-column TLE parser for user imports and tests.
 *
 * Columns follow the traditional NORAD Two-Line Element set format (line
 * numbers, catalog number, epoch year/day, derivatives, B*, inclination,
 * RAAN, eccentricity without leading decimal, argument of perigee, mean
 * anomaly, mean motion, revolution number, checksum). TLE supports only
 * 5-digit numeric catalog numbers; GP objects above 99999 require OMM JSON.
 */

import type { GpElements, RawOmmRecord } from "@/types/realWorld";
import { parseIsoUtcToUnix } from "./GPParser";

const TLE_EPOCH_YEAR_CUTOFF = 57;

function tleChecksum(line: string): number {
  let sum = 0;
  for (let index = 0; index < 68; index += 1) {
    const char = line[index] ?? " ";
    if (char >= "0" && char <= "9") sum += Number(char);
    else if (char === "-") sum += 1;
  }
  return sum % 10;
}

function parseTleDecimalExponent(text: string): number {
  // Format: " 28098-4" or "-12345-4" or " 00000+0" or " 00000 0".
  const cleaned = text.padEnd(8, " ").slice(0, 8);
  const sign = cleaned[0] === "-" ? -1 : 1;
  const digits = cleaned.slice(1, 6).replace(/\s/g, "");
  const exponentSign = cleaned[6] === "-" ? -1 : 1;
  const exponentDigit = cleaned[7];
  if (digits.length === 0 || exponentDigit === undefined || !/^[0-9]+$/.test(digits) || !/[0-9]/.test(exponentDigit)) {
    return 0;
  }
  const mantissa = Number(`0.${digits}`);
  return sign * mantissa * 10 ** (exponentSign * Number(exponentDigit));
}

function parseTleEpochYearDay(yearTwoDigits: string, dayText: string): number {
  const yearTwo = Number(yearTwoDigits);
  if (!Number.isInteger(yearTwo) || yearTwo < 0 || yearTwo > 99) {
    throw new RangeError("TLE epoch year is invalid.");
  }
  const year = yearTwo >= TLE_EPOCH_YEAR_CUTOFF ? 1900 + yearTwo : 2000 + yearTwo;
  const dayOfYear = Number(dayText);
  if (!Number.isFinite(dayOfYear) || dayOfYear < 1 || dayOfYear >= 367) {
    throw new RangeError("TLE epoch day of year is invalid.");
  }
  const januaryFirst = Date.UTC(year, 0, 1) / 1_000;
  return januaryFirst + (dayOfYear - 1) * 86_400;
}

function epochUnixToIso(unixSeconds: number): string {
  return new Date(unixSeconds * 1_000).toISOString();
}

export interface ParsedTleRecord {
  elements: GpElements;
  raw: { tleLine1: string; tleLine2: string };
  warnings: string[];
}

export interface TleParseResult {
  records: ParsedTleRecord[];
  rejected: Array<{ raw: unknown; reason: string }>;
  warnings: string[];
}

/** Parse one strict 2-line TLE pair. */
export function parseTleLines(line1: string, line2: string): { ok: true; record: ParsedTleRecord } | { ok: false; reason: string } {
  try {
    const l1 = line1.replace(/\r/g, "");
    const l2 = line2.replace(/\r/g, "");
    if (l1.length < 69 || l2.length < 69) {
      return { ok: false, reason: "TLE lines must each contain at least 69 characters." };
    }
    if (!l1.startsWith("1 ") || !l2.startsWith("2 ")) {
      return { ok: false, reason: "TLE line numbers must be 1 and 2." };
    }
    const cat1 = l1.slice(2, 7).trim();
    const cat2 = l2.slice(2, 7).trim();
    if (!/^\d{1,5}$/.test(cat1) || !/^\d{1,5}$/.test(cat2) || Number(cat1) !== Number(cat2)) {
      return { ok: false, reason: "TLE catalog numbers are invalid or do not match." };
    }
    const norad = Number(cat1);
    if (norad <= 0) return { ok: false, reason: "TLE catalog number must be positive." };
    const checksum1 = Number(l1[68]);
    const checksum2 = Number(l2[68]);
    if (checksum1 !== tleChecksum(l1)) return { ok: false, reason: "TLE line 1 checksum mismatch." };
    if (checksum2 !== tleChecksum(l2)) return { ok: false, reason: "TLE line 2 checksum mismatch." };

    const epochUnixSeconds = parseTleEpochYearDay(l1.slice(18, 20), l1.slice(20, 32));
    const meanMotion = Number(l2.slice(52, 63).trim());
    const eccentricity = Number(`0.${l2.slice(26, 33).trim()}`);
    const inclination = Number(l2.slice(8, 16).trim());
    const raan = Number(l2.slice(17, 25).trim());
    const argPerigee = Number(l2.slice(34, 42).trim());
    const meanAnomaly = Number(l2.slice(43, 51).trim());
    if (!Number.isFinite(meanMotion) || meanMotion <= 0) return { ok: false, reason: "TLE mean motion is invalid." };
    if (!Number.isFinite(eccentricity) || eccentricity < 0 || eccentricity >= 1) {
      return { ok: false, reason: "TLE eccentricity is invalid." };
    }
    if (!Number.isFinite(inclination) || inclination < 0 || inclination > 180) {
      return { ok: false, reason: "TLE inclination is invalid." };
    }
    for (const value of [raan, argPerigee, meanAnomaly]) {
      if (!Number.isFinite(value)) return { ok: false, reason: "TLE angular element is invalid." };
    }
    const rawEpochIso = epochUnixToIso(epochUnixSeconds);
    const warnings: string[] = [];
    const classification = l1[7]?.trim() || null;
    const internationalDesignator = `${l1.slice(9, 11).trim()}-${l1.slice(11, 14).trim()}${l1.slice(14, 17).trim()}`;
    const bstar = parseTleDecimalExponent(l1.slice(53, 61));
    const meanMotionDot = Number(l1.slice(33, 43).trim());
    const objectName = `NORAD ${norad}`;
    warnings.push("Imported TLE has no object name; display name uses the catalog identifier.");
    if (l1[68] === undefined || l2[68] === undefined) warnings.push("TLE checksum columns were missing.");
    const elements: GpElements = {
      noradCatalogId: norad,
      objectName,
      internationalDesignator: internationalDesignator.length > 3 && /^\d{2}-\d+/.test(internationalDesignator) ? internationalDesignator : null,
      epochIso: rawEpochIso,
      epochUnixSeconds,
      meanMotionRevPerDay: meanMotion,
      eccentricity,
      inclinationDeg: inclination,
      raanDeg: raan,
      argumentOfPeriapsisDeg: argPerigee,
      meanAnomalyDeg: meanAnomaly,
      ephemerisType: 0,
      classificationType: classification,
      elementSetNumber: Number(l1.slice(64, 68).trim()) || null,
      revolutionAtEpoch: Number(l2.slice(63, 68).trim()) || null,
      bstar,
      meanMotionDot: Number.isFinite(meanMotionDot) ? meanMotionDot : null,
      meanMotionDdot: null,
      sourceFormat: "tle",
      tleLine1: l1.slice(0, 69),
      tleLine2: l2.slice(0, 69),
    };
    const raw: RawOmmRecord | { tleLine1: string; tleLine2: string } = {
      tleLine1: elements.tleLine1!,
      tleLine2: elements.tleLine2!,
    };
    return { ok: true, record: { elements, raw: raw as { tleLine1: string; tleLine2: string }, warnings } };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : "TLE parse error." };
  }
}

/** Parse a text block containing optional 3-line names and 2-line TLE pairs. */
export function parseTleText(text: string): TleParseResult {
  const lines = text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line.trim().length > 0 && !line.trimStart().startsWith("#"));
  const records: ParsedTleRecord[] = [];
  const rejected: Array<{ raw: unknown; reason: string }> = [];
  const warnings: string[] = [];
  let pendingName: string | null = null;
  let index = 0;
  while (index < lines.length) {
    const line = lines[index]!;
    if (!line.startsWith("1 ") && index + 1 < lines.length && lines[index + 1]!.startsWith("1 ")) {
      pendingName = line.trim();
      index += 1;
      continue;
    }
    if (line.startsWith("1 ") && index + 1 < lines.length && lines[index + 1]!.startsWith("2 ")) {
      const result = parseTleLines(line, lines[index + 1]!);
      if (result.ok) {
        if (pendingName !== null) {
          result.record.elements.objectName = pendingName;
          result.record.warnings = result.record.warnings.filter((warning) => !warning.includes("no object name"));
        }
        records.push(result.record);
        warnings.push(...result.record.warnings);
      } else {
        rejected.push({ raw: { line1: line, line2: lines[index + 1] }, reason: result.reason });
      }
      pendingName = null;
      index += 2;
      continue;
    }
    rejected.push({ raw: line, reason: "Line is not a recognisable TLE header or line 1." });
    pendingName = null;
    index += 1;
  }
  if (records.length === 0 && rejected.length === 0) {
    warnings.push("No TLE records found in the supplied text.");
  }
  return { records, rejected, warnings };
}

export { parseIsoUtcToUnix };
