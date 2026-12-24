/** All Academy tutorial missions, including the separate Operations Control mission. */
import { TUTORIAL_MISSIONS } from "./tutorialMissions";
import { OPERATIONS_TUTORIAL_MISSION } from "./operationsTutorialMission";
import type { TutorialMission } from "@/types/tutorial";

export const ALL_TUTORIAL_MISSIONS: readonly TutorialMission[] = [
  ...TUTORIAL_MISSIONS,
  OPERATIONS_TUTORIAL_MISSION,
];
