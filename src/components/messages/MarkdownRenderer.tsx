import hljs from 'highlight.js';
import { Check, Copy } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useI18n } from '../../i18n/I18nContext';

interface CodeBlockProps {
  language: string;
  code: string;
}

function isSafeHref(href?: string): boolean {
  if (!href) return false;
  try {
    const url = new URL(href, 'https://localhost');
    return url.protocol === 'http:' || url.protocol === 'https:' || url.protocol === 'mailto:';
  } catch {
    return false;
  }
}

function CodeBlock({ language, code }: CodeBlockProps) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);

  const highlightedParts = useMemo(() => {
    try {
      if (language && hljs.getLanguage(language)) {
        return hljs.highlight(code, { language }).value;
      }
      return hljs.highlightAuto(code).value;
    } catch {
      return null;
    }
  }, [code, language]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  // Parse highlight.js HTML spans safely into React elements without dangerouslySetInnerHTML
  const renderHighlightedNodes = (htmlStr: string): ReactNode => {
    const tokens: ReactNode[] = [];
    const spanRegex = /<span class="([^"]+)">([\s\S]*?)<\/span>/g;
    let lastIdx = 0;
    let key = 0;

    const decode = (s: string) =>
      s
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"')
        .replace(/&#x27;/g, "'")
        .replace(/&#39;/g, "'");

    // Simple nested-safe token parser for highlight.js output
    const stack: Array<{ className: string; children: ReactNode[] }> = [];
    const tagRegex = /<\/?span(?:\s+class="([^"]*)")?>/g;
    let match: RegExpExecArray | null;

    while ((match = tagRegex.exec(htmlStr)) !== null) {
      if (match.index > lastIdx) {
        const text = decode(htmlStr.slice(lastIdx, match.index));
        if (stack.length > 0) {
          stack[stack.length - 1].children.push(text);
        } else {
          tokens.push(text);
        }
      }
      if (match[0].startsWith('</span')) {
        const finished = stack.pop();
        if (finished) {
          const el = (
            <span key={`hl-${key++}`} className={finished.className}>
              {finished.children}
            </span>
          );
          if (stack.length > 0) {
            stack[stack.length - 1].children.push(el);
          } else {
            tokens.push(el);
          }
        }
      } else {
        stack.push({ className: match[1] || '', children: [] });
      }
      lastIdx = tagRegex.lastIndex;
    }

    if (lastIdx < htmlStr.length) {
      const tail = decode(htmlStr.slice(lastIdx));
      if (stack.length > 0) {
        stack[stack.length - 1].children.push(tail);
      } else {
        tokens.push(tail);
      }
    }

    while (stack.length > 0) {
      const leftover = stack.pop()!;
      tokens.push(
        <span key={`hl-${key++}`} className={leftover.className}>
          {leftover.children}
        </span>,
      );
    }

    void spanRegex;
    return tokens;
  };

  return (
    <div dir="ltr" className="ltr-isolate my-3 overflow-hidden rounded-xl border border-[var(--novair-border)] bg-[var(--novair-bg)]">
      <div className="flex items-center justify-between border-b border-[var(--novair-border-subtle)] bg-[var(--novair-surface)] px-3.5 py-2 text-xs text-[var(--novair-text-secondary)]">
        <span className="font-mono lowercase">{language || 'code'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-[var(--novair-text-secondary)] transition-colors hover:bg-[var(--novair-hover)] hover:text-[var(--novair-text)] whitespace-nowrap shrink-0"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
          <span>{copied ? t.common.copied : t.common.copy}</span>
        </button>
      </div>
      <pre className="overflow-x-auto p-3.5 text-[13px] leading-relaxed font-mono">
        <code className="hljs">{highlightedParts ? renderHighlightedNodes(highlightedParts) : code}</code>
      </pre>
    </div>
  );
}

interface MarkdownRendererProps {
  content: string;
  streaming?: boolean;
}

export function MarkdownRenderer({ content, streaming = false }: MarkdownRendererProps) {
  return (
    <div
      className={`prose-novair text-[15px] leading-[1.72] text-[var(--novair-text)] ${
        streaming ? 'streaming-cursor' : ''
      }`}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => (
            <h1 className="font-display mt-5 mb-2.5 text-xl font-semibold tracking-tight text-[var(--novair-text)] first:mt-0">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="font-display mt-4 mb-2 text-lg font-semibold tracking-tight text-[var(--novair-text)] first:mt-0">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="font-display mt-3.5 mb-1.5 text-base font-semibold text-[var(--novair-text)] first:mt-0">
              {children}
            </h3>
          ),
          p: ({ children }) => <p className="mb-3 last:mb-0">{children}</p>,
          ul: ({ children }) => <ul className="mb-3 ms-5 list-disc space-y-1.5 last:mb-0">{children}</ul>,
          ol: ({ children }) => <ol className="mb-3 ms-5 list-decimal space-y-1.5 last:mb-0">{children}</ol>,
          li: ({ children }) => <li className="ps-1">{children}</li>,
          blockquote: ({ children }) => (
            <blockquote className="my-3 rounded-lg border border-[var(--novair-border)] bg-[var(--novair-surface)] px-4 py-2.5 text-[var(--novair-text-secondary)]">
              {children}
            </blockquote>
          ),
          a: ({ href, children }) =>
            isSafeHref(href) ? (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[var(--novair-accent)] underline decoration-[var(--novair-accent)]/40 underline-offset-2 hover:decoration-[var(--novair-accent)]"
              >
                {children}
              </a>
            ) : (
              <span>{children}</span>
            ),
          table: ({ children }) => (
            <div className="my-3 overflow-x-auto rounded-lg border border-[var(--novair-border)]">
              <table className="w-full border-collapse text-start text-sm">{children}</table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="border-b border-[var(--novair-border)] bg-[var(--novair-surface)] text-xs font-semibold text-[var(--novair-text-secondary)]">
              {children}
            </thead>
          ),
          th: ({ children }) => <th className="px-3.5 py-2">{children}</th>,
          td: ({ children }) => (
            <td className="border-t border-[var(--novair-border-subtle)] px-3.5 py-2 tabular-nums">{children}</td>
          ),
          code: ({ className, children }) => {
            const match = /language-([\w-]+)/.exec(className || '');
            const text = String(children).replace(/\n$/, '');
            const isBlock = Boolean(match) || text.includes('\n');
            if (isBlock) {
              return <CodeBlock language={match?.[1] || ''} code={text} />;
            }
            return (
              <code
                dir="ltr"
                className="ltr-isolate rounded bg-[var(--novair-elevated)] px-1.5 py-0.5 font-mono text-[13px] text-[var(--novair-accent)]"
              >
                {children}
              </code>
            );
          },
          pre: ({ children }) => <>{children}</>,
          hr: () => <hr className="my-4 border-[var(--novair-border-subtle)]" />,
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
