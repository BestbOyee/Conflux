/**
 * Web Worker entry for Phase 9 design evaluation.
 * Runs the pure evaluation engine off the UI thread with progress stages.
 */

import { evaluateDesign } from "@/lib/simulation/design/designEvaluation";
import type {
  DesignEvaluationWorkerRequest,
  DesignEvaluationWorkerResponse,
} from "@/types/design";

interface WorkerScope {
  onmessage: ((event: MessageEvent<DesignEvaluationWorkerRequest>) => void) | null;
  postMessage(message: DesignEvaluationWorkerResponse): void;
}

const workerScope = self as unknown as WorkerScope;

workerScope.onmessage = (event: MessageEvent<DesignEvaluationWorkerRequest>) => {
  const request = event.data;
  if (request.type !== "evaluate") {
    workerScope.postMessage({ type: "error", message: "Unsupported worker request." });
    return;
  }
  try {
    const report = evaluateDesign(request.design, (progress) => {
      workerScope.postMessage({ type: "progress", stage: progress.stage, label: progress.label });
    });
    workerScope.postMessage({ type: "result", report });
  } catch (error) {
    workerScope.postMessage({
      type: "error",
      message: error instanceof Error ? error.message : String(error),
    });
  }
};
