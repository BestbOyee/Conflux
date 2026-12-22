import type {
  CoverageDefinition,
  CoverageOptions,
  CoverageRegionId,
  GeographicBounds,
} from "@/types/analysis";

export interface CoverageUiState {
  region: CoverageRegionId | "custom";
  definition: CoverageDefinition;
  minimumElevationDeg: number;
  samplingStepDeg: number;
  customBounds: GeographicBounds;
}

export const DEFAULT_COVERAGE_UI: CoverageUiState = {
  region: "global",
  definition: "operational-coverage",
  minimumElevationDeg: 10,
  samplingStepDeg: 15,
  customBounds: {
    minLatitudeDeg: -20,
    maxLatitudeDeg: 60,
    minLongitudeDeg: -10,
    maxLongitudeDeg: 40,
  },
};

export function toCoverageOptions(state: CoverageUiState): CoverageOptions {
  if (state.region === "custom") {
    return {
      definition: state.definition,
      minimumElevationDeg: state.minimumElevationDeg,
      samplingStepDeg: state.samplingStepDeg,
      customBounds: state.customBounds,
    };
  }
  return {
    definition: state.definition,
    minimumElevationDeg: state.minimumElevationDeg,
    samplingStepDeg: state.samplingStepDeg,
    region: state.region,
  };
}
