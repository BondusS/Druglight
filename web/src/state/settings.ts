import { useEffect, useState } from "react";

const STORAGE_KEY = "druglight.settings";

export const MODEL_OPTIONS = ["Grok", "GPT-4.1", "Claude", "Qwen", "Локальная", "Своя"] as const;

export type Settings = {
  endpoint: string;
  model: string;
  customModel: string;
  apiKey: string;
  instructions: string;
};

const DEFAULTS: Settings = {
  endpoint: "",
  model: "Grok",
  customModel: "",
  apiKey: "",
  instructions: "",
};

function readSettings(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULTS;
    const parsed = JSON.parse(raw) as Partial<Settings>;
    return {
      endpoint: typeof parsed.endpoint === "string" ? parsed.endpoint : DEFAULTS.endpoint,
      model: typeof parsed.model === "string" ? parsed.model : DEFAULTS.model,
      customModel: typeof parsed.customModel === "string" ? parsed.customModel : DEFAULTS.customModel,
      apiKey: typeof parsed.apiKey === "string" ? parsed.apiKey : DEFAULTS.apiKey,
      instructions: typeof parsed.instructions === "string" ? parsed.instructions : DEFAULTS.instructions,
    };
  } catch {
    return DEFAULTS;
  }
}

export function modelLabel(settings: Settings): string {
  if (settings.model === "Своя") return settings.customModel.trim() || "Своя";
  return settings.model;
}

export function useSettings() {
  const [settings, setSettings] = useState<Settings>(readSettings);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  }, [settings]);

  function patch(partial: Partial<Settings>) {
    setSettings((current) => ({ ...current, ...partial }));
  }

  return { settings, patch, label: modelLabel(settings) };
}
