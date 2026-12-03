type ReasoningBlockProps = {
  text: string;
  done: boolean;
};

export function ReasoningBlock({ text, done }: ReasoningBlockProps) {
  return (
    <article className="reasoning">
      <p className="who">Druglight</p>
      <p className="reasoning-text">
        {text}
        {done ? null : <span className="caret" aria-hidden="true" />}
      </p>
    </article>
  );
}
