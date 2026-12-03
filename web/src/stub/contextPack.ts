type ContextInput = {
  disease: string;
  periodLabel: string;
  candidateId: string;
  candidateName: string;
  instructions: string;
};

export function buildContextPack(input: ContextInput): { blockCount: number } {
  const pack = {
    query: {
      disease: input.disease,
      period: input.periodLabel,
    },
    candidate: {
      id: input.candidateId,
      name: input.candidateName,
    },
    instructions: input.instructions,
    methodology: ["link_dossier", "prospects", "demand"],
  };
  return { blockCount: Object.keys(pack).length };
}
