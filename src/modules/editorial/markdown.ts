import { isSafeLinkHref } from '@/lib/media-url';

export type MarkdownInlineNode =
  | { type: 'text'; text: string }
  | { type: 'strong'; children: MarkdownInlineNode[] }
  | { type: 'em'; children: MarkdownInlineNode[] }
  | { type: 'link'; label: MarkdownInlineNode[]; href: string };

export type MarkdownBlockNode =
  | { type: 'heading'; level: 1 | 2 | 3; children: MarkdownInlineNode[] }
  | { type: 'paragraph'; children: MarkdownInlineNode[] }
  | { type: 'list'; ordered: boolean; items: MarkdownInlineNode[][] }
  | { type: 'blockquote'; paragraphs: MarkdownInlineNode[][] }
  | { type: 'hr' };

export interface FaqSectionNode {
  type: 'faq-item';
  question: MarkdownInlineNode[];
  body: MarkdownBlockNode[];
}

export type FaqRenderNode =
  | { type: 'block'; block: MarkdownBlockNode }
  | FaqSectionNode;

function pushText(nodes: MarkdownInlineNode[], text: string): void {
  if (!text) {
    return;
  }
  const last = nodes[nodes.length - 1];
  if (last && last.type === 'text') {
    last.text += text;
    return;
  }
  nodes.push({ type: 'text', text });
}

function appendInlineNodes(target: MarkdownInlineNode[], incoming: MarkdownInlineNode[]): void {
  for (const node of incoming) {
    if (node.type === 'text') {
      pushText(target, node.text);
    } else {
      target.push(node);
    }
  }
}

/**
 * Finds the closing `]` for a `[` at `openIdx` (respecting backslash escapes)
 * and the balanced closing `)` for `(` at `closeBracket + 1`.
 */
function parseMarkdownLinkSpan(
  input: string,
  openIdx: number,
): { rawLabel: string; rawHref: string; nextIdx: number } | null {
  let bracketDepth = 1;
  let idx = openIdx + 1;

  while (idx < input.length && bracketDepth > 0) {
    if (input[idx] === '\\' && idx + 1 < input.length) {
      idx += 2;
      continue;
    }
    if (input[idx] === '[') {
      bracketDepth += 1;
    } else if (input[idx] === ']') {
      bracketDepth -= 1;
      if (bracketDepth === 0) {
        break;
      }
    }
    idx += 1;
  }

  if (bracketDepth !== 0 || input[idx + 1] !== '(') {
    return null;
  }

  const closeBracket = idx;
  let parenDepth = 1;
  let hrefIdx = closeBracket + 2;

  while (hrefIdx < input.length && parenDepth > 0) {
    if (input[hrefIdx] === '\\' && hrefIdx + 1 < input.length) {
      hrefIdx += 2;
      continue;
    }
    if (input[hrefIdx] === '(') {
      parenDepth += 1;
    } else if (input[hrefIdx] === ')') {
      parenDepth -= 1;
      if (parenDepth === 0) {
        return {
          rawLabel: input.slice(openIdx + 1, closeBracket),
          rawHref: input.slice(closeBracket + 2, hrefIdx).trim(),
          nextIdx: hrefIdx + 1,
        };
      }
    }
    hrefIdx += 1;
  }

  return null;
}

/**
 * Parses inline markdown (`***bold italic***`, `**strong**`, `*em*`, `[label](href)`) strictly without HTML.
 * Unsafe links (e.g. `javascript:`, `data:`) are stripped down to their inline-parsed label nodes.
 */
