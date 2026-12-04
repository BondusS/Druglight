export type Action = "develop" | "license" | "manufacture" | "watch" | "lower";

export type Phase = "idle" | "searching" | "candidates" | "analyzing" | "report" | "error";

export type SourceRef =
  | { kind: "link"; label: string; url: string }
  | { kind: "gap"; label: string; note: string };

export type Axis = {
  title: string;
  finding: string;
  stance: "держит" | "ограничивает" | "пусто" | "снижает";
};

export type DemandDefaults = {
  eligible: number;
  access: number;
  months: number;
  packsPerMonth: number;
  price: number;
  share: number;
  launchYear: number;
  eligibleNote: string;
};

export type DossierCopy = {
  cohort: string;
  regimen: string;
  evidence: string;
  demandNote: string;
  hypothesis: string;
  gaps: string[];
  assumptions: string[];
  axes: Axis[];
  aliasNote: string;
  studyQuestion: string;
  patientsQuestion: string;
  rightsQuestion: string;
  baseAction: Action;
  basis: string;
  risk: string;
  revisionText: string;
};

export type Candidate = {
  id: string;
  rank: number;
  name: string;
  code?: string | null;
  sourceRowIds?: string[];
  modality: "Молекула" | "Клеточный продукт";
  mechanism: string;
  mechanismNote: string;
  phase: string;
  geography: string;
  cohortLine: string;
  signal: string;
  why: string;
  badge?: string | null;
  source: SourceRef;
  extraSources: SourceRef[];
  demand: DemandDefaults;
  dossier: DossierCopy;
};

export type Period = {
  id: string;
  label: string;
  range: string;
};

export type ScenarioBundle = {
  id: "prostate" | "generic";
  disease: string;
  candidates: Candidate[];
  searchNote: string;
  aliasNote: string;
  japanNote: string;
  rankNote: string;
};

export type TranscriptItem =
  | { id: string; act: 1 | 2; kind: "reasoning"; text: string; done: boolean }
  | {
      id: string;
      act: 1 | 2;
      kind: "tool";
      name: string;
      detail: string;
      status: "running" | "done";
      result: string;
    }
  | { id: string; act: 2; kind: "prompt"; blocks: number };

export type SliderState = {
  price: number;
  share: number;
  launchYear: number;
};
