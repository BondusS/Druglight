import { useCallback, useRef, useState } from "react";
import { consumeSse, isAbort } from "../api/client";
import type { Candidate, DemandDefaults, DossierCopy, Phase, SliderState, TranscriptItem } from "../stub/types";
import type { Settings } from "./settings";

export type RunState = {
  phase: Phase;
  disease: string;
  periodId: string;
  items: TranscriptItem[];
  candidates: Candidate[];
  selectedId: string | null;
  sliders: SliderState;
  defaults: SliderState;
};

const emptySliders: SliderState = { price: 40_000, share: 0.2, launchYear: 2026 };

const initial: RunState = {
  phase: "idle",
  disease: "",
  periodId: "a-b",
  items: [],
  candidates: [],
  selectedId: null,
  sliders: emptySliders,
  defaults: emptySliders,
};

function str(value: unknown): string {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function llmBody(settings: Settings) {
  return {
    endpoint: settings.endpoint,
    model: settings.model,
    custom_model: settings.customModel,
    api_key: settings.apiKey,
    instructions: settings.instructions,
  };
}

function humanError(error: unknown): string {
  if (isAbort(error)) return "";
  if (error instanceof TypeError) return "Сервер Druglight недоступен. Запустите бэкенд на порту 8000.";
  if (error instanceof Error && error.message.trim()) return error.message.trim();
  return "Не удалось выполнить запрос.";
}

function upsert(items: TranscriptItem[], item: TranscriptItem): TranscriptItem[] {
  const index = items.findIndex((current) => current.id === item.id);
  if (index < 0) return [...items, item];
  const next = items.slice();
  next[index] = item;
  return next;
}

function appendToken(items: TranscriptItem[], id: string, act: 1 | 2, delta: string): TranscriptItem[] {
  const existing = items.find((item) => item.id === id && item.kind === "reasoning");
  const text = (existing && existing.kind === "reasoning" ? existing.text : "") + delta;
  return upsert(items, { id, act, kind: "reasoning", text, done: false });
}

function finishReasoning(items: TranscriptItem[]): TranscriptItem[] {
  return items.map((item) => (item.kind === "reasoning" ? { ...item, done: true } : item));
}

function toolFrom(data: Record<string, unknown>): TranscriptItem {
  return {
    id: str(data.id) || "tool",
    act: data.act === 2 ? 2 : 1,
    kind: "tool",
    name: str(data.name) || "tool",
    detail: str(data.detail),
    status: data.status === "done" ? "done" : "running",
    result: str(data.result),
  };
}

function readCandidates(data: Record<string, unknown>): Candidate[] | null {
  if (!Array.isArray(data.candidates)) return null;
  const items: Candidate[] = [];
  for (const item of data.candidates) {
    if (!item || typeof item !== "object") return null;
    const card = item as Candidate;
    if (typeof card.id !== "string" || typeof card.name !== "string" || !card.dossier || !card.demand || !card.source) {
      return null;
    }
    items.push(card);
  }
  return items;
}

function normalizeDemand(demand: DemandDefaults): DemandDefaults {
  return {
    eligible: Number(demand.eligible) || 0,
    access: Number(demand.access) || 0,
    months: Number(demand.months) || 0,
    packsPerMonth: Number(demand.packsPerMonth) || 0,
    price: Number(demand.price) || 0,
    share: Number(demand.share) || 0,
    launchYear: Number(demand.launchYear) || 2026,
    eligibleNote: demand.eligibleNote || "",
  };
}

function normalizeDossier(dossier: DossierCopy): DossierCopy {
  return {
    ...dossier,
    gaps: Array.isArray(dossier.gaps) ? dossier.gaps : [],
    assumptions: Array.isArray(dossier.assumptions) ? dossier.assumptions : [],
    axes: Array.isArray(dossier.axes) ? dossier.axes : [],
  };
}

function readDossier(data: Record<string, unknown>): { dossier: DossierCopy; demand: DemandDefaults } | null {
  if (!data.dossier || typeof data.dossier !== "object" || !data.demand || typeof data.demand !== "object") return null;
  return {
    dossier: normalizeDossier(data.dossier as DossierCopy),
    demand: normalizeDemand(data.demand as DemandDefaults),
  };
}

export function useRun() {
  const [state, setState] = useState<RunState>(initial);
  const generation = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  const arm = useCallback(() => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    generation.current += 1;
    return { controller, gen: generation.current };
  }, []);

  const search = useCallback(
    async (disease: string, periodId: string, settings: Settings) => {
      const trimmed = disease.trim();
      if (!trimmed) return;
      const { controller, gen } = arm();
      setState({
        phase: "searching",
        disease: trimmed,
        periodId,
        items: [],
        candidates: [],
        selectedId: null,
        sliders: emptySliders,
        defaults: emptySliders,
      });
      const bucket: { failed: string; found: Candidate[] | null } = { failed: "", found: null };
      const apply = (recipe: (items: TranscriptItem[]) => TranscriptItem[]) => {
        if (gen !== generation.current) return;
        setState((current) => (gen === generation.current ? { ...current, items: recipe(current.items) } : current));
      };
      try {
        await consumeSse(
          "/api/search",
          { disease: trimmed, period_id: periodId, ...llmBody(settings) },
          controller.signal,
          (event, data) => {
            if (gen !== generation.current) return;
            if (event === "token") {
              const id = str(data.id) || "search-reason";
              apply((items) => appendToken(items, id, data.act === 2 ? 2 : 1, str(data.text)));
              return;
            }
            if (event === "tool") {
              const tool = toolFrom(data);
              apply((items) => upsert(items, tool));
              return;
            }
            if (event === "candidates") {
              bucket.found = readCandidates(data);
              if (!bucket.found) bucket.failed = bucket.failed || "Сервер вернул кандидатов в неожиданном виде.";
              return;
            }
            if (event === "error") bucket.failed = str(data.message) || "Ошибка поиска.";
          },
        );
      } catch (error) {
        if (isAbort(error) || gen !== generation.current) return;
        bucket.failed = humanError(error);
      }
      if (gen !== generation.current) return;
      const found = bucket.found;
      const failed = bucket.failed;
      setState((current) => {
        const items = finishReasoning(current.items);
        if (failed || !found) {
          const message = failed || "Поток оборвался без списка кандидатов.";
          const has = items.some((item) => item.id === "search-error");
          return {
            ...current,
            phase: "error",
            candidates: [],
            items: has ? items : [...items, { id: "search-error", act: 1, kind: "reasoning", text: message, done: true }],
          };
        }
        return { ...current, phase: "candidates", candidates: found, items };
      });
    },
    [arm],
  );

  const select = useCallback(
    async (candidateId: string, settings: Settings) => {
      const current = stateRef.current;
      if (current.phase === "idle" || current.phase === "searching" || current.phase === "error") return;
      if (current.selectedId === candidateId && (current.phase === "analyzing" || current.phase === "report")) return;
      const candidate = current.candidates.find((item) => item.id === candidateId);
      if (!candidate) return;
      const { controller, gen } = arm();
      setState((prev) => ({
        ...prev,
        phase: "analyzing",
        selectedId: candidate.id,
        items: prev.items.filter((item) => item.act === 1),
      }));
      const bucket: { failed: string; parsed: { dossier: DossierCopy; demand: DemandDefaults } | null } = {
        failed: "",
        parsed: null,
      };
      const apply = (recipe: (items: TranscriptItem[]) => TranscriptItem[]) => {
        if (gen !== generation.current) return;
        setState((stateNow) => (gen === generation.current ? { ...stateNow, items: recipe(stateNow.items) } : stateNow));
      };
      try {
        await consumeSse(
          "/api/analyze",
          {
            disease: current.disease,
            period_id: current.periodId,
            candidate,
            ...llmBody(settings),
          },
          controller.signal,
          (event, data) => {
            if (gen !== generation.current) return;
            if (event === "token") {
              const id = str(data.id) || "analysis-reason";
              apply((items) => appendToken(items, id, 2, str(data.text)));
              return;
            }
            if (event === "tool") {
              const tool = toolFrom(data);
              apply((items) => upsert(items, tool));
              return;
            }
            if (event === "prompt") {
              const blocks = typeof data.blocks === "number" ? data.blocks : Number(data.blocks) || 0;
              apply((items) => upsert(items, { id: str(data.id) || "analysis-prompt", act: 2, kind: "prompt", blocks }));
              return;
            }
            if (event === "dossier") {
              bucket.parsed = readDossier(data);
              if (!bucket.parsed) bucket.failed = bucket.failed || "Сервер вернул досье в неожиданном виде.";
              return;
            }
            if (event === "error") bucket.failed = str(data.message) || "Ошибка разбора.";
          },
        );
      } catch (error) {
        if (isAbort(error) || gen !== generation.current) return;
        bucket.failed = humanError(error);
      }
      if (gen !== generation.current) return;
      const ready = bucket.parsed;
      const failed = bucket.failed;
      if (failed || !ready) {
        const message = failed || "Поток оборвался без досье.";
        setState((stateNow) => {
          const items = finishReasoning(stateNow.items);
          const has = items.some((item) => item.id === "analysis-error");
          return {
            ...stateNow,
            phase: "candidates",
            selectedId: null,
            items: has
              ? items
              : [...items, { id: "analysis-error", act: 2, kind: "reasoning", text: message, done: true }],
          };
        });
        return;
      }
      const dossier = ready.dossier;
      const demand = ready.demand;
      const sliders: SliderState = {
        price: demand.price,
        share: demand.share,
        launchYear: demand.launchYear,
      };
      setState((stateNow) => ({
        ...stateNow,
        phase: "report",
        selectedId: candidateId,
        items: finishReasoning(stateNow.items),
        sliders,
        defaults: sliders,
        candidates: stateNow.candidates.map((item) => (item.id === candidateId ? { ...item, dossier, demand } : item)),
      }));
    },
    [arm],
  );

  const setSliders = useCallback((sliders: SliderState) => {
    setState((current) => ({ ...current, sliders }));
  }, []);

  return { ...state, search, select, setSliders };
}
