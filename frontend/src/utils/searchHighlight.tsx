import type { ReactNode } from 'react';

/** Render text with <mark> spans for fuse.js index ranges [start, end] inclusive. */
export function renderHighlightedText(
  text: string,
  indices: ReadonlyArray<readonly [number, number]> | undefined,
): ReactNode {
  if (!text || !indices?.length) {
    return text;
  }

  const ranges = [...indices]
    .map(([start, end]) => [start, end] as [number, number])
    .sort((left, right) => left[0] - right[0]);

  const parts: ReactNode[] = [];
  let cursor = 0;

  for (const [start, end] of ranges) {
    if (start > cursor) {
      parts.push(text.slice(cursor, start));
    }
    parts.push(
      <mark key={`${start}-${end}`} className="searchMark">
        {text.slice(start, end + 1)}
      </mark>,
    );
    cursor = end + 1;
  }

  if (cursor < text.length) {
    parts.push(text.slice(cursor));
  }

  return parts;
}

export function basenameFromPath(filePath: string): string {
  if (!filePath) return '';
  const normalized = filePath.replace(/\\/g, '/');
  return normalized.split('/').pop() ?? filePath;
}

export function snippetAroundMatch(
  bodyMarkdown: string,
  indices: ReadonlyArray<readonly [number, number]> | undefined,
  maxLength: number = 72,
): string {
  if (!bodyMarkdown.trim()) return '';
  const plain = bodyMarkdown.replace(/\s+/g, ' ').trim();
  if (!indices?.length) {
    return plain.length <= maxLength ? plain : `${plain.slice(0, maxLength)}…`;
  }
  const [start] = indices[0] ?? [0, 0];
  const half = Math.floor(maxLength / 2);
  const sliceStart = Math.max(0, start - half);
  const sliceEnd = Math.min(plain.length, sliceStart + maxLength);
  let snippet = plain.slice(sliceStart, sliceEnd);
  if (sliceStart > 0) snippet = `…${snippet}`;
  if (sliceEnd < plain.length) snippet = `${snippet}…`;
  return snippet;
}
