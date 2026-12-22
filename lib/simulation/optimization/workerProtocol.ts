import type {
  InfrastructureConfiguration,
  OptimizationCandidateSet,
  OptimizationResult,
  OptimizationSettings,
} from "@/types/analysis";

export interface OptimizationWorkerRequest {
  type: "optimize";
  baseline: InfrastructureConfiguration;
  settings: OptimizationSettings;
  candidateSet?: OptimizationCandidateSet;
}

export type OptimizationWorkerResponse =
  | {
      type: "progress";
      evaluatedConfigurations: number;
      maxEvaluations: number;
      iterations: number;
      maxIterations: number;
    }
  | { type: "result"; result: OptimizationResult }
  | { type: "error"; message: string };
