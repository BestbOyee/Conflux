/**
 * Tutorial progress persistence on top of the shared StorageAdapter.
 *
 * Stored format (key `conflux:tutorial-progress:v1`) is a versioned JSON
 * envelope: { "version": 1, "progress": TutorialProgress }.
 * It is separate from scenario storage and never writes simulation state or
 * saved scenario configurations. Corrupt or foreign data is treated as no
 * saved progress.
 */

import {
  createDefaultStorageAdapter,
  type StorageAdapter,
} from "@/lib/storage/storageAdapter";
import { normalizeTutorialProgress } from "./tutorialEngine";
import type { TutorialProgress } from "@/types/tutorial";

export const TUTORIAL_PROGRESS_STORAGE_KEY = "conflux:tutorial-progress:v1";
const TUTORIAL_SCHEMA_VERSION = 1;

interface TutorialEnvelope {
  version: number;
  progress: TutorialProgress;
}

export interface TutorialStorage {
  load(): TutorialProgress | null;
  save(progress: TutorialProgress): boolean;
  clear(): boolean;
}

export function createTutorialStorage(adapter: StorageAdapter): TutorialStorage {
  return {
    load() {
      const raw = adapter.getItem(TUTORIAL_PROGRESS_STORAGE_KEY);
      if (raw === null) return null;
      try {
        const parsed: unknown = JSON.parse(raw);
        if (typeof parsed !== "object" || parsed === null) return null;
        const envelope = parsed as Partial<TutorialEnvelope>;
        if (envelope.version !== TUTORIAL_SCHEMA_VERSION || envelope.progress === undefined) {
          return null;
        }
        return normalizeTutorialProgress(envelope.progress);
      } catch {
        return null;
      }
    },
    save(progress) {
      const envelope: TutorialEnvelope = {
        version: TUTORIAL_SCHEMA_VERSION,
        progress,
      };
      return adapter.setItem(TUTORIAL_PROGRESS_STORAGE_KEY, JSON.stringify(envelope));
    },
    clear() {
      return adapter.removeItem(TUTORIAL_PROGRESS_STORAGE_KEY);
    },
  };
}

/** Application tutorial storage. Falls back to memory when storage is unavailable. */
export const tutorialStorage: TutorialStorage = createTutorialStorage(
  createDefaultStorageAdapter(),
);
