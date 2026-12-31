import { describe, expect, it } from 'vitest';
import { jsonTokens } from '~/helpers/editor/json-tokens';

describe('JSON highlighting', () => {
  it('distinguishes keys, quoted values, numbers and literals without changing the source', () => {
    const source = '{\r\n\t"nom" : "Rue \\"A\\" : 123 <b>", "points": [-4.5e+2, 0, true, false, null]\r\n}\r\n';
    const tokens = jsonTokens(source);
    expect(tokens.map((token) => token.text).join('')).toBe(source);
    expect(tokens.filter((token) => token.kind !== 'plain')).toEqual([
      { kind: 'key', text: '"nom"' },
      { kind: 'string', text: '"Rue \\"A\\" : 123 <b>"' },
      { kind: 'key', text: '"points"' },
      { kind: 'number', text: '-4.5e+2' },
      { kind: 'number', text: '0' },
      { kind: 'literal', text: 'true' },
      { kind: 'literal', text: 'false' },
      { kind: 'literal', text: 'null' },
    ]);
  });

  it('keeps individual diff lines intact', () => {
    for (const line of ['', '  },', '\t[4.84, 45.75],', '  "name": "</code>",']) {
      expect(
        jsonTokens(line)
          .map((token) => token.text)
          .join(''),
      ).toBe(line);
    }
  });
});
