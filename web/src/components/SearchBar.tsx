import { PERIODS } from "../stub/periods";

type SearchBarProps = {
  disease: string;
  periodId: string;
  hint: string;
  onDisease: (value: string) => void;
  onPeriod: (id: string) => void;
  onSearch: () => void;
};

export function SearchBar({ disease, periodId, hint, onDisease, onPeriod, onSearch }: SearchBarProps) {
  return (
    <form
      className="search"
      onSubmit={(event) => {
        event.preventDefault();
        onSearch();
      }}
    >
      <label className="search-field">
        <span className="sr-only">Заболевание</span>
        <input
          type="text"
          value={disease}
          placeholder="Рак предстательной железы"
          onChange={(event) => onDisease(event.target.value)}
        />
      </label>
      <div className="periods" role="group" aria-label="Период">
        {PERIODS.map((period) => (
          <button
            key={period.id}
            type="button"
            className={period.id === periodId ? "is-on" : ""}
            aria-pressed={period.id === periodId}
            onClick={() => onPeriod(period.id)}
          >
            <strong>{period.label}</strong>
            <span>{period.range}</span>
          </button>
        ))}
      </div>
      <button type="submit" className="search-go">
        Поиск
      </button>
      {hint ? <p className="search-hint">{hint}</p> : null}
    </form>
  );
}
