"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { optimizeDesign } from "@/lib/simulation/design/designOptimizer";
import type {
  DesignOptimizationResult,
  DesignOptimizationSettings,
  DesignOptimizationWorkerRequest,
  DesignOptimizationWorkerResponse,
  EngineeringDesign,
} from "@/types/design";

export interface DesignOptimizationProgressState {
  running: boolean;
  evaluatedConfigurations: number;
  maxEvaluations: number;
  iterations: number;
  maxIterations: number;
  error: string | null;
}

export interface DesignOptimizationCallbacks {
  onResult?: (result: DesignOptimizationResult) => void;
  onError?: (message: string) => void;
}

const INITIAL_STATE: DesignOptimizationProgressState = {
  running: false,
  evaluatedConfigurations: 0,
  maxEvaluations: 0,
  iterations: 0,
  maxIterations: 0,
  error: null,
};

/**
 * Runs heuristic design optimization in a Web Worker with progress and cancel.
 * The returned optimization result is a proposal only; the caller must ask the
 * user before applying it to the draft design.
 */
export function useDesignOptimization() {
  const [state, setState] = useState<DesignOptimizationProgressState>(INITIAL_STATE);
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
    (
      design: EngineeringDesign,
      settings: Partial<DesignOptimizationSettings>,
      callbacks: DesignOptimizationCallbacks = {},
    ) => {
      terminate();
      runIdRef.current += 1;
      const runId = runIdRef.current;
      const maxEvaluations = settings.maxEvaluations ?? 80;
      const maxIterations = settings.maxIterations ?? 4;
      setState({
        running: true,
        evaluatedConfigurations: 0,
        maxEvaluations,
        iterations: 0,
        maxIterations,
        error: null,
      });

      const finishWithError = (message: string): void => {
        if (runIdRef.current !== runId) return;
        setState((previous) => ({ ...previous, running: false, error: message }));
        callbacks.onError?.(message);
      };

      const finishWithResult = (result: DesignOptimizationResult): void => {
        if (runIdRef.current !== runId) return;
        setState((previous) => ({
          ...previous,
          running: false,
          evaluatedConfigurations: result.evaluatedConfigurations,
          iterations: result.iterations,
          error: null,
        }));
        callbacks.onResult?.(result);
      };

      const canUseWorker = typeof Worker !== "undefined";
      if (canUseWorker) {
        try {
          const worker = new Worker(
            new URL("../workers/designOptimizer.worker.ts", import.meta.url),
          );
          workerRef.current = worker;
          worker.onmessage = (event: MessageEvent<DesignOptimizationWorkerResponse>) => {
            if (runIdRef.current !== runId) return;
            const message = event.data;
            if (message.type === "progress") {
              setState((previous) => ({
                ...previous,
                running: true,
                evaluatedConfigurations: message.evaluatedConfigurations,
                maxEvaluations: message.maxEvaluations,
                iterations: message.iterations,
                maxIterations: message.maxIterations,
              }));
              return;
            }
            if (message.type === "result") {
              terminate();
              finishWithResult(message.result);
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
            finishWithError("The optimizer worker failed. Your design was not changed.");
          };
          const request: DesignOptimizationWorkerRequest = {
            type: "optimize",
            design,
            settings: {
              ...settings,
              maxEvaluations,
              maxIterations,
            },
          };
          worker.postMessage(request);
          return;
        } catch {
          terminate();
          // Fall through to the fallback below.
        }
      }

      window.setTimeout(() => {
        if (runIdRef.current !== runId) return;
        try {
          const result = optimizeDesign(design, { ...settings, maxEvaluations, maxIterations }, (progress) => {
            if (runIdRef.current !== runId) return;
            setState({ running: true, error: null, ...progress });
          });
          finishWithResult(result);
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
    setState((previous) => ({ ...previous, running: false }));
  }, [terminate]);

  return { state, run, cancel };
}
