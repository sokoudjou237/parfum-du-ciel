import * as React from 'react';
import Link from 'next/link';
import { ChevronDown } from 'lucide-react';
import { isExternalHttpHref } from '@/lib/media-url';
import {
  buildFaqRenderNodes,
  parseStrictMarkdown,
  type MarkdownBlockNode,
  type MarkdownInlineNode,
} from '@/modules/editorial';

function renderInlineNodes(
  nodes: MarkdownInlineNode[],
  keyPrefix: string,
  options: { allowLinks?: boolean } = {},
): React.ReactNode[] {
  const allowLinks = options.allowLinks ?? true;

  return nodes.map((node, index) => {
    const key = `${keyPrefix}-${index}`;
    switch (node.type) {
      case 'text':
        return <React.Fragment key={key}>{node.text}</React.Fragment>;
      case 'strong':
        return (
          <strong key={key} className="font-semibold text-[#18181B]">
            {renderInlineNodes(node.children, key, options)}
          </strong>
        );
      case 'em':
        return (
          <em key={key} className="italic">
            {renderInlineNodes(node.children, key, options)}
          </em>
        );
      case 'link': {
        if (!allowLinks) {
          return (
            <span key={key}>
              {renderInlineNodes(node.label, key, { allowLinks: false })}
            </span>
          );
        }

        const className =
          'focus-ring-light font-semibold text-[#7E5E16] underline underline-offset-4 hover:text-[#18181B]';
        if (node.href.startsWith('/')) {
          return (
            <Link key={key} href={node.href} className={className}>
              {renderInlineNodes(node.label, key, options)}
            </Link>
          );
        }
        const isExternalHttp = isExternalHttpHref(node.href);
        return (
          <a
            key={key}
            href={node.href}
            {...(isExternalHttp ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
            className={className}
          >
            {renderInlineNodes(node.label, key, options)}
          </a>
        );
      }
    }
  });
}

function renderBlock(block: MarkdownBlockNode, key: string): React.ReactNode {
  switch (block.type) {
    case 'heading': {
      if (block.level === 1) {
        return (
          <h2
            key={key}
            className="mt-8 font-serif text-[1.375rem] font-semibold leading-tight tracking-[-0.015em] text-[#18181B] first:mt-0 sm:text-[1.625rem]"
          >
            {renderInlineNodes(block.children, key)}
          </h2>
        );
      }
      if (block.level === 2) {
        return (
          <h2
            key={key}
            className="mt-8 font-serif text-[1.25rem] font-semibold leading-snug tracking-[-0.01em] text-[#18181B] first:mt-0 sm:text-[1.375rem]"
          >
            {renderInlineNodes(block.children, key)}
          </h2>
        );
      }
      return (
        <h3
          key={key}
          className="mt-6 font-serif text-[1.0625rem] font-semibold leading-snug text-[#18181B] first:mt-0 sm:text-[1.125rem]"
        >
          {renderInlineNodes(block.children, key)}
        </h3>
      );
    }
    case 'paragraph':
      return (
        <p key={key} className="text-[0.9375rem] leading-[1.65] text-[#18181B]">
          {renderInlineNodes(block.children, key)}
        </p>
      );
    case 'list': {
      const ListTag = block.ordered ? 'ol' : 'ul';
      return (
        <ListTag
          key={key}
          className={`space-y-2 pl-5 text-[0.9375rem] leading-[1.6] text-[#18181B] ${
            block.ordered ? 'list-decimal' : 'list-disc'
          }`}
        >
          {block.items.map((item, idx) => (
            <li key={`${key}-li-${idx}`}>{renderInlineNodes(item, `${key}-li-${idx}`)}</li>
          ))}
        </ListTag>
      );
    }
    case 'blockquote':
      return (
        <blockquote
          key={key}
          className="space-y-2 rounded-r-[8px] border-l-2 border-[#C5A049] bg-[#FAF9F7] px-4 py-3 text-[0.9375rem] italic leading-relaxed text-[#52525B]"
        >
          {block.paragraphs.map((para, idx) => (
            <p key={`${key}-bq-${idx}`}>{renderInlineNodes(para, `${key}-bq-${idx}`)}</p>
          ))}
        </blockquote>
      );
    case 'hr':
      return <hr key={key} className="my-6 border-0 border-t border-[#E4E2DD]" />;
  }
}

export function ContenuMarkdown({
  markdown,
  variant = 'prose',
}: {
  markdown: string;
  variant?: 'prose' | 'faq';
}) {
  const blocks = parseStrictMarkdown(markdown);

  if (variant === 'faq') {
    const nodes = buildFaqRenderNodes(blocks);
    return (
      <div className="space-y-4">
        {nodes.map((node, index) => {
          const key = `faq-${index}`;
          if (node.type === 'block') {
            return renderBlock(node.block, key);
          }

          return (
            <details
              key={key}
              className="group rounded-[12px] border border-[#E4E2DD] bg-[#FAF9F7]"
            >
              <summary className="focus-ring-light flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-3 rounded-[12px] px-4 py-3 font-serif text-[1.0625rem] font-semibold text-[#18181B] [&::-webkit-details-marker]:hidden">
                <span>
                  {renderInlineNodes(node.question, `${key}-q`, { allowLinks: false })}
                </span>
                <ChevronDown
                  aria-hidden="true"
                  strokeWidth={1.6}
                  className="h-4 w-4 shrink-0 text-[#52525B] transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none"
                />
              </summary>
              <div className="space-y-3 border-t border-[#E4E2DD] bg-[#FFFFFF] px-4 py-4">
                {node.body.map((bodyBlock, bodyIdx) =>
                  renderBlock(bodyBlock, `${key}-b-${bodyIdx}`),
                )}
              </div>
            </details>
          );
        })}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {blocks.map((block, index) => renderBlock(block, `md-${index}`))}
    </div>
  );
}
