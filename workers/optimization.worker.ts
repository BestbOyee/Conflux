/**
 * Web Worker entry for Phase 5 network optimization.
 * Keeps heavy candidate evaluation off the UI thread.
 */

import { optimizeNetwork } from "@/lib/simulation/optimization/optimizer";
import type {
  OptimizationWorkerRequest,
  OptimizationWorkerResponse,
} from "@/lib/simulation/optimization/workerProtocol";

interface WorkerScope {
  onmessage: ((event: MessageEvent<OptimizationWorkerRequest>) => void) | null;
  postMessage(message: OptimizationWorkerResponse): void;
}

const workerScope = self as unknown as WorkerScope;

workerScope.onmessage = (event: MessageEvent<OptimizationWorkerRequest>) => {
  const request = event.data;
  if (request.type !== "optimize") {
    workerScope.postMessage({ type: "error", message: "Unsupported worker request." });
    return;
  }
  try {
    const result = optimizeNetwork(
      request.baseline,
      request.settings,
      request.candidateSet,
      (progress) => {
        workerScope.postMessage({ type: "progress", ...progress });
      },
    );
    workerScope.postMessage({ type: "result", result });
  } catch (error) {
    workerScope.postMessage({
      type: "error",
      message: error instanceof Error ? error.message : String(error),
    });
  }
};
