/**
 * Engineering Design Laboratory state (Phase 9).
 *
 * The store manages:
 * - saved designs and saved evaluation reports (via lib/storage/designStorage),
 * - the current working draft (edits never touch saved designs until Save),
 * - the latest evaluation report for the draft,
 * - challenge completion state derived from actual evaluation reports,
 * - a proposed optimizer result that is applied only by explicit user action.
 *
 * It never touches the active simulation store. Evaluation runs in isolated
 * engines (see workers/designEvaluation.worker.ts).
 */

import { create } from "zustand";
import { designStorage } from "@/lib/storage/designStorage";
import {
  cloneDesign,
  createBlankDesign,
  createDesignFromScenario,
  designFingerprint,
  designToConfiguration,
  duplicateEngineeringDesign,
  nowIso,
  uniqueDesignId,
  uniqueId,
  withConfiguration,
} from "@/lib/simulation/design/designConfig";
import {
  createChallengeInitialDesign,
  getDesignChallenge,
} from "@/lib/simulation/design/designChallenges";
import { createGlobalGroundNetworkScenario } from "@/lib/scenarios/globalGroundNetwork";
import type {
  DesignChallengeEvaluation,
  DesignChallengeId,
  DesignEvaluationReport,
  DesignOptimizationResult,
  EngineeringDesign,
  SavedDesignReport,
} from "@/types/design";
import type { ScenarioDefinition } from "@/types/scenarios";

function cloneReport(report: DesignEvaluationReport): DesignEvaluationReport {
  return JSON.parse(JSON.stringify(report)) as DesignEvaluationReport;
}

function latestReportMatching(
  reports: readonly SavedDesignReport[],
  designId: string,
  fingerprint: string,
): SavedDesignReport | null {
  return (
    [...reports]
      .filter((entry) => entry.designId === designId && entry.report.fingerprint === fingerprint)
      .sort((left, right) => right.createdAtIso.localeCompare(left.createdAtIso))[0] ?? null
  );
}

function challengeEvaluationFor(
  design: EngineeringDesign | null,
  report: DesignEvaluationReport | null,
): DesignChallengeEvaluation | null {
  if (design === null || report === null || design.challengeId === null) return null;
  if (report.designId !== design.id) return null;
  if (report.fingerprint !== designFingerprint(design)) return null;
  return getDesignChallenge(design.challengeId).evaluate(report);
}

export interface DesignStore {
  designs: EngineeringDesign[];
  reports: SavedDesignReport[];
  currentDesign: EngineeringDesign | null;
  /** Fingerprint of the saved version of currentDesign; null when unsaved. */
  savedFingerprint: string | null;
  evaluationReport: DesignEvaluationReport | null;
  challengeEvaluations: Partial<Record<DesignChallengeId, DesignChallengeEvaluation>>;
  proposedOptimization: DesignOptimizationResult | null;

  /** Reload saved designs and reports from the storage adapter. */
  refresh(): void;
  startFromBaseline(): EngineeringDesign;
  startFromScenario(scenario: ScenarioDefinition): EngineeringDesign;
  startBlank(): EngineeringDesign;
  startChallenge(challengeId: DesignChallengeId): EngineeringDesign;
  openDesign(id: string): boolean;
  updateCurrentDesign(updater: (design: EngineeringDesign) => EngineeringDesign): void;
  setCurrentDesignMetadata(patch: { name?: string; description?: string }): void;
  saveCurrentDesign(): boolean;
  duplicateCurrentDesign(): EngineeringDesign | null;
  deleteDesign(id: string): boolean;
  revertToSaved(): boolean;
  resetToBaseline(): boolean;
  setEvaluationReport(report: DesignEvaluationReport): void;
  saveEvaluationReport(): SavedDesignReport | null;
  removeSavedReport(id: string): boolean;
  setProposedOptimization(result: DesignOptimizationResult | null): void;
  acceptOptimizationProposal(): boolean;
  rejectOptimizationProposal(): void;
}

function nextDesignId(existing: readonly EngineeringDesign[], current: EngineeringDesign | null): string {
  const ids = existing.map((design) => design.id);
  if (current !== null) ids.push(current.id);
  return uniqueDesignId(ids);
}

