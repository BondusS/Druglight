type PromptBadgeProps = {
  blocks: number;
};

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
          структурированный JSON · {blocks} блока · query, candidate, instructions · содержимое скрыто
        </p>
      </div>
    </div>
  );
}
