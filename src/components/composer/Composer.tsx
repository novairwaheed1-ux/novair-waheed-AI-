import {
  ArrowUp,
  Bot,
  ChevronDown,
  FileText,
  Mic,
  MicOff,
  Paperclip,
  Square,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
} from 'react';
import { useI18n } from '../../i18n/I18nContext';
import { formatTemplate } from '../../i18n/translations';
import type { AttachmentItem, ModelMode, OllamaStatus } from '../../types/novair';
import { formatBytes } from '../../utils/dateGroups';

interface ComposerProps {
  value: string;
  onChange: (val: string) => void;
  onSend: () => void;
  onStop: () => void;
  isStreaming: boolean;
  modelMode: ModelMode;
  onModelModeChange: (mode: ModelMode) => void;
  preferredModel?: string | null;
  onPreferredModelChange?: (modelId: string | null) => void;
  agentMode: boolean;
  onToggleAgentMode: () => void;
  attachments: AttachmentItem[];
  onAttachFiles: (files: FileList | File[]) => Promise<void>;
  onRemoveAttachment: (id: string) => void;
  isUploadingAttachment: boolean;
  isRecording: boolean;
  onToggleVoiceInput: () => void;
  voiceSupported: boolean;
  ollamaStatus: OllamaStatus | null;
  centered?: boolean;
}

