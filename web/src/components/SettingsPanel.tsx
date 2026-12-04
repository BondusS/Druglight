import { useState } from "react";
import { MODEL_OPTIONS, type Settings } from "../state/settings";

type SettingsPanelProps = {
  settings: Settings;
  onChange: (partial: Partial<Settings>) => void;
};

export function SettingsPanel({ settings, onChange }: SettingsPanelProps) {
  const [showKey, setShowKey] = useState(false);

  return (
    <aside className="settings">
      <p className="rail-label">Пульт</p>
      <label className="field">
        <span>API-эндпоинт</span>
        <input
          type="url"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          placeholder="https://api.example.com/v1/chat/completions"
          value={settings.endpoint}
          onChange={(event) => onChange({ endpoint: event.target.value })}
        />
      </label>
      <label className="field">
        <span>Предпочитаемая LLM</span>
        <select value={settings.model} onChange={(event) => onChange({ model: event.target.value })}>
          {MODEL_OPTIONS.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </label>
      {settings.model === "Своя" ? (
        <label className="field">
          <span>Имя модели</span>
          <input
            type="text"
            autoComplete="off"
            spellCheck={false}
            placeholder="название модели"
            value={settings.customModel}
            onChange={(event) => onChange({ customModel: event.target.value })}
          />
        </label>
      ) : null}
      <label className="field">
        <span>API-ключ</span>
        <span className="key-row">
          <input
            type={showKey ? "text" : "password"}
            autoComplete="off"
            spellCheck={false}
            placeholder="пусто — DRUGLIGHT_API_KEY"
            value={settings.apiKey}
            onChange={(event) => onChange({ apiKey: event.target.value })}
          />
          <button type="button" className="text-button" onClick={() => setShowKey((value) => !value)}>
            {showKey ? "Скрыть" : "Показать"}
          </button>
        </span>
      </label>
      <label className="field">
        <span>Особые указания</span>
        <textarea
          rows={7}
          placeholder="Что учесть в системном промпте. Например: смотреть дженерик или незанятую нишу на внутреннем рынке."
          value={settings.instructions}
          onChange={(event) => onChange({ instructions: event.target.value })}
        />
      </label>
      <p className="settings-note">
        Запрос идёт на локальный сервер Druglight, затем в OpenAI-совместимый API. Пустые поля читаются из
        DRUGLIGHT_API_BASE, DRUGLIGHT_API_KEY и DRUGLIGHT_MODEL.
      </p>
    </aside>
  );
}
