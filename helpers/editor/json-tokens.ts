type JsonToken = { kind: 'key' | 'string' | 'number' | 'literal' | 'plain'; text: string };

// Keep punctuation and whitespace verbatim, including in partial lines of a diff.
export function jsonTokens(source: string): JsonToken[] {
  const tokens: JsonToken[] = [];
  const values = /"(?:\\.|[^"\\])*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null/g;
  let end = 0;
  for (const match of source.matchAll(values)) {
    if (match.index > end) tokens.push({ kind: 'plain', text: source.slice(end, match.index) });
    const text = match[0];
    end = match.index + text.length;
    if (text.startsWith('"')) {
      tokens.push({ kind: /^\s*:/.test(source.slice(end)) ? 'key' : 'string', text });
    } else {
      tokens.push({ kind: /^[-\d]/.test(text) ? 'number' : 'literal', text });
    }
  }
  if (end < source.length) tokens.push({ kind: 'plain', text: source.slice(end) });
  return tokens;
}
