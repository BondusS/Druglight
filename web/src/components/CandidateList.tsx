import type { Candidate } from "../stub/types";
import { CandidateCard } from "./CandidateCard";

type CandidateListProps = {
  candidates: Candidate[];
  selectedId: string | null;
  onSelect: (id: string) => void;
};

export function CandidateList({ candidates, selectedId, onSelect }: CandidateListProps) {
  return (
    <section className="release" aria-label="Выпуск кандидатов">
      <header className="release-head">
        <h2>Топ-5</h2>
        <p>Ранг после схлопывания алиасов. Повтор имени не занял отдельное место.</p>
      </header>
      <div className="release-list">
        {candidates.map((candidate) => (
          <CandidateCard
            key={candidate.id}
            candidate={candidate}
            selected={candidate.id === selectedId}
            onSelect={onSelect}
          />
        ))}
      </div>
    </section>
  );
}
