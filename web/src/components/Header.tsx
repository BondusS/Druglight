import type { Phase } from "../stub/types";

const PHASE_LABEL: Record<Phase, string> = {
  idle: "ожидание",
  searching: "поиск",
  error: "ошибка",
  candidates: "выпуск",
  analyzing: "досье",
  report: "отчёт готов",
};

type HeaderProps = {
  phase: Phase;
  navOpen: boolean;
  onToggleNav: () => void;
};

export function Header({ phase, navOpen, onToggleNav }: HeaderProps) {
  return (
    <header className="topbar">
      <div className="brand">
        <RadarMark />
        <div>
          <h1>Druglight</h1>
          <p>радар молекул</p>
        </div>
      </div>
      <div className="snapshot-row" aria-label="Учебные срезы">
        <span>срез A · 21.11.2025</span>
        <span>срез B · 21.11.2026</span>
      </div>
      <div className="top-actions">
        <span className={`phase-pill is-${phase}`}>{PHASE_LABEL[phase]}</span>
        <button
          type="button"
          className="nav-toggle"
          aria-expanded={navOpen}
          onClick={onToggleNav}
        >
          Настройки
        </button>
      </div>
    </header>
  );
}

function RadarMark() {
  return (
    <svg className="radar" viewBox="0 0 48 48" aria-hidden="true">
      <circle className="ring" cx="24" cy="24" r="18" />
      <circle className="ring inner" cx="24" cy="24" r="11" />
      <circle className="core" cx="24" cy="24" r="2.1" />
      <g className="sweep">
        <path d="M24 24 L24 6 A18 18 0 0 1 39.6 16.2 Z" />
      </g>
      <circle className="blip" cx="33" cy="16" r="1.7" />
    </svg>
  );
}
