import { Brain, FileText, MessageSquare, Search, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useI18n } from '../../i18n/I18nContext';
import { formatTemplate } from '../../i18n/translations';
import { novairApi } from '../../services/api';
import type { SearchResults } from '../../types/novair';
import { formatRelativeTime } from '../../utils/dateGroups';

interface SearchModalProps {
  open: boolean;
  onClose: () => void;
  onSelectConversation: (id: string) => void;
}

export function SearchModal({ open, onClose, onSelectConversation }: SearchModalProps) {
  const { language, t } = useI18n();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResults>({ conversations: [], memories: [], projectFiles: [] });
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    const handle = setTimeout(() => {
      if (!query.trim()) {
        setResults({ conversations: [], memories: [], projectFiles: [] });
        return;
      }
      setLoading(true);
      novairApi
        .searchKnowledge(query)
        .then(setResults)
        .finally(() => setLoading(false));
    }, 180);
    return () => clearTimeout(handle);
  }, [open, query]);

  if (!open) return null;

  const total = results.conversations.length + results.memories.length + results.projectFiles.length;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 pt-20 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-2xl overflow-hidden rounded-2xl border border-[var(--novair-border)] bg-[var(--novair-surface)] shadow-2xl">
        <div className="flex items-center gap-3 border-b border-[var(--novair-border-subtle)] px-4 py-3">
          <Search className="h-4 w-4 text-[var(--novair-text-muted)]" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
            }}
            placeholder={t.modals.searchPlaceholder}
            className="flex-1 bg-transparent text-sm text-[var(--novair-text)] placeholder:text-[var(--novair-text-muted)] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-[var(--novair-text-muted)] hover:bg-[var(--novair-hover)] hover:text-[var(--novair-text)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-4 space-y-5 text-xs">
          {!query.trim() ? (
            <p className="py-8 text-center text-[var(--novair-text-muted)]">{t.modals.searchEmpty}</p>
          ) : loading ? (
            <p className="py-8 text-center text-[var(--novair-text-muted)]">{t.modals.searching}</p>
          ) : total === 0 ? (
            <p className="py-8 text-center text-[var(--novair-text-muted)]">
              {formatTemplate(t.modals.searchNoResults, { query })}
            </p>
          ) : (
            <>
              {results.conversations.length > 0 && (
                <section className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-[var(--novair-text-muted)]">
                    {t.modals.searchConversations} ({results.conversations.length})
                  </div>
                  {results.conversations.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        onSelectConversation(c.id);
                        onClose();
                      }}
                      className="flex w-full items-start gap-2.5 rounded-lg border border-[var(--novair-border-subtle)] bg-[var(--novair-elevated)] p-2.5 text-start hover:bg-[var(--novair-hover)]"
                    >
                      <MessageSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--novair-accent)]" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-medium text-[var(--novair-text)]">{c.title}</span>
                          <span className="text-[11px] text-[var(--novair-text-muted)]">
                            {formatRelativeTime(c.updatedAt, language)}
                          </span>
                        </div>
                        {c.snippet && (
                          <p className="mt-0.5 line-clamp-1 text-[var(--novair-text-secondary)]">{c.snippet}</p>
                        )}
                      </div>
                    </button>
                  ))}
                </section>
              )}

              {results.memories.length > 0 && (
                <section className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-[var(--novair-text-muted)]">
                    {t.modals.searchMemories} ({results.memories.length})
                  </div>
                  {results.memories.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-start gap-2.5 rounded-lg border border-[var(--novair-border-subtle)] bg-[var(--novair-elevated)] p-2.5"
                    >
                      <Brain className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--novair-accent)]" />
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] text-[var(--novair-text-muted)]">
                          {t.modals.memoryTiers[m.tier] ?? m.tier.replace('_', ' ')}
                        </div>
                        <p className="mt-0.5 text-[var(--novair-text)]">{m.content}</p>
                      </div>
                    </div>
                  ))}
                </section>
              )}

              {results.projectFiles.length > 0 && (
                <section className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-[var(--novair-text-muted)]">
                    {t.modals.searchProjectFiles} ({results.projectFiles.length})
                  </div>
                  {results.projectFiles.map((f) => (
                    <div
                      key={f.id}
                      className="flex items-start gap-2.5 rounded-lg border border-[var(--novair-border-subtle)] bg-[var(--novair-elevated)] p-2.5"
                    >
                      <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--novair-accent)]" />
                      <div className="min-w-0 flex-1">
                        <div className="font-medium text-[var(--novair-text)] ltr-isolate" dir="ltr">
                          {f.projectName} / {f.relativePath}
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-[var(--novair-text-secondary)]">{f.extractedSummary}</p>
                      </div>
                    </div>
                  ))}
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
