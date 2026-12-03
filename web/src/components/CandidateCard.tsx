import type { Candidate, SourceRef } from "../stub/types";

type CandidateCardProps = {
  candidate: Candidate;
  selected: boolean;
  onSelect: (id: string) => void;
};

export function CandidateCard({ candidate, selected, onSelect }: CandidateCardProps) {
  return (
    <article className={`candidate${selected ? " is-selected" : ""}`} data-rank={candidate.rank}>
      <div className="rank" aria-hidden="true">
        {candidate.rank}
      </div>
      <div className="candidate-body">
        <header>
          <div>
            <h3>{candidate.name}</h3>
            {candidate.code ? <p className="code">{candidate.code}</p> : null}
          </div>
          {candidate.badge ? <span className="badge">{candidate.badge}</span> : null}
        </header>
        <ul className="meta">
          <li>{candidate.modality}</li>
          <li>{candidate.phase}</li>
          <li>{candidate.geography}</li>
        </ul>
        <p className="mechanism">{candidate.mechanism}</p>
        <p>{candidate.cohortLine}</p>
        <p className="signal">{candidate.signal}</p>
        <p className="why">{candidate.why}</p>
        <div className="sources">
          <SourceView source={candidate.source} />
          {candidate.extraSources.map((source) => (
            <SourceView key={source.label} source={source} />
          ))}
        </div>
        <button type="button" disabled={selected} onClick={() => onSelect(candidate.id)}>
          {selected ? "Выбран" : "Продолжить с этим"}
        </button>
      </div>
    </article>
  );
}

function SourceView({ source }: { source: SourceRef }) {
  if (source.kind === "link") {
    return (
      <a href={source.url} target="_blank" rel="noreferrer">
        {source.label}
      </a>
    );
  }
  return (
    <p className="gap">
      <span>{source.label}.</span> {source.note}
    </p>
  );
}
