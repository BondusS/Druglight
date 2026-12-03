import { useCallback, useRef, useState } from "react";
import { buildContextPack } from "../stub/contextPack";
import { periodById } from "../stub/periods";
import { decide } from "../stub/recommend";
import { resolveScenario } from "../stub/scenario";
import { buildAct1, buildAct2, isAbortError, type ScriptStep } from "../stub/script";
import type { Candidate, Phase, SliderState, TranscriptItem } from "../stub/types";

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

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("aborted", "AbortError"));
    };
    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

async function play(
  steps: ScriptStep[],
  generation: number,
  current: () => number,
  signal: AbortSignal,
  push: (item: TranscriptItem) => void,
  patch: (id: string, text: string, done: boolean) => void,
  finish: (id: string, result: string) => void,
) {
  const reduced = prefersReducedMotion();
  for (const step of steps) {
    if (signal.aborted || generation !== current()) throw new DOMException("aborted", "AbortError");
    if (step.kind === "prompt") {
      push({ id: step.id, act: 2, kind: "prompt", blocks: step.blocks });
      await sleep(reduced ? 0 : 320, signal);
      continue;
    }
    if (step.kind === "reasoning") {
      push({ id: step.id, act: step.act, kind: "reasoning", text: "", done: false });
      if (reduced) {
        patch(step.id, step.text, true);
        continue;
      }
      const parts = step.text.split(/(\s+)/);
      const tick = Math.max(14, Math.min(34, 1700 / Math.max(parts.length, 1)));
      let shown = "";
      for (const part of parts) {
        if (generation !== current()) throw new DOMException("aborted", "AbortError");
        shown += part;
        patch(step.id, shown, false);
        await sleep(tick, signal);
      }
      patch(step.id, step.text, true);
      continue;
    }
    push({
      id: step.id,
      act: step.act,
      kind: "tool",
      name: step.name,
      detail: step.detail,
      status: "running",
      result: "",
    });
    await sleep(reduced ? 0 : step.runMs, signal);
    if (generation !== current()) throw new DOMException("aborted", "AbortError");
    finish(step.id, step.result);
  }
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

  const push = useCallback((gen: number, item: TranscriptItem) => {
    if (gen !== generation.current) return;
    setState((current) => ({ ...current, items: [...current.items, item] }));
  }, []);

  const patchReasoning = useCallback((gen: number, id: string, text: string, done: boolean) => {
    if (gen !== generation.current) return;
    setState((current) => ({
      ...current,
      items: current.items.map((item) =>
        item.kind === "reasoning" && item.id === id ? { ...item, text, done } : item,
      ),
    }));
  }, []);

  const finishTool = useCallback((gen: number, id: string, result: string) => {
    if (gen !== generation.current) return;
    setState((current) => ({
      ...current,
      items: current.items.map((item) =>
        item.kind === "tool" && item.id === id ? { ...item, status: "done", result } : item,
      ),
    }));
  }, []);

  const search = useCallback(
    async (disease: string, periodId: string) => {
      const trimmed = disease.trim();
      if (!trimmed) return;
      const { controller, gen } = arm();
      const bundle = resolveScenario(trimmed);
      setState({
        phase: "searching",
        disease: trimmed,
        periodId,
        items: [],
        candidates: bundle.candidates,
        selectedId: null,
        sliders: emptySliders,
        defaults: emptySliders,
      });
      try {
        await play(
          buildAct1(bundle, periodById(periodId)),
          gen,
          () => generation.current,
          controller.signal,
          (item) => push(gen, item),
          (id, text, done) => patchReasoning(gen, id, text, done),
          (id, result) => finishTool(gen, id, result),
        );
        if (gen === generation.current) {
          setState((current) => ({ ...current, phase: "candidates" }));
        }
      } catch (error) {
        if (!isAbortError(error)) throw error;
      }
    },
    [arm, finishTool, patchReasoning, push],
  );

  const select = useCallback(
    async (candidateId: string, instructions: string) => {
      const current = stateRef.current;
      if (current.phase === "idle" || current.phase === "searching") return;
      if (current.selectedId === candidateId && (current.phase === "analyzing" || current.phase === "report")) {
        return;
      }
      const candidate = current.candidates.find((item) => item.id === candidateId);
      if (!candidate) return;
      const { controller, gen } = arm();
      const sliders: SliderState = {
        price: candidate.demand.price,
        share: candidate.demand.share,
        launchYear: candidate.demand.launchYear,
      };
      const period = periodById(current.periodId);
      const blocks = buildContextPack({
        disease: current.disease,
        periodLabel: `${period.label} ${period.range}`,
        candidateId: candidate.id,
        candidateName: candidate.name,
        instructions,
      }).blockCount;
      const demand = {
        eligible: candidate.demand.eligible,
        access: candidate.demand.access,
        months: candidate.demand.months,
        packsPerMonth: candidate.demand.packsPerMonth,
        price: sliders.price,
        share: sliders.share,
        launchYear: sliders.launchYear,
      };
      const decision = decide(
        candidate.dossier.baseAction,
        candidate.dossier.basis,
        candidate.dossier.risk,
        candidate.dossier.revisionText,
        demand,
        instructions,
      );
      setState((prev) => ({
        ...prev,
        phase: "analyzing",
        selectedId: candidate.id,
        sliders,
        defaults: sliders,
        items: prev.items.filter((item) => item.act === 1),
      }));
      try {
        await play(
          buildAct2(candidate, instructions, blocks, demand, decision),
          gen,
          () => generation.current,
          controller.signal,
          (item) => push(gen, item),
          (id, text, done) => patchReasoning(gen, id, text, done),
          (id, result) => finishTool(gen, id, result),
        );
        if (gen === generation.current) {
          setState((prev) => ({ ...prev, phase: "report" }));
        }
      } catch (error) {
        if (!isAbortError(error)) throw error;
      }
    },
    [arm, finishTool, patchReasoning, push],
  );

  const setSliders = useCallback((sliders: SliderState) => {
    setState((current) => ({ ...current, sliders }));
  }, []);

  return { ...state, search, select, setSliders };
}
