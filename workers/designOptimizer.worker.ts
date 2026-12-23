/**
 * Web Worker entry for Phase 9 design optimization.
 * Reuses the pure design optimizer off the UI thread and reports progress.
 */

import { optimizeDesign } from "@/lib/simulation/design/designOptimizer";
import type {
  DesignOptimizationWorkerRequest,
  DesignOptimizationWorkerResponse,
} from "@/types/design";

interface WorkerScope {
  onmessage: ((event: MessageEvent<DesignOptimizationWorkerRequest>) => void) | null;
  postMessage(message: DesignOptimizationWorkerResponse): void;
}

const workerScope = self as unknown as WorkerScope;

workerScope.onmessage = (event: MessageEvent<DesignOptimizationWorkerRequest>) => {
  const request = event.data;
  if (request.type !== "optimize") {
    workerScope.postMessage({ type: "error", message: "Unsupported worker request." });
    return;
  }
  try {
    const result = optimizeDesign(request.design, request.settings, (progress) => {
      workerScope.postMessage({ type: "progress", ...progress });
    });
    workerScope.postMessage({ type: "result", result });
  } catch (error) {
    workerScope.postMessage({
      type: "error",
      message: error instanceof Error ? error.message : String(error),
    });
  }
};
