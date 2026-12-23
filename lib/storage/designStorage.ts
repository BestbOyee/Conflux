/**
 * Engineering design and saved-report persistence (Phase 9).
 *
 * Stored format (key `conflux.designs.v1`) is a versioned JSON envelope:
 *   { "version": 1, "designs": EngineeringDesign[], "reports": SavedDesignReport[] }
 *
 * Corrupt, foreign, or partial data is treated as an empty collection.
 * Writes report success through booleans; storage failures never throw.
 */

import type { EngineeringDesign, SavedDesignReport } from "@/types/design";
import {
  createDefaultStorageAdapter,
  type StorageAdapter,
} from "@/lib/storage/storageAdapter";

export const DESIGN_STORAGE_KEY = "conflux.designs.v1";
const DESIGN_SCHEMA_VERSION = 1;

interface DesignEnvelope {
  version: number;
  designs: EngineeringDesign[];
  reports: SavedDesignReport[];
}

export interface DesignStorage {
  listDesigns(): EngineeringDesign[];
  getDesign(id: string): EngineeringDesign | null;
  saveDesign(design: EngineeringDesign): boolean;
  removeDesign(id: string): boolean;
  listReports(): SavedDesignReport[];
  saveReport(saved: SavedDesignReport): boolean;
  removeReport(id: string): boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isEngineeringDesign(value: unknown): value is EngineeringDesign {
  if (!isRecord(value)) return false;
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.id !== "string" || candidate.id.trim().length === 0) return false;
  if (typeof candidate.name !== "string") return false;
  if (typeof candidate.createdAtIso !== "string") return false;
  if (typeof candidate.updatedAtIso !== "string") return false;
  if (typeof candidate.epochUnixSeconds !== "number" || !Number.isFinite(candidate.epochUnixSeconds)) {
    return false;
  }
  if (!Array.isArray(candidate.satellites) || !Array.isArray(candidate.groundStations)) return false;
  for (const satellite of candidate.satellites) {
    if (!isRecord(satellite)) return false;
    if (typeof satellite.id !== "string" || typeof satellite.name !== "string") return false;
    if (!isRecord(satellite.orbit)) return false;
    if (
      typeof satellite.orbit.semiMajorAxisMeters !== "number" ||
      typeof satellite.orbit.eccentricity !== "number" ||
      typeof satellite.orbit.inclinationRad !== "number" ||
      typeof satellite.orbit.raanRad !== "number" ||
      typeof satellite.orbit.meanAnomalyAtEpochRad !== "number"
    ) {
      return false;
    }
  }
  for (const station of candidate.groundStations) {
    if (!isRecord(station)) return false;
    if (typeof station.id !== "string" || typeof station.name !== "string") return false;
    if (
      typeof station.latitudeRad !== "number" ||
      typeof station.longitudeRad !== "number" ||
      typeof station.minimumElevationRad !== "number" ||
      typeof station.communicationCapacityMbps !== "number"
    ) {
      return false;
    }
  }
  if (!isRecord(candidate.budget) || typeof candidate.budget.totalBudget !== "number") return false;
  if (!isRecord(candidate.constraints)) return false;
  if (!isRecord(candidate.objectives) || !isRecord(candidate.objectives.weights)) return false;
  if (!Array.isArray(candidate.objectives.targetRegions)) return false;
  if (!Array.isArray(candidate.disruptions)) return false;
  if (!isRecord(candidate.evaluation)) return false;
  if (!Array.isArray(candidate.evaluation.evaluationTimesSeconds)) return false;
  if (!isRecord(candidate.evaluation.resilienceWeights)) return false;
  return true;
}

