export type LegalBlock =
  | { type: 'heading'; level: 2 | 3; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'list'; ordered: boolean; items: string[] };

/** Parses the small Markdown subset used by docs/legal: #/##/### headings, paragraphs, lists. The H1 is skipped (the top bar shows the title). */
export function parseLegal(md: string): LegalBlock[] {
  const blocks: LegalBlock[] = [];
  for (const chunk of md.split(/\n{2,}/)) {
    const lines = chunk.split('\n').filter((l) => l.trim());
    const first = lines[0];
    if (!first) continue;
    const heading = /^(#{1,3}) (.*)$/.exec(first);
    if (heading && lines.length === 1) {
      const level = heading[1]!.length;
      if (level > 1) blocks.push({ type: 'heading', level: level as 2 | 3, text: heading[2]! });
      continue;
    }
    if (lines.every((l) => /^(- |\d+\. )/.test(l))) {
      blocks.push({
        type: 'list',
        ordered: /^\d+\. /.test(first),
        items: lines.map((l) => l.replace(/^(- |\d+\. )/, '')),
      });
      continue;
    }
    blocks.push({ type: 'paragraph', text: lines.join(' ') });
  }
  return blocks;
}

/** Splits `**bold**` runs; links `[text](url)` render as their text (the docs link to each other). */
export function inlineParts(text: string): { text: string; bold: boolean }[] {
  return text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .split(/\*\*(.+?)\*\*/g)
    .map((t, i) => ({ text: t, bold: i % 2 === 1 }))
    .filter((p) => p.text);
}
