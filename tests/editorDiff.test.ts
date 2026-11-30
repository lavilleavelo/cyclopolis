import { describe, expect, it } from 'vitest';
import { diffLines } from '~/helpers/editor/diff';

const numbered = (count: number) => Array.from({ length: count }, (_, index) => `ligne ${index + 1}`);

describe('diffLines', () => {
  it('returns no hunk for identical text', () => {
    expect(diffLines('a\nb', 'a\nb')).toEqual({ hunks: [], added: 0, removed: 0 });
  });

  it('shows a changed line with three lines of context', () => {
    const before = numbered(20);
    const after = [...before];
    after[9] = 'ligne 10 modifiée';
    const diff = diffLines(before.join('\n'), after.join('\n'));
    expect(diff.added).toBe(1);
    expect(diff.removed).toBe(1);
    expect(diff.hunks).toHaveLength(1);
    expect(diff.hunks[0]!.newStart).toBe(7);
    expect(diff.hunks[0]!.lines.map((line) => `${line.kind}:${line.text}`)).toEqual([
      'same:ligne 7',
      'same:ligne 8',
      'same:ligne 9',
      'remove:ligne 10',
      'add:ligne 10 modifiée',
      'same:ligne 11',
      'same:ligne 12',
      'same:ligne 13',
    ]);
  });

  it('splits distant changes into separate hunks and merges close ones', () => {
    const before = numbered(40);
    const after = [...before];
    after[2] = 'x';
    after[5] = 'y';
    after[30] = 'z';
    const diff = diffLines(before.join('\n'), after.join('\n'));
    expect(diff.hunks).toHaveLength(2);
    expect(diff.hunks[1]!.lines.filter((line) => line.kind === 'add').map((line) => line.text)).toEqual(['z']);
  });

  it('numbers added lines in the new file', () => {
    const diff = diffLines('a\nb\nc', 'a\nb\nnouveau\nc');
    const added = diff.hunks[0]!.lines.find((line) => line.kind === 'add');
    expect(added).toEqual({ kind: 'add', text: 'nouveau', newNumber: 3 });
  });
});