export function parseInlineMarkdown(input: string, depth = 0): MarkdownInlineNode[] {
  if (!input) {
    return [];
  }
  if (depth > 4) {
    return [{ type: 'text', text: input }];
  }

  const nodes: MarkdownInlineNode[] = [];
  let i = 0;

  while (i < input.length) {
    // Escaped character
    if (input[i] === '\\' && i + 1 < input.length) {
      pushText(nodes, input[i + 1]!);
      i += 2;
      continue;
    }

    // Link: [label](href) with balanced parentheses & unclosed [ safety
    if (input[i] === '[') {
      const linkSpan = parseMarkdownLinkSpan(input, i);
      if (linkSpan) {
        const parsedLabel = parseInlineMarkdown(linkSpan.rawLabel, depth + 1);
        if (isSafeLinkHref(linkSpan.rawHref)) {
          nodes.push({
            type: 'link',
            label:
              parsedLabel.length > 0
                ? parsedLabel
                : [{ type: 'text', text: linkSpan.rawHref }],
            href: linkSpan.rawHref,
          });
        } else if (parsedLabel.length > 0) {
          // Strip unsafe link protocol and preserve formatted inline label without <a>
          appendInlineNodes(nodes, parsedLabel);
        } else {
          pushText(nodes, linkSpan.rawLabel);
        }
        i = linkSpan.nextIdx;
        continue;
      }
    }

    // Bold + Italic: ***text*** or ___text___
    if (
      (input.startsWith('***', i) || input.startsWith('___', i)) &&
      input.length > i + 6
    ) {
      const delimiter = input.slice(i, i + 3);
      const closeIdx = input.indexOf(delimiter, i + 3);
      if (closeIdx > i + 3) {
        const inner = input.slice(i + 3, closeIdx);
        nodes.push({
          type: 'strong',
          children: [
            {
              type: 'em',
              children: parseInlineMarkdown(inner, depth + 1),
            },
          ],
        });
        i = closeIdx + 3;
        continue;
      }
    }

    // Strong: **text** or __text__
    if (
      (input.startsWith('**', i) || input.startsWith('__', i)) &&
      input.length > i + 4
    ) {
      const delimiter = input.slice(i, i + 2);
      const closeIdx = input.indexOf(delimiter, i + 2);
      if (closeIdx > i + 2) {
        const inner = input.slice(i + 2, closeIdx);
        nodes.push({
          type: 'strong',
          children: parseInlineMarkdown(inner, depth + 1),
        });
        i = closeIdx + 2;
        continue;
      }
    }

    // Emphasis: *text* or _text_
    if ((input[i] === '*' || input[i] === '_') && input.length > i + 2) {
      const delimiter = input[i]!;
      const prevChar = i > 0 ? input[i - 1]! : ' ';
      const nextChar = input[i + 1]!;
      const canOpen =
        delimiter === '*'
          ? !/\s/.test(nextChar)
          : !/[a-zA-Z0-9]/.test(prevChar) && !/\s/.test(nextChar);

      if (canOpen) {
        const closeIdx = input.indexOf(delimiter, i + 1);
        if (closeIdx > i + 1 && !/\s/.test(input[closeIdx - 1]!)) {
          const afterClose = closeIdx + 1 < input.length ? input[closeIdx + 1]! : ' ';
          const canClose = delimiter === '*' || !/[a-zA-Z0-9]/.test(afterClose);
          if (canClose) {
            const inner = input.slice(i + 1, closeIdx);
            nodes.push({
              type: 'em',
              children: parseInlineMarkdown(inner, depth + 1),
            });
            i = closeIdx + 1;
            continue;
          }
        }
      }
    }

    pushText(nodes, input[i]!);
    i += 1;
  }

  return nodes;
}

/**
 * Parses a restricted Markdown subset into a typed block AST.
 * Raw HTML is never parsed as DOM and remains literal escaped text in React.
 */
