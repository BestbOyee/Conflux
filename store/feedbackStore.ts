/**
 * Concise, transient UI feedback. Presentation only; never read by the engine.
 */

import { create } from "zustand";
import type { FeedbackToast, ToastKind } from "@/types/interface";

const MAX_VISIBLE_TOASTS = 4;

export interface FeedbackStore {
  toasts: FeedbackToast[];
  notify(input: { kind: ToastKind; message: string; detail?: string }): string;
  dismissToast(id: string): void;
  clearToasts(): void;
}

let toastSequence = 0;

export const useFeedbackStore = create<FeedbackStore>()((set) => ({
  toasts: [],

  notify(input) {
    toastSequence += 1;
    const id = `toast-${toastSequence}`;
    set((state) => ({
      toasts: [...state.toasts, { id, ...input }].slice(-MAX_VISIBLE_TOASTS),
    }));
    return id;
  },

  dismissToast(id) {
    set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) }));
  },

  clearToasts() {
    set({ toasts: [] });
  },
}));