export function Composer({
  value,
  onChange,
  onSend,
  onStop,
  isStreaming,
  modelMode,
  onModelModeChange,
  preferredModel = null,
  onPreferredModelChange,
  agentMode,
  onToggleAgentMode,
  attachments,
  onAttachFiles,
  onRemoveAttachment,
  isUploadingAttachment,
  isRecording,
  onToggleVoiceInput,
  voiceSupported,
  ollamaStatus,
  centered = false,
}: ComposerProps) {
  const { t } = useI18n();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const modeLabels: Record<ModelMode, { short: string; detail: string }> = {
    auto: { short: t.composer.autoRouting, detail: t.composer.autoDetail },
    general: { short: 'sec-analyst:latest', detail: t.composer.generalDetail },
    coding: { short: 'qwen3-coder:30b', detail: t.composer.codingDetail },
  };

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 210)}px`;
  }, [value]);

  useEffect(() => {
    const handleClickOutside = (ev: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(ev.target as Node)) {
        setModeMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!isStreaming && (value.trim() || attachments.length > 0)) {
        onSend();
      }
    }
  };

  const handleDrop = useCallback(
    async (e: DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      setDragOver(false);
      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        await onAttachFiles(e.dataTransfer.files);
      }
    },
    [onAttachFiles],
  );

  const handlePaste = async (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = e.clipboardData?.files;
    if (files && files.length > 0) {
      e.preventDefault();
      await onAttachFiles(files);
    }
  };

  const canSend = !isStreaming && (value.trim().length > 0 || attachments.length > 0) && !isUploadingAttachment;
  const activeSelectorLabel = preferredModel || modeLabels[modelMode].short;
  const extraDetectedModels = (ollamaStatus?.availableModels ?? []).filter(
    (m) => !m.name.startsWith('sec-analyst') && !m.name.startsWith('qwen3-coder'),
  );

  return (
    <div className={`w-full ${centered ? 'max-w-[820px]' : 'max-w-[840px]'} mx-auto`}>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
        className={`relative rounded-2xl border transition-colors bg-[var(--novair-elevated)] shadow-lg ${
          dragOver
            ? 'border-[var(--novair-accent)] bg-[var(--novair-hover)]'
            : 'border-[var(--novair-border)] focus-within:border-[var(--novair-accent)]/70'
        }`}
      >
        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-2 border-b border-[var(--novair-border-subtle)] px-3.5 pt-3 pb-2.5">
            {attachments.map((att) => (
              <div
                key={att.id}
                className="flex items-center gap-2 rounded-lg border border-[var(--novair-border)] bg-[var(--novair-surface)] px-2.5 py-1.5 text-xs"
              >
                <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--novair-accent)]" />
                <span className="max-w-[160px] truncate font-medium text-[var(--novair-text)] ltr-isolate" dir="ltr">
                  {att.name}
                </span>
                <span className="tabular-nums text-[var(--novair-text-muted)]">{formatBytes(att.sizeBytes)}</span>
                <button
                  type="button"
                  onClick={() => onRemoveAttachment(att.id)}
                  aria-label={att.name}
                  className="rounded p-0.5 text-[var(--novair-text-muted)] hover:bg-[var(--novair-hover)] hover:text-[var(--novair-text)]"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          rows={centered ? 3 : 1}
          placeholder={isRecording ? t.composer.listeningPlaceholder : t.composer.placeholder}
          className="w-full resize-none bg-transparent px-4 pt-3.5 pb-2 text-[15px] leading-relaxed text-[var(--novair-text)] placeholder:text-[var(--novair-text-muted)] focus:outline-none"
        />

        <div className="flex flex-wrap items-center justify-between gap-2 px-3 pb-3 pt-1">
          <div className="flex items-center gap-1.5">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".txt,.md,.pdf,.docx,.json,.csv,.ts,.tsx,.js,.jsx,.rs,.py,.swift,.go,.sql,.css,.html,.yaml,.yml,.toml"
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  void onAttachFiles(e.target.files);
                  e.target.value = '';
                }
              }}
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploadingAttachment}
              title={t.composer.attachTitle}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-[var(--novair-text-secondary)] transition-colors hover:bg-[var(--novair-hover)] hover:text-[var(--novair-text)] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Paperclip className="h-4 w-4" />
              <span className="hidden sm:inline">
                {isUploadingAttachment ? t.composer.extracting : t.composer.attach}
              </span>
            </button>

            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setModeMenuOpen((o) => !o)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--novair-border-subtle)] bg-[var(--novair-surface)] px-2.5 text-xs font-medium text-[var(--novair-text-secondary)] transition-colors hover:border-[var(--novair-border)] hover:bg-[var(--novair-hover)] hover:text-[var(--novair-text)] whitespace-nowrap shrink-0"
              >
                <span className="max-w-[165px] truncate">{activeSelectorLabel}</span>
                <ChevronDown className="h-3.5 w-3.5 opacity-70" />
              </button>

              {modeMenuOpen && (
                <div className="absolute bottom-10 start-0 z-30 max-h-80 w-76 overflow-y-auto rounded-xl border border-[var(--novair-border)] bg-[var(--novair-surface)] p-1.5 shadow-2xl">
                  {(['auto', 'general', 'coding'] as ModelMode[]).map((mode) => {
                    const active = !preferredModel && modelMode === mode;
                    const available =
                      mode === 'auto'
                        ? ollamaStatus?.connected
                        : mode === 'general'
                          ? ollamaStatus?.secAnalystAvailable
                          : ollamaStatus?.qwenCoderAvailable;
                    return (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => {
                          onPreferredModelChange?.(null);
                          onModelModeChange(mode);
                          setModeMenuOpen(false);
                        }}
                        className={`flex w-full flex-col items-start rounded-lg px-3 py-2 text-start transition-colors ${
                          active ? 'bg-[var(--novair-hover)] text-[var(--novair-text)]' : 'hover:bg-[var(--novair-hover)]/60'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between text-xs font-semibold">
                          <span className={active ? 'text-[var(--novair-accent)]' : ''}>
                            {modeLabels[mode].short}
                          </span>
                          <span className="text-[11px] font-normal text-[var(--novair-text-muted)]">
                            {ollamaStatus?.connected
                              ? available
                                ? t.common.ready
                                : t.composer.notPulled
                              : t.common.offline}
                          </span>
                        </div>
                        <span className="mt-0.5 text-[11px] text-[var(--novair-text-secondary)]">
                          {modeLabels[mode].detail}
                        </span>
                      </button>
                    );
                  })}

                  {extraDetectedModels.length > 0 && (
                    <div className="mt-1 border-t border-[var(--novair-border-subtle)] pt-1.5">
                      <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--novair-text-muted)]">
                        {t.composer.detectedLocalModels}
                      </div>
                      {extraDetectedModels.map((m) => {
                        const active = preferredModel === m.name;
                        return (
                          <button
                            key={m.name}
                            type="button"
                            onClick={() => {
                              onPreferredModelChange?.(m.name);
                              setModeMenuOpen(false);
                            }}
                            dir="ltr"
                            className={`ltr-isolate flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-left font-mono text-xs transition-colors ${
                              active
                                ? 'bg-[var(--novair-hover)] text-[var(--novair-accent)]'
                                : 'text-[var(--novair-text-secondary)] hover:bg-[var(--novair-hover)]/60 hover:text-[var(--novair-text)]'
                            }`}
                          >
                            <span className="truncate">{m.name}</span>
                            <span className="text-[10px] text-[var(--novair-text-muted)]">{t.common.ready}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onToggleAgentMode}
              title={t.composer.agentTitle}
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                agentMode
                  ? 'border-[var(--novair-pink)]/60 bg-[var(--novair-pink-soft)] text-[var(--novair-pink)]'
                  : 'border-transparent text-[var(--novair-text-secondary)] hover:bg-[var(--novair-hover)] hover:text-[var(--novair-text)]'
              }`}
            >
              <Bot className="h-3.5 w-3.5" />
              <span>{t.composer.agent}</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleVoiceInput}
              disabled={!voiceSupported}
              title={
                voiceSupported
                  ? isRecording
                    ? t.composer.voiceStop
                    : t.composer.voiceStart
                  : t.composer.voiceUnavailable
              }
              className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                isRecording
                  ? 'bg-rose-500/20 text-rose-400 hover:bg-rose-500/30'
                  : 'text-[var(--novair-text-secondary)] hover:bg-[var(--novair-hover)] hover:text-[var(--novair-text)] disabled:opacity-40'
              }`}
            >
              {isRecording ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>

            {isStreaming ? (
              <button
                type="button"
                onClick={onStop}
                title={t.composer.stopGenerating}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--novair-text)] text-[var(--novair-bg)] transition-opacity hover:opacity-90"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onSend}
                disabled={!canSend}
                title={t.composer.sendTitle}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--novair-accent-strong)] text-[var(--novair-accent-fg)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-35"
              >
                <ArrowUp className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      <p className="mt-2 text-center text-[11px] text-[var(--novair-text-muted)]">
        {formatTemplate(t.composer.footerNote, {
          url: ollamaStatus?.baseUrl || 'http://localhost:11434',
        })}
      </p>
    </div>
  );
}