export const useDesignStore = create<DesignStore>()((set, get) => ({
  designs: [],
  reports: [],
  currentDesign: null,
  savedFingerprint: null,
  evaluationReport: null,
  challengeEvaluations: {},
  proposedOptimization: null,

  refresh() {
    set({
      designs: designStorage.listDesigns(),
      reports: designStorage.listReports(),
    });
  },

  startFromBaseline() {
    const scenario = createGlobalGroundNetworkScenario();
    return get().startFromScenario(scenario);
  },

  startFromScenario(scenario) {
    const state = get();
    const id = nextDesignId(state.designs, state.currentDesign);
    const timestamp = nowIso();
    const design = createDesignFromScenario(scenario, {
      id,
      name: `${scenario.name} — design`,
      createdAtIso: timestamp,
      updatedAtIso: timestamp,
    });
    set({
      currentDesign: design,
      savedFingerprint: null,
      evaluationReport: null,
      proposedOptimization: null,
    });
    return design;
  },

  startBlank() {
    const state = get();
    const id = nextDesignId(state.designs, state.currentDesign);
    const timestamp = nowIso();
    const design = createBlankDesign({
      id,
      name: "Untitled Design",
      createdAtIso: timestamp,
      updatedAtIso: timestamp,
    });
    set({
      currentDesign: design,
      savedFingerprint: null,
      evaluationReport: null,
      proposedOptimization: null,
    });
    return design;
  },

  startChallenge(challengeId) {
    const initial = createChallengeInitialDesign(challengeId);
    const state = get();
    const existingIds = new Set<string>(state.designs.map((design) => design.id));
    if (state.currentDesign !== null) existingIds.add(state.currentDesign.id);
    const id = uniqueId(initial.id, existingIds);
    const timestamp = nowIso();
    const design = cloneDesign({
      ...initial,
      id,
      createdAtIso: timestamp,
      updatedAtIso: timestamp,
    });
    set({
      currentDesign: design,
      savedFingerprint: null,
      evaluationReport: null,
      proposedOptimization: null,
    });
    return design;
  },

  openDesign(id) {
    const state = get();
    const found = designStorage.getDesign(id) ?? state.designs.find((design) => design.id === id) ?? null;
    if (found === null) return false;
    const draft = cloneDesign(found);
    const fingerprint = designFingerprint(draft);
    const reports = designStorage.listReports();
    const savedReport = latestReportMatching(reports, draft.id, fingerprint);
    const evaluationReport = savedReport !== null ? cloneReport(savedReport.report) : null;
    const challengeEvaluation = challengeEvaluationFor(draft, evaluationReport);
    set((current) => ({
      designs: designStorage.listDesigns(),
      reports,
      currentDesign: draft,
      savedFingerprint: fingerprint,
      evaluationReport,
      challengeEvaluations:
        challengeEvaluation !== null && draft.challengeId !== null
          ? { ...current.challengeEvaluations, [draft.challengeId]: challengeEvaluation }
          : current.challengeEvaluations,
      proposedOptimization: null,
    }));
    return true;
  },

  updateCurrentDesign(updater) {
    const current = get().currentDesign;
    if (current === null) return;
    const next = cloneDesign(updater(cloneDesign(current)));
    next.updatedAtIso = nowIso();
    set({
      currentDesign: next,
      // Any edit makes a pending optimizer proposal stale; discard it so a
      // later Accept can never overwrite unexpected edits.
      proposedOptimization: null,
    });
  },

  setCurrentDesignMetadata(patch) {
    get().updateCurrentDesign((design) => ({
      ...design,
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.description !== undefined ? { description: patch.description } : {}),
    }));
  },

  saveCurrentDesign() {
    const current = get().currentDesign;
    if (current === null) return false;
    const updated = cloneDesign(current);
    updated.updatedAtIso = nowIso();
    const saved = designStorage.saveDesign(updated);
    if (!saved) return false;
    const designs = designStorage.listDesigns();
    const reports = designStorage.listReports();
    set({
      designs,
      reports,
      currentDesign: updated,
      savedFingerprint: designFingerprint(updated),
      // Preserve the report only when it still matches the saved draft.
      evaluationReport:
        get().evaluationReport !== null &&
        get().evaluationReport?.fingerprint === designFingerprint(updated)
          ? get().evaluationReport
          : null,
      proposedOptimization: null,
    });
    return true;
  },

  duplicateCurrentDesign() {
    const current = get().currentDesign;
    if (current === null) return null;
    const state = get();
    const existingIds = state.designs.map((design) => design.id);
    if (state.currentDesign !== null) existingIds.push(state.currentDesign.id);
    const copy = duplicateEngineeringDesign(current, existingIds, nowIso());
    copy.name = `${current.name} copy`;
    set({
      currentDesign: copy,
      savedFingerprint: null,
      evaluationReport: null,
      proposedOptimization: null,
    });
    return copy;
  },

  deleteDesign(id) {
    const removed = designStorage.removeDesign(id);
    if (!removed) return false;
    const designs = designStorage.listDesigns();
    const reports = designStorage.listReports();
    const current = get().currentDesign;
    const deletingCurrent = current !== null && current.id === id;
    set({
      designs,
      reports,
      ...(deletingCurrent
        ? {
            currentDesign: null,
            savedFingerprint: null,
            evaluationReport: null,
            proposedOptimization: null,
          }
        : {}),
    });
    return true;
  },

  revertToSaved() {
    const current = get().currentDesign;
    if (current === null) return false;
    const saved = designStorage.getDesign(current.id);
    if (saved === null) return false;
    const draft = cloneDesign(saved);
    const fingerprint = designFingerprint(draft);
    const reports = designStorage.listReports();
    const savedReport = latestReportMatching(reports, draft.id, fingerprint);
    const evaluationReport = savedReport !== null ? cloneReport(savedReport.report) : null;
    const evaluation = challengeEvaluationFor(draft, evaluationReport);
    set((state) => ({
      currentDesign: draft,
      savedFingerprint: fingerprint,
      evaluationReport,
      proposedOptimization: null,
      reports,
      challengeEvaluations:
        evaluation !== null && draft.challengeId !== null
          ? { ...state.challengeEvaluations, [draft.challengeId]: evaluation }
          : state.challengeEvaluations,
    }));
    return true;
  },

  resetToBaseline() {
    const current = get().currentDesign;
    if (current === null) return false;
    const timestamp = nowIso();
    let reset: EngineeringDesign;
    if (current.challengeId !== null) {
      const initial = createChallengeInitialDesign(current.challengeId);
      reset = cloneDesign({
        ...initial,
        id: current.id,
        name: current.name,
        createdAtIso: current.createdAtIso,
        updatedAtIso: timestamp,
      });
    } else {
      const scenario = createGlobalGroundNetworkScenario();
      const base = createDesignFromScenario(scenario, {
        id: current.id,
        name: current.name,
        description: current.description,
        createdAtIso: current.createdAtIso,
        updatedAtIso: timestamp,
      });
      reset = cloneDesign({
        ...base,
        // Preserve the user's engineering settings; restore the baseline
        // infrastructure only for non-challenge designs.
        budget: { ...current.budget },
        constraints: { ...current.constraints },
        objectives: {
          ...current.objectives,
          weights: { ...current.objectives.weights },
          targetRegions: [...current.objectives.targetRegions],
        },
        disruptions: [...current.disruptions],
        evaluation: {
          ...current.evaluation,
          evaluationTimesSeconds: [...current.evaluation.evaluationTimesSeconds],
          resilienceWeights: { ...current.evaluation.resilienceWeights },
        },
      });
    }
    set({
      currentDesign: reset,
      evaluationReport: null,
      proposedOptimization: null,
    });
    return true;
  },

  setEvaluationReport(report) {
    const current = get().currentDesign;
    const evaluation = challengeEvaluationFor(current, report);
    set((state) => ({
      evaluationReport: report,
      challengeEvaluations:
        evaluation !== null && current !== null && current.challengeId !== null
          ? { ...state.challengeEvaluations, [current.challengeId]: evaluation }
          : state.challengeEvaluations,
    }));
  },

  saveEvaluationReport() {
    const report = get().evaluationReport;
    if (report === null) return null;
    const reports = designStorage.listReports();
    const id = uniqueId("report-01", new Set(reports.map((entry) => entry.id)));
    const saved: SavedDesignReport = {
      id,
      designId: report.designId,
      designName: report.designName,
      createdAtIso: nowIso(),
      report: cloneReport(report),
    };
    if (!designStorage.saveReport(saved)) return null;
    set({ reports: designStorage.listReports() });
    return saved;
  },

  removeSavedReport(id) {
    const removed = designStorage.removeReport(id);
    if (!removed) return false;
    set({ reports: designStorage.listReports() });
    return true;
  },

  setProposedOptimization(result) {
    set({ proposedOptimization: result });
  },

  acceptOptimizationProposal() {
    const state = get();
    const current = state.currentDesign;
    const result = state.proposedOptimization;
    if (current === null || result === null || result.bestDesign === null) return false;
    // Explicit staleness guard: the proposal applies only to the exact design
    // snapshot used as the optimizer baseline.
    if (designFingerprint(current) !== designFingerprint(result.baselineDesign)) {
      return false;
    }
    const next = withConfiguration(current, designToConfiguration(result.bestDesign));
    next.updatedAtIso = nowIso();
    set({
      currentDesign: next,
      proposedOptimization: null,
      evaluationReport: null,
    });
    return true;
  },

  rejectOptimizationProposal() {
    set({ proposedOptimization: null });
  },
}));
