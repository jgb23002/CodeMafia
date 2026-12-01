// @vitest-environment node
import { build } from 'vite';
import type { Rollup } from 'vite';
import { describe, expect, it } from 'vitest';

/*
 * "No exposed answer keys" (tracker CM-14-GA-1): the website players download must
 * not contain challenge answers. The browser mock (mockApi.ts) holds demo answers,
 * so a production build must leave it out unless VITE_USE_MOCK_API=true.
 */

// Answers that appear only in the mock's answer data, never in prompts or UI text.
// Matched as quoted string literals so minified library code can't cause a false hit.
const ANSWER_ONLY = ['2K7A', 'HELLO', '1,2,4'];
const asLiteral = (answer: string) => new RegExp(`["'\`]${answer}["'\`]`);

function frontendRoot(): string {
  const path = decodeURIComponent(new URL('../../', import.meta.url).pathname);
  return /^\/[A-Za-z]:\//.test(path) ? path.slice(1) : path; // Windows: /C:/... -> C:/...
}

/** Production build, as `npm run build` makes it. `mockOn` forces the mock flag on (control). */
async function bundledCode(mockOn: boolean): Promise<string> {
  const root = frontendRoot();
  const result = await build({
    root,
    configFile: `${root}vite.config.ts`,
    mode: 'production',
    logLevel: 'silent',
    ...(mockOn ? { define: { 'import.meta.env.VITE_USE_MOCK_API': JSON.stringify('true') } } : {}),
    build: { write: false, minify: true },
  });
  const outputs = (Array.isArray(result) ? result : [result]) as Rollup.RollupOutput[];
  return outputs
    .flatMap((output) => output.output)
    .map((file) => (file.type === 'chunk' ? file.code : String(file.source)))
    .join('\n');
}

describe('production bundle', () => {
  it('contains no challenge answers in a normal build (mock flag unset or false)', async () => {
    const code = await bundledCode(false);
    for (const answer of ANSWER_ONLY) expect(code).not.toMatch(asLiteral(answer));
  }, 120_000);

  it('would contain them if the mock were enabled (proves the check can detect a leak)', async () => {
    const code = await bundledCode(true);
    expect(ANSWER_ONLY.some((answer) => asLiteral(answer).test(code))).toBe(true);
  }, 120_000);
});
