type ToolCallProps = {
  name: string;
  detail: string;
  status: "running" | "done";
  result: string;
};

export function ToolCall({ name, detail, status, result }: ToolCallProps) {
  return (
    <article className={`tool is-${status}`}>
      <header>
        <span className="tool-dot" aria-hidden="true" />
        <code>{name}</code>
        <span className="tool-status">{status === "running" ? "идёт" : "готово"}</span>
      </header>
      <p className="tool-detail">{detail}</p>
      {status === "done" ? <p className="tool-result">{result}</p> : null}
    </article>
  );
}
