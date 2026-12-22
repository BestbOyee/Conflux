"use client";

import { useEffect } from "react";
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";
import { useFeedbackStore } from "@/store/feedbackStore";
import type { FeedbackToast, ToastKind } from "@/types/interface";
import { cn } from "@/lib/utils/cn";

const KIND_STYLES: Record<ToastKind, string> = {
  success: "border-signal/35 bg-[#0a1b18] text-signal",
  error: "border-danger/40 bg-[#1d0d11] text-danger",
  warning: "border-warn/35 bg-[#1c160a] text-warn",
  info: "border-accent/35 bg-[#0a1724] text-accent-strong",
};

const KIND_ICONS: Record<ToastKind, typeof Info> = {
  success: CheckCircle2,
  error: XCircle,
  warning: AlertTriangle,
  info: Info,
};

const KIND_LABELS: Record<ToastKind, string> = {
  success: "Success",
  error: "Error",
  warning: "Warning",
  info: "Notice",
};

function ToastCard({ toast }: { toast: FeedbackToast }) {
  const dismissToast = useFeedbackStore((state) => state.dismissToast);
  const Icon = KIND_ICONS[toast.kind];

  useEffect(() => {
    const timer = setTimeout(() => dismissToast(toast.id), 4500);
    return () => clearTimeout(timer);
  }, [toast.id, dismissToast]);

  return (
    <div
      role={toast.kind === "error" ? "alert" : "status"}
      className={cn(
        "pointer-events-auto flex w-full max-w-sm items-start gap-2 rounded-lg border px-3 py-2 shadow-lg shadow-black/40",
        KIND_STYLES[toast.kind],
      )}
    >
      <Icon aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 text-[9px] font-semibold uppercase tracking-[0.14em] opacity-80">
          <span className="sr-only">{KIND_LABELS[toast.kind]}: </span>
          <span>{KIND_LABELS[toast.kind]}</span>
        </div>
        <div className="mt-0.5 break-words text-[11px] font-medium leading-snug text-ink">
          {toast.message}
        </div>
        {toast.detail !== undefined ? (
          <div className="mt-0.5 break-words text-[10px] leading-snug text-ink-muted">
            {toast.detail}
          </div>
        ) : null}
      </div>
      <button
        type="button"
        aria-label="Dismiss notification"
        onClick={() => dismissToast(toast.id)}
        className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded text-current opacity-70 transition-colors hover:bg-white/10 hover:opacity-100"
      >
        <X aria-hidden="true" className="h-3 w-3" />
      </button>
    </div>
  );
}

/** Bottom-right concise notifications. Auto-dismiss after 4.5 s. */
export function ToastRegion() {
  const toasts = useFeedbackStore((state) => state.toasts);
  return (
    <div
      aria-live="polite"
      aria-label="Notifications"
      className="pointer-events-none fixed bottom-4 right-4 z-[70] flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2"
    >
      {toasts.map((toast) => (
        <ToastCard key={toast.id} toast={toast} />
      ))}
    </div>
  );
}
