import { ShieldCheck, Terminal, Wrench, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useI18n } from '../../i18n/I18nContext';
import { novairApi } from '../../services/api';
import type {
  NovairSettings,
  ToolCategory,
  ToolDefinition,
  ToolExecutionRecord,
} from '../../types/novair';
import { formatRelativeTime } from '../../utils/dateGroups';

interface ToolsModalProps {
  open: boolean;
  onClose: () => void;
  settings: NovairSettings;
  onUpdateSettings: (patch: Partial<NovairSettings>) => Promise<void>;
  agentMode: boolean;
  onEnableAgentMode: () => void;
  onOpenAgentPermissions?: () => void;
}

const CATEGORY_IDS: Array<'all' | ToolCategory> = ['all', 'file', 'development', 'system', 'browser'];

export function ToolsModal({
  open,
  onClose,
  settings,
  onUpdateSettings,
  agentMode,
  onEnableAgentMode,
  onOpenAgentPermissions,
}: ToolsModalProps) {
  const { language, t } = useI18n();
  const [tools, setTools] = useState<ToolDefinition[]>([]);
  const [history, setHistory] = useState<ToolExecutionRecord[]>([]);
  const [category, setCategory] = useState<'all' | ToolCategory>('all');

  useEffect(() => {
    if (!open) return;
    novairApi.listTools().then(setTools).catch(() => {});
    novairApi.listToolHistory(25).then(setHistory).catch(() => {});
  }, [open]);

  if (!open) return null;

  const filteredTools =
    category === 'all' ? tools : tools.filter((tool) => tool.category === category);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-[2px]">
      <div className="flex h-[82vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[var(--novair-border)] bg-[var(--novair-surface)] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--novair-border-subtle)] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <Wrench className="h-4 w-4 text-[var(--novair-pink)]" />
            <h2 className="font-display text-sm font-semibold text-[var(--novair-text)]">
              {t.modals.toolsTitle}
            </h2>
          </div>

          <div className="flex items-center gap-3">
            {onOpenAgentPermissions && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAgentPermissions();
                }}
                className="rounded-xl border border-[var(--novair-border)] bg-[var(--novair-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--novair-text)] hover:bg-[var(--novair-hover)] whitespace-nowrap shrink-0"
              >
                {t.modals.toolsPermissionsBtn}
              </button>
            )}
            {!agentMode && (
              <button
                type="button"
                onClick={() => {
                  onEnableAgentMode();
                  onClose();
                }}
                className="rounded-xl bg-[var(--novair-accent-strong)] px-3 py-1.5 text-xs font-semibold text-[var(--novair-accent-fg)] hover:opacity-90 whitespace-nowrap shrink-0"
              >
                {t.modals.toolsEnableAgentBtn}
              </button>
            )}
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

        {/* Policy & Category Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--novair-border-subtle)] bg-[var(--novair-bg)]/40 px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-1">
            {CATEGORY_IDS.map((catId) => {
              const active = category === catId;
              return (
                <button
                  key={catId}
                  type="button"
                  onClick={() => setCategory(catId)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[var(--novair-hover)] text-[var(--novair-accent)]'
                      : 'text-[var(--novair-text-secondary)] hover:bg-[var(--novair-hover)]/60 hover:text-[var(--novair-text)]'
                  }`}
                >
                  {t.modals.toolsCategories[catId]}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 text-xs">
            <ShieldCheck className="h-3.5 w-3.5 text-[var(--novair-accent)]" />
            <select
              value={settings.permissionPosture}
              onChange={(e) =>
                void onUpdateSettings({
                  permissionPosture: e.target.value as NovairSettings['permissionPosture'],
                })
              }
              className="rounded-lg border border-[var(--novair-border)] bg-[var(--novair-bg)] px-2.5 py-1.5 text-xs text-[var(--novair-text)]"
            >
              <option value="balanced">{t.settings.postureBalanced}</option>
              <option value="strict">{t.settings.postureStrict}</option>
              <option value="workspace_trusted">{t.settings.postureTrusted}</option>
            </select>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          <div className="rounded-xl border border-[var(--novair-border)] bg-[var(--novair-elevated)] px-3.5 py-2.5 text-xs text-[var(--novair-text-secondary)]">
            {t.modals.toolsLocalAgentBanner}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {filteredTools.map((tool) => {
              const isRead = tool.permissionLevel === 'read';
              return (
                <div
                  key={tool.id}
                  className="rounded-xl border border-[var(--novair-border-subtle)] bg-[var(--novair-elevated)] p-3.5 text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-[var(--novair-text)] ltr-isolate" dir="ltr">
                      {tool.id}
                    </span>
                    <span
                      className={`font-medium ${
                        isRead ? 'text-[var(--novair-accent)]' : 'text-[var(--novair-pink)]'
                      }`}
                    >
                      {tool.permissionLevel}
                    </span>
                  </div>
                  <p className="text-[var(--novair-text-secondary)] leading-relaxed">
                    {tool.description}
                  </p>
                  <div className="pt-0.5 text-[11px] text-[var(--novair-text-muted)]">
                    {t.modals.toolsCategory} {t.modals.toolsCategories[tool.category]} ·{' '}
                    {tool.requiresApprovalByDefault ? t.modals.toolsApprovalReq : t.modals.toolsSafeAuto}
                  </div>
                </div>
              );
            })}
          </div>

          <section className="space-y-2.5 border-t border-[var(--novair-border-subtle)] pt-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--novair-text-secondary)]">
              <Terminal className="h-3.5 w-3.5 text-[var(--novair-accent)]" />
              <span>{t.modals.toolsAuditLog}</span>
            </div>

            {history.length === 0 ? (
              <p className="text-xs text-[var(--novair-text-muted)]">{t.modals.toolsAuditEmpty}</p>
            ) : (
              <div className="space-y-1.5">
                {history.slice(0, 15).map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-[var(--novair-border-subtle)] bg-[var(--novair-bg)] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="font-mono font-medium text-[var(--novair-text)] truncate ltr-isolate" dir="ltr">
                        {item.toolId}
                      </span>
                      {item.errorMessage && (
                        <span className="truncate text-[11px] text-rose-400">
                          · {item.errorMessage}
                        </span>
                      )}
                    </div>
                    <span className="shrink-0 font-mono text-[11px] tabular-nums text-[var(--novair-text-muted)]">
                      {item.approvalStatus} · {item.durationMs ?? 0}ms · {formatRelativeTime(item.executedAt, language)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
