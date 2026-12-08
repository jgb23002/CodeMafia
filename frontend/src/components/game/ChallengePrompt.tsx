const FENCED_CODE = /```(?:python|py)?[ \t]*\r?\n([\s\S]*?)```/i;
const PYTHON_TOKENS = /(#[^\n]*|"[^"\n]*"|'[^'\n]*'|\b(?:if|else|for|in|not|return|while|def|print|True|False|None)\b|\b\d+\b)/g;

export function ChallengePrompt({ text, coding }: { text: string; coding: boolean }) {
  const pieces = text.split(FENCED_CODE);
  if (pieces.length === 1 && coding) {
    return <pre className="challenge-card__prompt challenge-snippet" tabIndex={0} aria-label="Challenge code"><code>{text}</code></pre>;
  }
  return <div className="challenge-prompt">
    {pieces.map((piece, index) => {
      const code = index % 2 === 1;
      if (!code && !piece.trim()) return null;
      if (!code) return <p key={index} className="challenge-card__prompt">{piece.trim()}</p>;
      return <pre key={index} className="challenge-card__prompt challenge-snippet" tabIndex={0} aria-label="Challenge code">
        <code>{piece.split(PYTHON_TOKENS).map((token, tokenIndex) => tokenIndex % 2
          ? <span key={tokenIndex} className={token.startsWith('#') ? 'code-comment' : 'code-token'}>{token}</span>
          : token)}</code>
      </pre>;
    })}
  </div>;
}