function isSavedDesignReport(value: unknown): value is SavedDesignReport {
  if (!isRecord(value)) return false;
  if (typeof value.id !== "string" || value.id.trim().length === 0) return false;
  if (typeof value.designId !== "string" || typeof value.designName !== "string") return false;
  if (typeof value.createdAtIso !== "string") return false;
  const report = value.report;
  if (!isRecord(report)) return false;
  if (report.schemaVersion !== 1 || typeof report.fingerprint !== "string") return false;
  if (!isRecord(report.cost) || typeof report.cost.totalCost !== "number") return false;
  return Array.isArray(report.constraintChecks) && Array.isArray(report.disruptions);
}

function readEnvelope(adapter: StorageAdapter): DesignEnvelope {
  const raw = adapter.getItem(DESIGN_STORAGE_KEY);
  if (raw === null) {
    return { version: DESIGN_SCHEMA_VERSION, designs: [], reports: [] };
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) {
      return { version: DESIGN_SCHEMA_VERSION, designs: [], reports: [] };
    }
    const envelope = parsed as Partial<DesignEnvelope>;
    if (envelope.version !== DESIGN_SCHEMA_VERSION) {
      return { version: DESIGN_SCHEMA_VERSION, designs: [], reports: [] };
    }
    const designs = Array.isArray(envelope.designs)
      ? envelope.designs.filter(isEngineeringDesign)
      : [];
    const reports = Array.isArray(envelope.reports)
      ? envelope.reports.filter(isSavedDesignReport)
      : [];
    return { version: DESIGN_SCHEMA_VERSION, designs, reports };
  } catch {
    return { version: DESIGN_SCHEMA_VERSION, designs: [], reports: [] };
  }
}

function writeEnvelope(
  adapter: StorageAdapter,
  designs: EngineeringDesign[],
  reports: SavedDesignReport[],
): boolean {
  const envelope: DesignEnvelope = {
    version: DESIGN_SCHEMA_VERSION,
    designs,
    reports,
  };
  return adapter.setItem(DESIGN_STORAGE_KEY, JSON.stringify(envelope));
}

export function createDesignStorage(adapter: StorageAdapter): DesignStorage {
  return {
    listDesigns() {
      return readEnvelope(adapter).designs;
    },
    getDesign(id) {
      return readEnvelope(adapter).designs.find((design) => design.id === id) ?? null;
    },
    saveDesign(design) {
      if (!isEngineeringDesign(design)) return false;
      const envelope = readEnvelope(adapter);
      const existingIndex = envelope.designs.findIndex((entry) => entry.id === design.id);
      if (existingIndex >= 0) {
        envelope.designs[existingIndex] = design;
      } else {
        envelope.designs.push(design);
      }
      return writeEnvelope(adapter, envelope.designs, envelope.reports);
    },
    removeDesign(id) {
      const envelope = readEnvelope(adapter);
      const remainingDesigns = envelope.designs.filter((entry) => entry.id !== id);
      const remainingReports = envelope.reports.filter((entry) => entry.designId !== id);
      if (remainingDesigns.length === envelope.designs.length) {
        return true;
      }
      return writeEnvelope(adapter, remainingDesigns, remainingReports);
    },
    listReports() {
      return readEnvelope(adapter).reports;
    },
    saveReport(saved) {
      if (!isSavedDesignReport(saved)) return false;
      const envelope = readEnvelope(adapter);
      const existingIndex = envelope.reports.findIndex((entry) => entry.id === saved.id);
      if (existingIndex >= 0) {
        envelope.reports[existingIndex] = saved;
      } else {
        envelope.reports.push(saved);
      }
      return writeEnvelope(adapter, envelope.designs, envelope.reports);
    },
    removeReport(id) {
      const envelope = readEnvelope(adapter);
      const remaining = envelope.reports.filter((entry) => entry.id !== id);
      if (remaining.length === envelope.reports.length) {
        return true;
      }
      return writeEnvelope(adapter, envelope.designs, remaining);
    },
  };
}

/** Application-wide design storage. Falls back to memory when storage is unavailable. */
export const designStorage: DesignStorage = createDesignStorage(createDefaultStorageAdapter());
