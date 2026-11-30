export type DiffLine = { kind: 'same' | 'add' | 'remove'; text: string; oldNumber?: number; newNumber?: number };

export type DiffHunk = { oldStart: number; newStart: number; lines: DiffLine[] };

export type FileDiff = { hunks: DiffHunk[]; added: number; removed: number };

const MAX_CELLS = 4_000_000;

function middleOperations(before: string[], after: string[]): ('same' | 'add' | 'remove')[] {
  const n = before.length;
  const m = after.length;
  if (n === 0 || m === 0 || n * m > MAX_CELLS) {
    return [...Array<'remove'>(n).fill('remove'), ...Array<'add'>(m).fill('add')];
  }
  const width = m + 1;
  const table = new Uint32Array((n + 1) * width);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      table[i * width + j] =
        before[i] === after[j]
          ? table[(i + 1) * width + j + 1]! + 1
          : Math.max(table[(i + 1) * width + j]!, table[i * width + j + 1]!);
    }
  }
  const operations: ('same' | 'add' | 'remove')[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (before[i] === after[j]) {
      operations.push('same');
      i++;
      j++;
    } else if (table[(i + 1) * width + j]! >= table[i * width + j + 1]!) {
      operations.push('remove');
      i++;
    } else {
      operations.push('add');
      j++;
    }
  }
  while (i++ < n) {
    operations.push('remove');
  }
  while (j++ < m) {
    operations.push('add');
  }
  return operations;
}

export function diffLines(beforeText: string, afterText: string, context = 3): FileDiff {
  const before = beforeText.split('\n');
  const after = afterText.split('\n');
  let prefix = 0;
  while (prefix < before.length && prefix < after.length && before[prefix] === after[prefix]) {
    prefix++;
  }
  let suffix = 0;
  while (
    suffix < before.length - prefix &&
    suffix < after.length - prefix &&
    before[before.length - 1 - suffix] === after[after.length - 1 - suffix]
  ) {
    suffix++;
  }

  const operations = [
    ...Array<'same'>(prefix).fill('same'),
    ...middleOperations(before.slice(prefix, before.length - suffix), after.slice(prefix, after.length - suffix)),
    ...Array<'same'>(suffix).fill('same'),
  ];

  const lines: DiffLine[] = [];
  let oldNumber = 1;
  let newNumber = 1;
  let added = 0;
  let removed = 0;
  for (const kind of operations) {
    if (kind === 'same') {
      lines.push({ kind, text: after[newNumber - 1]!, oldNumber, newNumber });
      oldNumber++;
      newNumber++;
    } else if (kind === 'remove') {
      lines.push({ kind, text: before[oldNumber - 1]!, oldNumber });
      oldNumber++;
      removed++;
    } else {
      lines.push({ kind, text: after[newNumber - 1]!, newNumber });
      newNumber++;
      added++;
    }
  }

  const hunks: DiffHunk[] = [];
  let current: DiffHunk | null = null;
  let lastChange = -Infinity;
  lines.forEach((line, index) => {
    if (line.kind === 'same') {
      return;
    }
    const start = Math.max(0, index - context);
    if (current && start <= lastChange + context + 1) {
      for (let k = lastChange + 1; k <= index; k++) {
        current.lines.push(lines[k]!);
      }
    } else {
      if (current) {
        current.lines.push(...lines.slice(lastChange + 1, Math.min(lines.length, lastChange + 1 + context)));
      }
      const first = lines[start]!;
      current = {
        oldStart: first.oldNumber ?? first.newNumber ?? 1,
        newStart: first.newNumber ?? first.oldNumber ?? 1,
        lines: lines.slice(start, index + 1),
      };
      hunks.push(current);
    }
    lastChange = index;
  });
  if (current) {
    (current as DiffHunk).lines.push(...lines.slice(lastChange + 1, Math.min(lines.length, lastChange + 1 + context)));
  }

  return { hunks, added, removed };
}
