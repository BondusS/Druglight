import { genericScenario } from "./generic";
import { isProstateQuery, prostateScenario } from "./prostate";
import type { ScenarioBundle } from "./types";

export function resolveScenario(disease: string): ScenarioBundle {
  if (isProstateQuery(disease)) return prostateScenario(disease.trim());
  return genericScenario(disease);
}
