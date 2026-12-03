import type { SliderState } from "../stub/types";
import { formatPct, formatRub } from "../stub/format";

type ScenarioSlidersProps = {
  value: SliderState;
  onChange: (value: SliderState) => void;
};

export function ScenarioSliders({ value, onChange }: ScenarioSlidersProps) {
  return (
    <div className="sliders">
      <label>
        <span>Чистая цена</span>
        <strong>{formatRub(value.price)}</strong>
        <input
          type="range"
          min={10_000}
          max={80_000}
          step={1_000}
          value={value.price}
          onChange={(event) => onChange({ ...value, price: Number(event.target.value) })}
        />
      </label>
      <label>
        <span>Доля назначений</span>
        <strong>{formatPct(value.share)}</strong>
        <input
          type="range"
          min={5}
          max={60}
          step={1}
          value={Math.round(value.share * 100)}
          onChange={(event) => onChange({ ...value, share: Number(event.target.value) / 100 })}
        />
      </label>
      <label>
        <span>Год выхода</span>
        <strong>{value.launchYear}</strong>
        <input
          type="range"
          min={2025}
          max={2030}
          step={1}
          value={value.launchYear}
          onChange={(event) => onChange({ ...value, launchYear: Number(event.target.value) })}
        />
      </label>
    </div>
  );
}
