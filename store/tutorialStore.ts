/**
 * CONFLUX Academy tutorial store.
 *
 * Tutorial progress is persisted through the shared StorageAdapter under a key
 * separate from scenario storage. The store never calls simulation or scenario
 * mutation actions; it only observes an Observation snapshot fed by the
 * tutorial provider and records user interactions from real controls.
 */

import { create } from "zustand";
import {
  EMPTY_TUTORIAL_OBSERVATION,
  completeStepProgress,
  continueFromCurrentStep,
  createInitialTutorialProgress,
  evaluateStepCompletion,
  exitTutorialProgress,
  getMissionById,
  getMissionStep,
  isStepSkippable,
  pauseTutorialProgress,
  replayMissionProgress,
  resumeTutorialProgress,
  skipCurrentStepProgress,
  startMissionProgress,
} from "@/lib/tutorial/tutorialEngine";
import { tutorialStorage, type TutorialStorage } from "@/lib/tutorial/tutorialStorage";
import type {
  TutorialMissionId,
  TutorialObservation,
  TutorialParameterName,
  TutorialProgress,
  TutorialSessionSnapshot,
  TutorialTargetViewport,
} from "@/types/tutorial";

interface MutableSession {
  actions: string[];
  openedExplanationIds: string[];
  parameterChanges: TutorialParameterName[];
  viewport: { rotate: number; zoom: number };
}

function emptyMutableSession(): MutableSession {
  return {
    actions: [],
    openedExplanationIds: [],
    parameterChanges: [],
    viewport: { rotate: 0, zoom: 0 },
  };
}

function snapshotSession(session: MutableSession): TutorialSessionSnapshot {
  return {
    actions: [...session.actions],
    openedExplanationIds: [...session.openedExplanationIds],
    parameterChanges: [...session.parameterChanges],
    viewport: { ...session.viewport },
  };
}

export interface TutorialStore {
  progress: TutorialProgress;
  hydrated: boolean;
  /** Increments on user interaction so the provider re-observes if needed. */
  sessionVersion: number;
  initialize(): void;
  startMission(missionId: TutorialMissionId, options?: { replay?: boolean }): void;
  replayMission(missionId: TutorialMissionId): void;
  resumeSession(): void;
  pause(): void;
  exit(): void;
  continueStep(): void;
  skipStep(): void;
  resetProgress(): void;
  sync(observation: TutorialObservation): void;
  recordAction(action: string): void;
  recordParameterChange(parameter: TutorialParameterName): void;
  recordExplanationOpened(explanationId: string): void;
  recordViewportInteraction(interaction: TutorialTargetViewport): void;
}

export type TutorialStoreHook = ReturnType<typeof createTutorialStore>;

