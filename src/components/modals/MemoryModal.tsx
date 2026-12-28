import { Brain, Check, Pencil, Plus, Search, ShieldCheck, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useI18n } from '../../i18n/I18nContext';
import { formatTemplate } from '../../i18n/translations';
import { novairApi } from '../../services/api';
import type { MemoryEntry, MemoryTier } from '../../types/novair';
import { formatRelativeTime } from '../../utils/dateGroups';

interface MemoryModalProps {
  open: boolean;
  onClose: () => void;
  memoryEnabled: boolean;
  onToggleMemoryEnabled: (enabled: boolean) => Promise<void>;
  onToast?: (message: string, tone?: 'lime' | 'pink' | 'neutral') => void;
}

const TIER_IDS: Array<'all' | MemoryTier> = ['all', 'long_term', 'short_term', 'project', 'task'];

export function MemoryModal({
  open,
  onClose,
  memoryEnabled,
  onToggleMemoryEnabled,
  onToast,
}: MemoryModalProps) {
  const { language, t } = useI18n();
  const [memories, setMemories] = useState<MemoryEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [tierFilter, setTierFilter] = useState<'all' | MemoryTier>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [newTier, setNewTier] = useState<MemoryTier>('long_term');
  const [newContent, setNewContent] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');

  const loadMemories = useCallback(async () => {
    setLoading(true);
    try {
      const list = await novairApi.listMemories({
        tier: tierFilter === 'all' ? undefined : tierFilter,
        q: searchQuery.trim() || undefined,
      });
      setMemories(list);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load memories');
    } finally {
      setLoading(false);
    }
  }, [searchQuery, tierFilter]);

  useEffect(() => {
    if (open) {
      void loadMemories();
    }
  }, [loadMemories, open]);

  if (!open) return null;

  const handleCreate = async () => {
    const clean = newContent.trim();
    if (!clean) return;
    setErrorMsg(null);
    try {
      const res = await novairApi.createMemory({ tier: newTier, content: clean });
      setNewContent('');
      await loadMemories();
      onToast?.(
        res.deduplicated
          ? language === 'ar'
            ? 'المعلومة مخزنة مسبقاً'
            : 'Memory already stored'
          : language === 'ar'
            ? 'تم حفظ المعلومة في الذاكرة'
            : 'Memory saved',
        'lime',
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save memory');
    }
  };

  const handleSaveEdit = async (id: string) => {
    const clean = editDraft.trim();
    if (!clean) return;
    setErrorMsg(null);
    try {
      const updated = await novairApi.updateMemory(id, clean);
      setMemories((prev) => prev.map((m) => (m.id === id ? updated : m)));
      setEditingId(null);
      onToast?.(language === 'ar' ? 'تم تحديث الذاكرة' : 'Memory updated', 'lime');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update memory');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await novairApi.deleteMemory(id);
      setMemories((prev) => prev.filter((m) => m.id !== id));
      onToast?.(language === 'ar' ? 'تم حذف العنصر' : 'Memory deleted', 'neutral');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete memory');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-[2px]">
      <div className="flex h-[82vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[var(--novair-border)] bg-[var(--novair-surface)] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--novair-border-subtle)] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <Brain className="h-4 w-4 text-[var(--novair-accent)]" />
            <h2 className="font-display text-sm font-semibold text-[var(--novair-text)]">
              {t.modals.memoryTitle}
            </h2>
          </div>

          <div className="flex items-center gap-4">
            <label className="flex items-center gap-2 text-xs text-[var(--novair-text-secondary)]">
              <input
                type="checkbox"
                checked={memoryEnabled}
                onChange={(e) => void onToggleMemoryEnabled(e.target.checked)}
                className="h-4 w-4 accent-[#C8FF2E]"
              />
              <span>{t.modals.memoryInject}</span>
            </label>
            <button
              type="button"
              onClick={onClose}
              aria-label={t.common.close}
              className="rounded-lg p-1.5 text-[var(--novair-text-muted)] hover:bg-[var(--novair-hover)] hover:text-[var(--novair-text)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Add + Filter Bar */}
        <div className="space-y-3 border-b border-[var(--novair-border-subtle)] bg-[var(--novair-bg)]/40 px-5 py-4">
          <div className="flex flex-col gap-2 sm:flex-row">
            <select
              value={newTier}
              onChange={(e) => setNewTier(e.target.value as MemoryTier)}
              className="rounded-xl border border-[var(--novair-border)] bg-[var(--novair-bg)] px-3 py-2 text-xs text-[var(--novair-text)]"
            >
              <option value="long_term">{t.modals.memoryTiers.long_term}</option>
              <option value="short_term">{t.modals.memoryTiers.short_term}</option>
              <option value="project">{t.modals.memoryTiers.project}</option>
              <option value="task">{t.modals.memoryTiers.task}</option>
            </select>
            <input
              type="text"
              value={newContent}
              onChange={(e) => setNewContent(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleCreate();
              }}
              placeholder={t.modals.memoryPlaceholder}
              className="flex-1 rounded-xl border border-[var(--novair-border)] bg-[var(--novair-bg)] px-3.5 py-2 text-xs text-[var(--novair-text)] placeholder:text-[var(--novair-text-muted)] focus:border-[var(--novair-accent)] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => void handleCreate()}
              disabled={!newContent.trim()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--novair-accent-strong)] px-4 py-2 text-xs font-semibold text-[var(--novair-accent-fg)] transition-opacity hover:opacity-90 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{t.modals.memorySave}</span>
            </button>
          </div>

          {errorMsg && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {errorMsg}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1">
              {TIER_IDS.map((tierId) => {
                const active = tierFilter === tierId;
                return (
                  <button
                    key={tierId}
                    type="button"
                    onClick={() => setTierFilter(tierId)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[var(--novair-hover)] text-[var(--novair-accent)]'
                        : 'text-[var(--novair-text-secondary)] hover:bg-[var(--novair-hover)]/60 hover:text-[var(--novair-text)]'
                    }`}
                  >
                    {t.modals.memoryTiers[tierId]}
                  </button>
                );
              })}
            </div>

            <div className="relative w-full sm:w-56">
              <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--novair-text-muted)]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.modals.memorySearchPlaceholder}
                className="w-full rounded-lg border border-[var(--novair-border)] bg-[var(--novair-bg)] py-1.5 ps-8 pe-3 text-xs text-[var(--novair-text)] placeholder:text-[var(--novair-text-muted)] focus:border-[var(--novair-accent)] focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Memory List */}
        <div className="flex-1 overflow-y-auto p-5 space-y-2.5">
          {loading ? (
            <p className="text-xs text-[var(--novair-text-muted)]">{t.modals.memoryLoading}</p>
          ) : memories.length === 0 ? (
            <div className="rounded-xl border border-[var(--novair-border-subtle)] bg-[var(--novair-bg)]/50 p-6 text-center space-y-2">
              <p className="text-xs text-[var(--novair-text-secondary)]">{t.modals.memoryEmpty}</p>
              <p className="text-[11px] text-[var(--novair-text-muted)]">{t.modals.memoryHint}</p>
            </div>
          ) : (
            memories.map((m) => {
              const isEditing = editingId === m.id;
              return (
                <div
                  key={m.id}
                  className="rounded-xl border border-[var(--novair-border-subtle)] bg-[var(--novair-elevated)] p-3.5 text-xs transition-colors hover:border-[var(--novair-border)]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--novair-text-muted)]">
                        <span className="font-medium text-[var(--novair-pink)]">
                          {t.modals.memoryTiers[m.tier] ?? m.tier.replace('_', ' ')}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{m.source}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{formatRelativeTime(m.updatedAt, language)}</span>
                      </div>

                      {isEditing ? (
                        <div className="space-y-2 pt-1">
                          <textarea
                            value={editDraft}
                            onChange={(e) => setEditDraft(e.target.value)}
                            rows={2}
                            className="w-full resize-y rounded-lg border border-[var(--novair-accent)]/60 bg-[var(--novair-bg)] px-3 py-2 text-xs text-[var(--novair-text)] focus:outline-none"
                          />
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleSaveEdit(m.id)}
                              className="inline-flex items-center gap-1 rounded-lg bg-[var(--novair-accent-strong)] px-2.5 py-1 text-xs font-semibold text-[var(--novair-accent-fg)]"
                            >
                              <Check className="h-3 w-3" />
                              <span>{t.common.save}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="rounded-lg px-2.5 py-1 text-xs text-[var(--novair-text-secondary)] hover:bg-[var(--novair-hover)]"
                            >
                              {t.common.cancel}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <p className="text-[13px] leading-relaxed text-[var(--novair-text)] break-words">
                          {m.content}
                        </p>
                      )}
                    </div>

                    {!isEditing && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(m.id);
                            setEditDraft(m.content);
                            setErrorMsg(null);
                          }}
                          title={t.common.edit}
                          className="rounded-lg p-1.5 text-[var(--novair-text-muted)] hover:bg-[var(--novair-hover)] hover:text-[var(--novair-accent)]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(m.id)}
                          title={t.common.delete}
                          className="rounded-lg p-1.5 text-[var(--novair-text-muted)] hover:bg-[var(--novair-hover)] hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer Security Note */}
        <div className="flex items-center justify-between border-t border-[var(--novair-border-subtle)] bg-[var(--novair-bg)]/60 px-5 py-2.5 text-[11px] text-[var(--novair-text-muted)]">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-[var(--novair-accent)]" />
            <span>{t.modals.memorySecurityFooter}</span>
          </div>
          <span className="tabular-nums font-mono">
            {formatTemplate(t.modals.memoryStoredCount, { count: memories.length })}
          </span>
        </div>
      </div>
    </div>
  );
}
