type PromptBadgeProps = {
  blocks: number;
};

function blocksWord(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return "блок";
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return "блока";
  return "блоков";
}

export function PromptBadge({ blocks }: PromptBadgeProps) {
  return (
    <div className="prompt-badge" role="note">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="5" y="11" width="14" height="9" rx="1.5" />
        <path d="M8 11V8a4 4 0 0 1 8 0v3" />
      </svg>
      <div>
        <strong>Системный промпт собран</strong>
        <p>
          структурированный JSON · {blocks} {blocksWord(blocks)} · query, candidate, instructions · содержимое скрыто
        </p>
      </div>
    </div>
  );
}
