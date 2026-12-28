import { ShieldAlert, X } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import type { PendingApproval } from '../../types/novair';

interface ApprovalDialogProps {
  approval: PendingApproval | null;
  onDecision: (approvalId: string, approved: boolean) => void;
}

export function ApprovalDialog({ approval, onDecision }: ApprovalDialogProps) {
  const { t } = useI18n();
  if (!approval) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="approval-title"
        className="w-full max-w-lg rounded-2xl border border-[var(--novair-border)] bg-[var(--novair-surface)] p-5 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-400">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <h2 id="approval-title" className="font-display text-base font-semibold text-[var(--novair-text)]">
                {t.approval.title}
              </h2>
              <p className="text-xs text-[var(--novair-text-secondary)]">
                <span className="ltr-isolate font-mono" dir="ltr">
                  {approval.toolName}
                </span>{' '}
                · {t.approval.operationSuffix}: {approval.permissionLevel}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onDecision(approval.approvalId, false)}
            className="rounded-lg p-1.5 text-[var(--novair-text-muted)] hover:bg-[var(--novair-hover)] hover:text-[var(--novair-text)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-3 text-sm">
          <p className="rounded-xl border border-[var(--novair-border-subtle)] bg-[var(--novair-elevated)] px-3.5 py-2.5 text-[var(--novair-text)]">
            {approval.riskSummary}
          </p>

          {(approval.commandLine || approval.cwd || approval.reason) && (
            <div className="space-y-1.5 rounded-xl border border-[var(--novair-border)] bg-[var(--novair-bg)] p-3 text-xs">
              {approval.commandLine && (
                <div>
                  <span className="text-[var(--novair-text-muted)]">{t.approval.command} </span>
                  <code dir="ltr" className="ltr-isolate font-mono text-[var(--novair-accent)]">
                    $ {approval.commandLine}
                  </code>
                </div>
              )}
              {approval.cwd && (
                <div>
                  <span className="text-[var(--novair-text-muted)]">{t.approval.workingDir} </span>
                  <code dir="ltr" className="ltr-isolate font-mono text-[var(--novair-text)]">
                    {approval.cwd}
                  </code>
                </div>
              )}
              {approval.reason && (
                <div>
                  <span className="text-[var(--novair-text-muted)]">{t.approval.reason} </span>
                  <span className="text-[var(--novair-text-secondary)]">{approval.reason}</span>
                </div>
              )}
            </div>
          )}

          {approval.diffPreview && (
            <div>
              <div className="mb-1.5 text-xs font-medium text-[var(--novair-text-secondary)]">
                {t.approval.diffPreview}
              </div>
              <pre
                dir="ltr"
                className="ltr-isolate max-h-48 overflow-auto rounded-xl border border-[var(--novair-border)] bg-[var(--novair-bg)] p-3 font-mono text-[11px] leading-relaxed text-[var(--novair-text)]"
              >
                {approval.diffPreview.split('\n').map((line, i) => (
                  <div
                    key={i}
                    className={
                      line.startsWith('+')
                        ? 'text-emerald-400'
                        : line.startsWith('-')
                          ? 'text-rose-400'
                          : 'text-[var(--novair-text-secondary)]'
                    }
                  >
                    {line}
                  </div>
                ))}
              </pre>
            </div>
          )}

          <div>
            <div className="mb-1.5 text-xs font-medium text-[var(--novair-text-secondary)]">
              {t.approval.requestedParams}
            </div>
            <pre
              dir="ltr"
              className="ltr-isolate max-h-40 overflow-auto rounded-xl border border-[var(--novair-border)] bg-[var(--novair-bg)] p-3 font-mono text-xs text-[var(--novair-text-secondary)]"
            >
              {JSON.stringify(approval.arguments, null, 2)}
            </pre>
          </div>
        </div>

        <div className="mt-5 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={() => onDecision(approval.approvalId, false)}
            className="rounded-lg border border-[var(--novair-border)] px-4 py-2 text-xs font-medium text-[var(--novair-text-secondary)] transition-colors hover:bg-[var(--novair-hover)] hover:text-[var(--novair-text)]"
          >
            {t.approval.deny}
          </button>
          <button
            type="button"
            onClick={() => onDecision(approval.approvalId, true)}
            className="rounded-lg bg-[var(--novair-accent-strong)] px-4 py-2 text-xs font-semibold text-[var(--novair-accent-fg)] transition-opacity hover:opacity-90"
          >
            {t.approval.approveAndRun}
          </button>
        </div>
      </div>
    </div>
  );
}