export function parseStrictMarkdown(markdown: string): MarkdownBlockNode[] {
  const normalized = markdown.replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  const blocks: MarkdownBlockNode[] = [];
  let idx = 0;

  const isBlockStart = (line: string): boolean => {
    const trimmed = line.trim();
    if (!trimmed) return true;
    if (/^#{1,3}\s+/.test(trimmed)) return true;
    if (/^(?:---+|[*]{3,})$/.test(trimmed)) return true;
    if (/^>\s?/.test(trimmed)) return true;
    if (/^[-*]\s+/.test(trimmed)) return true;
    if (/^\d+\.\s+/.test(trimmed)) return true;
    return false;
  };

  while (idx < lines.length) {
    const rawLine = lines[idx]!;
    const trimmed = rawLine.trim();

    if (!trimmed) {
      idx += 1;
      continue;
    }

    // Horizontal rule
    if (/^(?:---+|[*]{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      idx += 1;
      continue;
    }

    // Heading h1 - h3
    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1]!.length as 1 | 2 | 3;
      blocks.push({
        type: 'heading',
        level,
        children: parseInlineMarkdown(headingMatch[2]!.trim()),
      });
      idx += 1;
      continue;
    }

    // Blockquote
    if (/^>\s?/.test(trimmed)) {
      const quoteLines: string[] = [];
      while (idx < lines.length && /^>\s?/.test(lines[idx]!.trim())) {
        quoteLines.push(lines[idx]!.trim().replace(/^>\s?/, ''));
        idx += 1;
      }
      const paragraphs = quoteLines
        .join('\n')
        .split(/\n{2,}/)
        .map((chunk) => chunk.trim().replace(/\n+/g, ' '))
        .filter(Boolean)
        .map((chunk) => parseInlineMarkdown(chunk));

      if (paragraphs.length > 0) {
        blocks.push({ type: 'blockquote', paragraphs });
      }
      continue;
    }

    // Unordered list (supports multi-line item continuation)
    if (/^[-*]\s+/.test(trimmed)) {
      const items: MarkdownInlineNode[][] = [];
      while (idx < lines.length && /^[-*]\s+/.test(lines[idx]!.trim())) {
        const parts = [lines[idx]!.trim().replace(/^[-*]\s+/, '')];
        idx += 1;
        while (idx < lines.length && !isBlockStart(lines[idx]!)) {
          parts.push(lines[idx]!.trim());
          idx += 1;
        }
        items.push(parseInlineMarkdown(parts.join(' ')));
      }
      blocks.push({ type: 'list', ordered: false, items });
      continue;
    }

    // Ordered list (supports multi-line item continuation)
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: MarkdownInlineNode[][] = [];
      while (idx < lines.length && /^\d+\.\s+/.test(lines[idx]!.trim())) {
        const parts = [lines[idx]!.trim().replace(/^\d+\.\s+/, '')];
        idx += 1;
        while (idx < lines.length && !isBlockStart(lines[idx]!)) {
          parts.push(lines[idx]!.trim());
          idx += 1;
        }
        items.push(parseInlineMarkdown(parts.join(' ')));
      }
      blocks.push({ type: 'list', ordered: true, items });
      continue;
    }

    // Paragraph (join consecutive non-empty non-block lines)
    const paraLines: string[] = [];
    while (idx < lines.length && !isBlockStart(lines[idx]!)) {
      paraLines.push(lines[idx]!.trim());
      idx += 1;
    }
    if (paraLines.length > 0) {
      blocks.push({
        type: 'paragraph',
        children: parseInlineMarkdown(paraLines.join(' ')),
      });
    } else {
      idx += 1;
    }
  }

  return blocks;
}

/**
 * Groups `###` headings and their following blocks into accordion FAQ items (`<details>/<summary>`).
 */
export function buildFaqRenderNodes(blocks: MarkdownBlockNode[]): FaqRenderNode[] {
  const result: FaqRenderNode[] = [];
  let currentFaq: FaqSectionNode | null = null;

  for (const block of blocks) {
    if (block.type === 'heading' && block.level === 3) {
      if (currentFaq) {
        result.push(currentFaq);
      }
      currentFaq = {
        type: 'faq-item',
        question: block.children,
        body: [],
      };
      continue;
    }

    if (
      currentFaq &&
      ((block.type === 'heading' && (block.level === 1 || block.level === 2)) ||
        block.type === 'hr')
    ) {
      result.push(currentFaq);
      currentFaq = null;
      result.push({ type: 'block', block });
      continue;
    }

    if (currentFaq) {
      currentFaq.body.push(block);
    } else {
      result.push({ type: 'block', block });
    }
  }

  if (currentFaq) {
    result.push(currentFaq);
  }

  return result;
}
