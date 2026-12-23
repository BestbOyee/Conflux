"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { evaluateDesign } from "@/lib/simulation/design/designEvaluation";
import type {
  DesignEvaluationReport,
  DesignEvaluationWorkerRequest,
  DesignEvaluationWorkerResponse,
  EngineeringDesign,
} from "@/types/design";

export interface DesignEvaluationProgressState {
  running: boolean;
  stage: string;
  label: string;
  error: string | null;
}

export interface DesignEvaluationCallbacks {
  onResult?: (report: DesignEvaluationReport) => void;
  onError?: (message: string) => void;
}

const INITIAL_STATE: DesignEvaluationProgressState = {
  running: false,
  stage: "",
  label: "",
  error: null,
};

/**
 * Runs design evaluation in a Web Worker so the interface stays responsive.
 * Cancellation terminates the worker and ignores late messages. Environments
 * without Worker support fall back to a main-thread run.
 */
export function useDesignEvaluation() {
  const [state, setState] = useState<DesignEvaluationProgressState>(INITIAL_STATE);
  const workerRef = useRef<Worker | null>(null);
  const runIdRef = useRef(0);

  const terminate = useCallback(() => {
    if (workerRef.current !== null) {
      workerRef.current.terminate();
      workerRef.current = null;
    }
  }, []);

  useEffect(() => terminate, [terminate]);

  const run = useCallback(
    (design: EngineeringDesign, callbacks: DesignEvaluationCallbacks = {}) => {
      terminate();
      runIdRef.current += 1;
      const runId = runIdRef.current;
      setState({ running: true, stage: "validate", label: "Starting isolated evaluation", error: null });

      const finishWithError = (message: string): void => {
        if (runIdRef.current !== runId) return;
        setState({ running: false, stage: "", label: "", error: message });
        callbacks.onError?.(message);
      };

      const finishWithReport = (report: DesignEvaluationReport): void => {
        if (runIdRef.current !== runId) return;
        setState({ running: false, stage: "report", label: "Evaluation complete", error: null });
        callbacks.onResult?.(report);
      };

      const canUseWorker = typeof Worker !== "undefined";
      if (canUseWorker) {
        try {
          const worker = new Worker(
            new URL("../workers/designEvaluation.worker.ts", import.meta.url),
          );
          workerRef.current = worker;
          worker.onmessage = (event: MessageEvent<DesignEvaluationWorkerResponse>) => {
            if (runIdRef.current !== runId) return;
            const message = event.data;
            if (message.type === "progress") {
              setState((previous) => ({
                ...previous,
                running: true,
                stage: message.stage,
                label: message.label,
              }));
              return;
            }
            if (message.type === "result") {
              terminate();
              finishWithReport(message.report);
              return;
            }
            if (message.type === "error") {
              terminate();
              finishWithError(message.message);
            }
          };
          worker.onerror = () => {
            if (runIdRef.current !== runId) return;
            terminate();
            finishWithError("The evaluation worker failed. Your design and simulation were not changed.");
          };
          const request: DesignEvaluationWorkerRequest = { type: "evaluate", design };
          worker.postMessage(request);
          return;
        } catch {
          terminate();
          // Fall through to the main-thread fallback below.
        }
      }

      // Fallback for environments without a usable Worker implementation.
      window.setTimeout(() => {
        if (runIdRef.current !== runId) return;
        try {
          const report = evaluateDesign(design, (progress) => {
            if (runIdRef.current !== runId) return;
            setState((previous) => ({
              ...previous,
              running: true,
              stage: progress.stage,
              label: progress.label,
            }));
          });
          finishWithReport(report);
        } catch (error) {
          finishWithError(error instanceof Error ? error.message : String(error));
        }
      }, 0);
    },
    [terminate],
  );

  const cancel = useCallback(() => {
    runIdRef.current += 1;
    terminate();
    setState({ running: false, stage: "", label: "", error: null });
  }, [terminate]);

  return { state, run, cancel };
}