export function createTutorialStore(storage: TutorialStorage = tutorialStorage) {
  return create<TutorialStore>()((set, get) => {
    let session = emptyMutableSession();
    let lastObservation: TutorialObservation | null = null;

    const persist = (progress: TutorialProgress): void => {
      storage.save(progress);
    };

    const commitProgress = (next: TutorialProgress): void => {
      if (next === get().progress) return;
      persist(next);
      set({ progress: next });
    };

    const resetSession = (): void => {
      session = emptyMutableSession();
      lastObservation = null;
    };

    const touchSession = (): void => {
      set((state) => ({ sessionVersion: state.sessionVersion + 1 }));
    };

    const evaluate = (): boolean => {
      const progress = get().progress;
      if (progress.activeMissionId === null || progress.activeStepId === null) return false;
      if (progress.stepComplete) return false;
      if (!progress.overlayVisible || progress.paused) return false;
      if (lastObservation === null) return false;
      const mission = getMissionById(progress.activeMissionId);
      const step = getMissionStep(progress.activeMissionId, progress.activeStepId);
      if (mission === null || step === null) return false;
      const complete = evaluateStepCompletion(step, lastObservation, snapshotSession(session));
      if (complete) {
        commitProgress(completeStepProgress(progress, true));
        return true;
      }
      return false;
    };

    const advanceWith = (next: TutorialProgress): void => {
      if (next === get().progress) return;
      resetSession();
      persist(next);
      session = emptyMutableSession();
      set((state) => ({ progress: next, sessionVersion: state.sessionVersion + 1 }));
    };

    return {
      progress: createInitialTutorialProgress(),
      hydrated: false,
      sessionVersion: 0,

      initialize() {
        if (get().hydrated) return;
        const loaded = storage.load();
        if (loaded !== null) {
          resetSession();
          set({ progress: loaded, hydrated: true });
          return;
        }
        set({ hydrated: true });
      },

      startMission(missionId, options) {
        if (getMissionById(missionId) === null) return;
        const current = get().progress;
        const next = options?.replay === true
          ? replayMissionProgress(current, missionId)
          : startMissionProgress(current, missionId);
        resetSession();
        session = emptyMutableSession();
        persist(next);
        set((state) => ({ progress: next, sessionVersion: state.sessionVersion + 1 }));
      },

      replayMission(missionId) {
        get().startMission(missionId, { replay: true });
      },

      resumeSession() {
        const next = resumeTutorialProgress(get().progress);
        if (next === get().progress) return;
        resetSession();
        session = emptyMutableSession();
        persist(next);
        set((state) => ({ progress: next, sessionVersion: state.sessionVersion + 1 }));
      },

      pause() {
        const next = pauseTutorialProgress(get().progress);
        if (next === get().progress) return;
        resetSession();
        session = emptyMutableSession();
        persist(next);
        set((state) => ({ progress: next, sessionVersion: state.sessionVersion + 1 }));
      },

      exit() {
        const next = exitTutorialProgress(get().progress);
        if (next === get().progress) return;
        resetSession();
        session = emptyMutableSession();
        persist(next);
        set((state) => ({ progress: next, sessionVersion: state.sessionVersion + 1 }));
      },

      continueStep() {
        const progress = get().progress;
        if (!progress.stepComplete) return;
        if (progress.activeMissionId === null || progress.activeStepId === null) return;
        const mission = getMissionById(progress.activeMissionId);
        const step = getMissionStep(progress.activeMissionId, progress.activeStepId);
        if (mission === null || step === null) return;
        const next = continueFromCurrentStep(
          progress,
          lastObservation ?? EMPTY_TUTORIAL_OBSERVATION,
          snapshotSession(session),
        );
        if (next !== progress) advanceWith(next);
      },

      skipStep() {
        const progress = get().progress;
        if (progress.activeMissionId === null || progress.activeStepId === null) return;
        const step = getMissionStep(progress.activeMissionId, progress.activeStepId);
        if (step === null || !isStepSkippable(step)) return;
        const next = skipCurrentStepProgress(
          progress,
          lastObservation ?? EMPTY_TUTORIAL_OBSERVATION,
          snapshotSession(session),
        );
        if (next !== progress) advanceWith(next);
      },

      resetProgress() {
        storage.clear();
        resetSession();
        session = emptyMutableSession();
        set((state) => ({
          progress: createInitialTutorialProgress(),
          hydrated: true,
          sessionVersion: state.sessionVersion + 1,
        }));
      },

      sync(observation) {
        lastObservation = observation;
        evaluate();
      },

      recordAction(action) {
        if (!session.actions.includes(action)) session.actions.push(action);
        touchSession();
        evaluate();
      },

      recordParameterChange(parameter) {
        if (!session.parameterChanges.includes(parameter)) {
          session.parameterChanges.push(parameter);
        }
        touchSession();
        evaluate();
      },

      recordExplanationOpened(explanationId) {
        if (!session.openedExplanationIds.includes(explanationId)) {
          session.openedExplanationIds.push(explanationId);
        }
        touchSession();
        evaluate();
      },

      recordViewportInteraction(interaction) {
        session.viewport[interaction] += 1;
        touchSession();
        evaluate();
      },
    };
  });
}

export const useTutorialStore = createTutorialStore(tutorialStorage);
