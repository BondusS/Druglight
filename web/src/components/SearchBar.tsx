type SearchBarProps = {
  disease: string;
  hint: string;
  onDisease: (value: string) => void;
  onSearch: () => void;
};

export function SearchBar({ disease, hint, onDisease, onSearch }: SearchBarProps) {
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
      <button type="submit" className="search-go">
        Поиск
      </button>
      {hint ? <p className="search-hint">{hint}</p> : null}
    </form>
  );
}
