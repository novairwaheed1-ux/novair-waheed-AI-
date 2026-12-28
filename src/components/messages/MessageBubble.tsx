import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  FileText,
  Info,
  Pencil,
  Play,
  RefreshCw,
  RotateCcw,
  Square,
  Terminal,
  Volume2,
  Wrench,
} from 'lucide-react';
import { useState } from 'react';
import { useI18n } from '../../i18n/I18nContext';
import { formatTemplate } from '../../i18n/translations';
import type { Message } from '../../types/novair';
import { formatBytes } from '../../utils/dateGroups';
import { NovairMark } from '../common/NovairMark';
import { MarkdownRenderer } from './MarkdownRenderer';

interface MessageBubbleProps {
  message: Message;
  isLastAssistant: boolean;
  isSpeaking: boolean;
  onCopy: (text: string) => void;
  onRegenerate: (messageId: string) => void;
  onContinue: (messageId: string) => void;
  onEditSave: (messageId: string, newContent: string) => void;
  onSpeakToggle: (message: Message) => void;
  onRetryTool?: (messageId: string, toolCallId: string) => Promise<void>;
  onStopProcess?: (processId: string) => Promise<void>;
  onRetryConnection?: () => void;
  onOpenSettings?: () => void;
}

export function MessageBubble({
  message,
  isLastAssistant,
  isSpeaking,
  onCopy,
  onRegenerate,
  onContinue,
  onEditSave,
  onSpeakToggle,
  onRetryTool,
  onStopProcess,
  onRetryConnection,
  onOpenSettings,
}: MessageBubbleProps) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);
  const [expandedTools, setExpandedTools] = useState<Record<string, boolean>>({});
  const [retryingToolId, setRetryingToolId] = useState<string | null>(null);

  const isUser = message.role === 'user';
  const isStreaming = message.status === 'streaming';

  const handleCopy = () => {
    onCopy(message.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const submitEdit = () => {
    const clean = draft.trim();
    if (!clean) return;
    setEditing(false);
    onEditSave(message.id, clean);
  };

  if (isUser) {
    return (
      <div className="group flex justify-end py-3">
        <div className="max-w-[78%] space-y-2">
          {message.attachments.length > 0 && (
            <div className="flex flex-wrap justify-end gap-2">
              {message.attachments.map((att) => (
                <div
                  key={att.id}
                  className="flex items-center gap-2 rounded-lg border border-[var(--novair-border)] bg-[var(--novair-surface)] px-3 py-1.5 text-xs text-[var(--novair-text-secondary)]"
                >
                  <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--novair-accent)]" />
                  <span className="max-w-[180px] truncate text-[var(--novair-text)] ltr-isolate" dir="ltr">
                    {att.name}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{formatBytes(att.sizeBytes)}</span>
                </div>
              ))}
            </div>
          )}

          {editing ? (
            <div className="rounded-2xl border border-[var(--novair-accent)]/50 bg-[var(--novair-elevated)] p-3">
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                rows={3}
                className="w-full min-w-[320px] resize-y bg-transparent text-[15px] leading-relaxed text-[var(--novair-text)] focus:outline-none"
              />
              <div className="mt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditing(false);
                    setDraft(message.content);
                  }}
                  className="rounded-lg px-3 py-1.5 text-xs font-medium text-[var(--novair-text-secondary)] hover:bg-[var(--novair-hover)]"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="button"
                  onClick={submitEdit}
                  className="rounded-lg bg-[var(--novair-accent-strong)] px-3 py-1.5 text-xs font-medium text-[var(--novair-accent-fg)] hover:opacity-90"
                >
                  {t.messages.saveAndResend}
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-[var(--novair-border-subtle)] bg-[var(--novair-elevated)] px-4 py-3 text-[15px] leading-[1.6] text-[var(--novair-text)]">
              <p className="whitespace-pre-wrap break-words">{message.content}</p>
            </div>
          )}

          {!editing && (
            <div className="flex items-center justify-end gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
              <button
                type="button"
                onClick={handleCopy}
                title={t.messages.copyMessage}
                className="rounded-md p-1.5 text-[var(--novair-text-muted)] hover:bg-[var(--novair-hover)] hover:text-[var(--novair-text)]"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  setDraft(message.content);
                  setEditing(true);
                }}
                title={t.messages.editAndResend}
                className="rounded-md p-1.5 text-[var(--novair-text-muted)] hover:bg-[var(--novair-hover)] hover:text-[var(--novair-text)]"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="group flex items-start gap-3.5 py-4">
      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--novair-border)] bg-[var(--novair-surface)] text-[var(--novair-text)]">
        <NovairMark size={16} />
      </div>

      <div className="min-w-0 flex-1 space-y-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--novair-text-muted)]">
          <span className="font-display font-semibold text-[var(--novair-text)] ltr-isolate" dir="ltr">
            {t.common.brand}
          </span>
          {message.modelUsed && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-[var(--novair-text-secondary)] ltr-isolate" dir="ltr">
                {message.modelUsed}
              </span>
            </>
          )}
          {message.routingReason && (
            <>
              <span aria-hidden="true">·</span>
              <span className="truncate max-w-[360px]">{message.routingReason}</span>
            </>
          )}
        </div>

        {message.toolCalls.length > 0 && (
          <div className="space-y-1.5">
            {message.toolCalls.map((tc) => {
              const hasRichTerminal = Boolean(tc.command || tc.stdout || tc.stderr || tc.diffPreview || tc.screenshotBase64);
              const expanded = tc.id in expandedTools ? expandedTools[tc.id] : hasRichTerminal;
              const fullCmd = tc.command
                ? `${tc.command}${tc.args?.length ? ` ${tc.args.join(' ')}` : ''}`
                : null;
              const statusLabel =
                t.messages.toolStatus[tc.status as keyof typeof t.messages.toolStatus] ?? tc.status;

              return (
                <div
                  key={tc.id}
                  className="rounded-lg border border-[var(--novair-border)] bg-[var(--novair-surface)] text-xs"
                >
                  <button
                    type="button"
                    onClick={() => setExpandedTools((prev) => ({ ...prev, [tc.id]: !expanded }))}
                    className="flex w-full items-center justify-between px-3 py-2 text-start hover:bg-[var(--novair-hover)]/50"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {tc.command ? (
                        <Terminal className="h-3.5 w-3.5 shrink-0 text-[var(--novair-accent)]" />
                      ) : (
                        <Wrench className="h-3.5 w-3.5 shrink-0 text-[var(--novair-accent)]" />
                      )}
                      <span className="font-mono font-medium text-[var(--novair-text)] truncate ltr-isolate" dir="ltr">
                        {fullCmd || tc.toolId}
                      </span>
                      <span aria-hidden="true" className="text-[var(--novair-text-muted)]">
                        ·
                      </span>
                      <span
                        className={
                          tc.status === 'completed'
                            ? 'text-emerald-400'
                            : tc.status === 'denied' || tc.status === 'failed'
                              ? 'text-rose-400'
                              : 'text-amber-400'
                        }
                      >
                        {statusLabel}
                      </span>
                      {tc.exitCode !== undefined && tc.exitCode !== null && (
                        <>
                          <span aria-hidden="true" className="text-[var(--novair-text-muted)]">
                            ·
                          </span>
                          <span className="font-mono text-[11px] text-[var(--novair-text-muted)] ltr-isolate" dir="ltr">
                            exit {tc.exitCode}
                          </span>
                        </>
                      )}
                      {tc.durationMs !== undefined && (
                        <>
                          <span aria-hidden="true" className="text-[var(--novair-text-muted)]">
                            ·
                          </span>
                          <span className="font-mono tabular-nums text-[var(--novair-text-muted)] ltr-isolate" dir="ltr">
                            {tc.durationMs}ms
                          </span>
                        </>
                      )}
                    </div>
                    {expanded ? (
                      <ChevronDown className="h-3.5 w-3.5 text-[var(--novair-text-muted)]" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5 text-[var(--novair-text-muted)] rtl:rotate-180" />
                    )}
                  </button>
                  {expanded && (
                    <div className="border-t border-[var(--novair-border-subtle)] px-3 py-2.5 text-[11px] text-[var(--novair-text-secondary)] space-y-2 overflow-x-auto">
                      {tc.reason && (
                        <div className="font-sans text-xs text-[var(--novair-text-secondary)]">
                          <span className="text-[var(--novair-text-muted)]">{t.messages.reason} </span>
                          {tc.reason}
                        </div>
                      )}
                      {tc.cwd && (
                        <div className="ltr-isolate font-mono" dir="ltr">
                          <span className="text-[var(--novair-text-muted)]">cwd: </span>
                          <span className="text-[var(--novair-text)]">{tc.cwd}</span>
                        </div>
                      )}
                      {!tc.command && (
                        <div>
                          <span className="text-[var(--novair-text-muted)]">{t.messages.input} </span>
                          <span className="font-mono ltr-isolate" dir="ltr">
                            {JSON.stringify(tc.arguments)}
                          </span>
                        </div>
                      )}
                      {tc.stdout && (
                        <pre
                          dir="ltr"
                          className="ltr-isolate max-h-52 overflow-y-auto rounded-md border border-[var(--novair-border-subtle)] bg-[var(--novair-bg)] p-2.5 font-mono whitespace-pre-wrap break-words text-[var(--novair-text)]"
                        >
                          {tc.stdout}
                        </pre>
                      )}
                      {tc.stderr && (
                        <pre
                          dir="ltr"
                          className="ltr-isolate max-h-40 overflow-y-auto rounded-md border border-rose-500/30 bg-rose-500/5 p-2.5 font-mono whitespace-pre-wrap break-words text-rose-300"
                        >
                          {tc.stderr}
                        </pre>
                      )}
                      {tc.diffPreview && (
                        <pre
                          dir="ltr"
                          className="ltr-isolate max-h-48 overflow-y-auto rounded-md border border-[var(--novair-border-subtle)] bg-[var(--novair-bg)] p-2.5 font-mono whitespace-pre-wrap break-words"
                        >
                          {tc.diffPreview}
                        </pre>
                      )}
                      {tc.screenshotBase64 && (
                        <div className="space-y-1">
                          {tc.screenshotUrl && (
                            <div className="font-sans text-[11px] text-[var(--novair-text-muted)]">
                              {t.messages.captured}{' '}
                              <span className="ltr-isolate font-mono" dir="ltr">
                                {tc.screenshotUrl}
                              </span>
                            </div>
                          )}
                          <img
                            src={`data:image/png;base64,${tc.screenshotBase64}`}
                            alt="Browser screenshot"
                            className="max-h-64 rounded-lg border border-[var(--novair-border)]"
                          />
                        </div>
                      )}
                      {!tc.stdout && !tc.diffPreview && !tc.screenshotBase64 && tc.output !== undefined && (
                        <pre
                          dir="ltr"
                          className="ltr-isolate max-h-44 overflow-y-auto font-mono whitespace-pre-wrap break-words text-[var(--novair-text)]"
                        >
                          {JSON.stringify(tc.output, null, 2)}
                        </pre>
                      )}
                      {tc.error && (
                        <div className="text-rose-400">
                          {t.messages.errorLabel} {tc.error}
                        </div>
                      )}
                      <div className="flex flex-wrap items-center gap-2">
                        {tc.processId && tc.toolId === 'terminal_start_server' && onStopProcess && (
                          <button
                            type="button"
                            onClick={() => void onStopProcess(tc.processId!)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 font-sans text-xs font-medium text-rose-300 hover:bg-rose-500/20"
                          >
                            <Square className="h-3 w-3" />
                            <span>{t.messages.stopProcess}</span>
                          </button>
                        )}
                        {(tc.status === 'failed' || tc.status === 'denied') && onRetryTool && tc.bridgeSource !== 'local_agent' && (
                          <button
                            type="button"
                            disabled={retryingToolId === tc.id}
                            onClick={async () => {
                              setRetryingToolId(tc.id);
                              try {
                                await onRetryTool(message.id, tc.id);
                              } finally {
                                setRetryingToolId(null);
                              }
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--novair-border)] bg-[var(--novair-elevated)] px-2.5 py-1 font-sans text-xs font-medium text-[var(--novair-accent)] hover:bg-[var(--novair-hover)] disabled:opacity-50"
                          >
                            <RefreshCw className={`h-3 w-3 ${retryingToolId === tc.id ? 'animate-spin' : ''}`} />
                            <span>{retryingToolId === tc.id ? t.messages.retrying : t.messages.retryTool}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {message.status === 'error' ? (
          message.errorCode === 'CLOUD_PREVIEW_NO_LOCAL_OLLAMA' ||
          (message.errorMessage || '').includes('cloud preview') ? (
            <div className="rounded-xl border border-[var(--novair-border)] bg-[var(--novair-surface)] px-4 py-3.5 text-sm">
              <div className="flex items-start gap-2.5">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--novair-accent)]" />
                <div className="space-y-2">
                  <p className="font-medium text-[var(--novair-text)]">
                    {t.messages.cloudPreviewTitle}
                  </p>
                  <p className="text-xs leading-relaxed text-[var(--novair-text-secondary)]">
                    {message.errorMessage || t.messages.cloudPreviewDesc}
                  </p>
                  <div
                    dir="ltr"
                    className="ltr-isolate rounded-lg border border-[var(--novair-border-subtle)] bg-[var(--novair-bg)] px-3 py-2 font-mono text-[11px] text-[var(--novair-text-secondary)]"
                  >
                    ollama serve &amp;&amp; npm run dev (or npm run tauri:dev)
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    {onRetryConnection && (
                      <button
                        type="button"
                        onClick={onRetryConnection}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--novair-border)] bg-[var(--novair-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--novair-text)] hover:bg-[var(--novair-hover)]"
                      >
                        <RefreshCw className="h-3 w-3" />
                        <span>{t.home.retryConnection}</span>
                      </button>
                    )}
                    {onOpenSettings && (
                      <button
                        type="button"
                        onClick={onOpenSettings}
                        className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--novair-accent)] hover:bg-[var(--novair-hover)]"
                      >
                        {t.messages.modelSettings}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <div className="space-y-2">
                  <p className="font-medium text-amber-50">{t.messages.diagnosticTitle}</p>
                  <p className="text-xs leading-relaxed text-amber-100/90">
                    {message.errorMessage || t.messages.diagnosticFallback}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    {onRetryConnection && (
                      <button
                        type="button"
                        onClick={onRetryConnection}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/30 bg-black/20 px-2.5 py-1 text-xs font-medium text-amber-50 hover:bg-black/35"
                      >
                        <RefreshCw className="h-3 w-3" />
                        <span>{t.home.retryConnection}</span>
                      </button>
                    )}
                    {onOpenSettings && (
                      <button
                        type="button"
                        onClick={onOpenSettings}
                        className="rounded-lg px-2.5 py-1 text-xs font-medium text-amber-200 underline hover:text-white"
                      >
                        {t.messages.modelSettings}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )
        ) : isStreaming && !message.content ? (
          <div className="flex items-center gap-2 text-xs text-[var(--novair-text-secondary)] py-1">
            <RefreshCw className="h-3.5 w-3.5 animate-spin text-[var(--novair-accent)]" />
            <span>
              {message.modelUsed
                ? formatTemplate(t.messages.thinking, { model: message.modelUsed })
                : t.messages.preparing}
            </span>
          </div>
        ) : (
          <MarkdownRenderer
            content={message.content || (isStreaming ? '' : t.messages.noResponse)}
            streaming={isStreaming}
          />
        )}

        {!isStreaming && (
          <div className="flex flex-wrap items-center gap-1 pt-1 text-xs text-[var(--novair-text-muted)]">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 transition-colors hover:bg-[var(--novair-hover)] hover:text-[var(--novair-text)] whitespace-nowrap shrink-0"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? t.common.copied : t.common.copy}</span>
            </button>

            {isLastAssistant && (
              <button
                type="button"
                onClick={() => onRegenerate(message.id)}
                className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 transition-colors hover:bg-[var(--novair-hover)] hover:text-[var(--novair-text)] whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{t.messages.regenerate}</span>
              </button>
            )}

            {message.status === 'stopped' && isLastAssistant && (
              <button
                type="button"
                onClick={() => onContinue(message.id)}
                className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[var(--novair-accent)] transition-colors hover:bg-[var(--novair-hover)] whitespace-nowrap shrink-0"
              >
                <Play className="h-3.5 w-3.5" />
                <span>{t.messages.continue}</span>
              </button>
            )}

            {message.content && (
              <button
                type="button"
                onClick={() => onSpeakToggle(message)}
                className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 transition-colors hover:bg-[var(--novair-hover)] hover:text-[var(--novair-text)] whitespace-nowrap shrink-0"
              >
                {isSpeaking ? (
                  <>
                    <Square className="h-3 w-3 text-[var(--novair-accent)]" />
                    <span>{t.messages.stopAudio}</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="h-3.5 w-3.5" />
                    <span>{t.messages.readAloud}</span>
                  </>
                )}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
