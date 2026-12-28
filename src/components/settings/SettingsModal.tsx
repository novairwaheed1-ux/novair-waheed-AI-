import {
  Brain,
  Check,
  Cpu,
  Download,
  FolderLock,
  Info,
  Laptop,
  Lock,
  Mic,
  Pencil,
  Plus,
  RefreshCw,
  Shield,
  ShieldCheck,
  Sliders,
  Trash2,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useI18n } from '../../i18n/I18nContext';
import { novairApi } from '../../services/api';
import { detectVoiceCapabilities, listSpeechVoices } from '../../services/voice/voiceService';
import type {
  AgentPermissionKey,
  LocalAgentStatus,
  MemoryEntry,
  MemoryTier,
  ModelConfig,
  NovairSettings,
  OllamaStatus,
  SystemDiagnostics,
  ToolDefinition,
  ToolExecutionRecord,
} from '../../types/novair';
import { formatBytes, formatRelativeTime } from '../../utils/dateGroups';

export type SettingsSection = 'general' | 'models' | 'memory' | 'voice' | 'tools' | 'privacy' | 'about';

const PERMISSION_KEYS: AgentPermissionKey[] = [
  'readOnly',
  'fileEditing',
  'terminalExecution',
  'browserControl',
  'applicationControl',
];

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  settings: NovairSettings;
  onUpdateSettings: (patch: Partial<NovairSettings>) => Promise<void>;
  ollamaStatus: OllamaStatus | null;
  onRefreshOllama: () => Promise<void>;
  initialSection?: SettingsSection;
  localAgentStatus?: LocalAgentStatus;
  activeProjectWorkspacePath?: string | null;
  onToggleLocalPermission?: (key: AgentPermissionKey, value: boolean) => Promise<void>;
  onOpenLocalAgentPanel?: () => void;
}

export function SettingsModal({
  open,
  onClose,
  settings,
  onUpdateSettings,
  ollamaStatus,
  onRefreshOllama,
  initialSection = 'general',
  localAgentStatus,
  activeProjectWorkspacePath,
  onToggleLocalPermission,
  onOpenLocalAgentPanel,
}: SettingsModalProps) {
  const { language, t } = useI18n();
  const [section, setSection] = useState<SettingsSection>(initialSection);
  const [memories, setMemories] = useState<MemoryEntry[]>([]);
  const [newMemoryText, setNewMemoryText] = useState('');
  const [newMemoryTier, setNewMemoryTier] = useState<MemoryTier>('long_term');
  const [memoryError, setMemoryError] = useState<string | null>(null);
  const [tools, setTools] = useState<ToolDefinition[]>([]);
  const [toolHistory, setToolHistory] = useState<ToolExecutionRecord[]>([]);
  const [modelConfigs, setModelConfigs] = useState<ModelConfig[]>([]);
  const [diagnostics, setDiagnostics] = useState<SystemDiagnostics | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [ollamaUrlDraft, setOllamaUrlDraft] = useState(settings.ollamaBaseUrl);
  const [editingMemoryId, setEditingMemoryId] = useState<string | null>(null);
  const [editingMemoryDraft, setEditingMemoryDraft] = useState('');

  const voiceCaps = detectVoiceCapabilities();
  const speechVoices = listSpeechVoices();

  useEffect(() => {
    setOllamaUrlDraft(settings.ollamaBaseUrl);
  }, [settings.ollamaBaseUrl]);

  useEffect(() => {
    if (open) {
      setSection(initialSection);
    }
  }, [open, initialSection]);

  useEffect(() => {
    if (!open) return;
    novairApi.listMemories().then(setMemories).catch(() => {});
    novairApi.listTools().then(setTools).catch(() => {});
    novairApi.listToolHistory(40).then(setToolHistory).catch(() => {});
    novairApi.listModels().then(setModelConfigs).catch(() => {});
    novairApi.getDiagnostics().then(setDiagnostics).catch(() => {});
  }, [open, section]);

  if (!open) return null;

  const navItems: Array<{ id: SettingsSection; label: string; icon: typeof Sliders }> = [
    { id: 'general', label: t.settings.sections.general, icon: Sliders },
    { id: 'models', label: t.settings.sections.models, icon: Cpu },
    { id: 'memory', label: t.settings.sections.memory, icon: Brain },
    { id: 'voice', label: t.settings.sections.voice, icon: Mic },
    { id: 'tools', label: t.settings.sections.tools, icon: Wrench },
    { id: 'privacy', label: t.settings.sections.privacy, icon: Shield },
    { id: 'about', label: t.settings.sections.about, icon: Info },
  ];

  const handleAddMemory = async () => {
    if (!newMemoryText.trim()) return;
    setMemoryError(null);
    try {
      const res = await novairApi.createMemory({ tier: newMemoryTier, content: newMemoryText.trim() });
      if (!res.deduplicated) {
        setMemories((prev) => [res.entry, ...prev]);
      }
      setNewMemoryText('');
    } catch (err) {
      setMemoryError(err instanceof Error ? err.message : 'Unable to save memory');
    }
  };

  const handleExportBackup = async () => {
    const data = await novairApi.exportBackup();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `novair-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMessage(
      language === 'ar'
        ? 'تم تصدير النسخة الاحتياطية من SQLite بصيغة JSON.'
        : 'SQLite backup exported to JSON.',
    );
  };

  const handleRestoreFile = async (file: File | null) => {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const res = await novairApi.restoreBackup(parsed);
      setStatusMessage(
        language === 'ar'
          ? `تمت استعادة ${res.restoredConversations} محادثة و ${res.restoredProjects} مشروع و ${res.restoredMemories} ذاكرة.`
          : `Restored ${res.restoredConversations} conversations, ${res.restoredProjects} projects, and ${res.restoredMemories} memories.`,
      );
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : language === 'ar' ? 'فشلت الاستعادة' : 'Restore failed');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-[2px]">
      <div className="flex h-[82vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[var(--novair-border)] bg-[var(--novair-surface)] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--novair-border-subtle)] px-5 py-3.5">
          <h2 className="font-display text-sm font-semibold text-[var(--novair-text)]">{t.settings.title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
            className="rounded-lg p-1.5 text-[var(--novair-text-muted)] hover:bg-[var(--novair-hover)] hover:text-[var(--novair-text)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex min-h-0 flex-1">
          {/* Settings Navigation */}
          <nav className="w-52 shrink-0 space-y-1 border-e border-[var(--novair-border-subtle)] bg-[var(--novair-bg)]/40 p-3">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-start text-xs font-medium transition-colors ${
                    active
                      ? 'bg-[var(--novair-hover)] text-[var(--novair-text)]'
                      : 'text-[var(--novair-text-secondary)] hover:bg-[var(--novair-hover)]/60 hover:text-[var(--novair-text)]'
                  }`}
                >
                  <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[var(--novair-accent)]' : ''}`} />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Content */}
          <div className="flex-1 overflow-y-auto p-6 text-sm space-y-6">
            {statusMessage && (
              <div className="rounded-lg border border-[var(--novair-accent)]/40 bg-[var(--novair-accent)]/10 px-3.5 py-2 text-xs text-[var(--novair-text)]">
                {statusMessage}
              </div>
            )}

            {section === 'general' && (
              <div className="space-y-5 max-w-xl">
                <h3 className="font-display text-base font-semibold">{t.settings.sections.general}</h3>

                <div className="flex items-center justify-between border-b border-[var(--novair-border-subtle)] pb-4">
                  <div>
                    <div className="font-medium">{t.settings.languageLabel}</div>
                    <div className="text-xs text-[var(--novair-text-secondary)]">{t.settings.languageDesc}</div>
                  </div>
                  <div className="flex items-center gap-1 rounded-lg border border-[var(--novair-border)] bg-[var(--novair-bg)] p-1 text-xs">
                    <button
                      type="button"
                      onClick={() => void onUpdateSettings({ language: 'ar' })}
                      className={`rounded-md px-3 py-1 font-medium transition-colors ${
                        language === 'ar'
                          ? 'bg-[var(--novair-elevated)] text-[var(--novair-accent)]'
                          : 'text-[var(--novair-text-muted)]'
                      }`}
                    >
                      العربية
                    </button>
                    <button
                      type="button"
                      onClick={() => void onUpdateSettings({ language: 'en' })}
                      className={`rounded-md px-3 py-1 font-medium transition-colors ${
                        language === 'en'
                          ? 'bg-[var(--novair-elevated)] text-[var(--novair-accent)]'
                          : 'text-[var(--novair-text-muted)]'
                      }`}
                    >
                      English
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between border-b border-[var(--novair-border-subtle)] pb-4">
                  <div>
                    <div className="font-medium">{t.settings.appearance}</div>
                    <div className="text-xs text-[var(--novair-text-secondary)]">
                      {t.settings.appearanceDesc}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 rounded-lg border border-[var(--novair-border)] bg-[var(--novair-bg)] p-1 text-xs">
                    {(['dark', 'light'] as const).map((themeVal) => (
                      <button
                        key={themeVal}
                        type="button"
                        onClick={() => void onUpdateSettings({ theme: themeVal })}
                        className={`rounded-md px-3 py-1 font-medium transition-colors ${
                          settings.theme === themeVal
                            ? 'bg-[var(--novair-elevated)] text-[var(--novair-text)]'
                            : 'text-[var(--novair-text-muted)]'
                        }`}
                      >
                        {themeVal === 'dark' ? t.settings.dark : t.settings.light}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between border-b border-[var(--novair-border-subtle)] pb-4">
                  <div>
                    <div className="font-medium">{t.settings.compactMode}</div>
                    <div className="text-xs text-[var(--novair-text-secondary)]">
                      {t.settings.compactModeDesc}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.compactMode}
                    onChange={(e) => void onUpdateSettings({ compactMode: e.target.checked })}
                    className="h-4 w-4 accent-[#C8FF2E]"
                  />
                </div>

                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-medium">{t.settings.openLastChat}</div>
                    <div className="text-xs text-[var(--novair-text-secondary)]">
                      {t.settings.openLastChatDesc}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.launchOpenLastChat}
                    onChange={(e) => void onUpdateSettings({ launchOpenLastChat: e.target.checked })}
                    className="h-4 w-4 accent-[#C8FF2E]"
                  />
                </div>
              </div>
            )}

            {section === 'models' && (
              <div className="space-y-6 max-w-xl">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-base font-semibold">{t.settings.modelsTitle}</h3>
                  <button
                    type="button"
                    onClick={() => void onRefreshOllama()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--novair-border)] px-3 py-1.5 text-xs hover:bg-[var(--novair-hover)]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>{t.home.retryConnection}</span>
                  </button>
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-medium text-[var(--novair-text-secondary)]">
                    {t.settings.ollamaEndpoint}
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      dir="ltr"
                      value={ollamaUrlDraft}
                      onChange={(e) => setOllamaUrlDraft(e.target.value)}
                      className="ltr-isolate flex-1 rounded-lg border border-[var(--novair-border)] bg-[var(--novair-bg)] px-3 py-2 font-mono text-xs focus:border-[var(--novair-accent)] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void onUpdateSettings({ ollamaBaseUrl: ollamaUrlDraft.trim() })}
                      className="rounded-lg bg-[var(--novair-accent-strong)] px-3.5 py-2 text-xs font-semibold text-[var(--novair-accent-fg)]"
                    >
                      {t.common.save}
                    </button>
                  </div>
                  <div className="rounded-xl border border-[var(--novair-border-subtle)] bg-[var(--novair-elevated)] p-3 text-xs space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[var(--novair-text-secondary)]">{t.activity.environment}</span>
                      <span dir="ltr" className="ltr-isolate font-mono text-[var(--novair-text)]">
                        {ollamaStatus?.environment || 'detecting'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[var(--novair-text-secondary)]">{t.settings.connectionStatus}</span>
                      <span
                        className={
                          ollamaStatus?.connected
                            ? 'text-emerald-400'
                            : ollamaStatus?.errorCode === 'CLOUD_PREVIEW_NO_LOCAL_OLLAMA'
                              ? 'text-[var(--novair-text-secondary)]'
                              : 'text-amber-400'
                        }
                      >
                        {ollamaStatus?.connected
                          ? language === 'ar'
                            ? `متصل (${ollamaStatus.availableModels.length} نموذج محلي)`
                            : `Connected (${ollamaStatus.availableModels.length} local models detected)`
                          : ollamaStatus?.statusLabel || t.common.loading}
                      </span>
                    </div>
                    {ollamaStatus?.hint && (
                      <p className="pt-1 text-[11px] leading-relaxed text-[var(--novair-text-muted)]">
                        {ollamaStatus.hint}
                      </p>
                    )}
                  </div>
                </div>

                <div className="space-y-3 border-t border-[var(--novair-border-subtle)] pt-4">
                  <div className="text-xs font-semibold text-[var(--novair-text-secondary)]">
                    {t.settings.configuredModels}
                  </div>
                  {modelConfigs.map((cfg) => {
                    const detected = ollamaStatus?.availableModels.some((m) => m.name === cfg.modelId);
                    return (
                      <div
                        key={cfg.modelId}
                        className="rounded-xl border border-[var(--novair-border)] bg-[var(--novair-elevated)] p-3.5 space-y-2"
                      >
                        <div className="flex items-center justify-between">
                          <div>
                            <div dir="ltr" className="ltr-isolate font-mono text-xs font-semibold text-[var(--novair-text)]">
                              {cfg.modelId}
                            </div>
                            <div className="text-xs text-[var(--novair-text-secondary)]">{cfg.roleTag}</div>
                          </div>
                          <span className={`text-xs ${detected ? 'text-emerald-400' : 'text-[var(--novair-text-muted)]'}`}>
                            {detected ? t.settings.installed : t.settings.notDetected}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-3 pt-1 text-xs">
                          <label className="space-y-1">
                            <span className="text-[var(--novair-text-muted)]">
                              {t.settings.temperature} ({cfg.temperature})
                            </span>
                            <input
                              type="range"
                              min="0"
                              max="1"
                              step="0.05"
                              value={cfg.temperature}
                              onChange={async (e) => {
                                const updated = await novairApi.updateModelConfig(cfg.modelId, {
                                  temperature: Number(e.target.value),
                                });
                                setModelConfigs(updated);
                              }}
                              className="w-full accent-[#C8FF2E]"
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="text-[var(--novair-text-muted)]">{t.settings.contextWindow}</span>
                            <select
                              value={cfg.numCtx}
                              onChange={async (e) => {
                                const updated = await novairApi.updateModelConfig(cfg.modelId, {
                                  numCtx: Number(e.target.value),
                                });
                                setModelConfigs(updated);
                              }}
                              className="w-full rounded border border-[var(--novair-border)] bg-[var(--novair-bg)] px-2 py-1 font-mono text-xs"
                            >
                              <option value={16384}>16,384</option>
                              <option value={32768}>32,768</option>
                              <option value={65536}>65,536</option>
                              <option value={131072}>131,072</option>
                            </select>
                          </label>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {section === 'memory' && (
              <div className="space-y-5">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-base font-semibold">{t.settings.memoryTitle}</h3>
                  <label className="flex items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={settings.memoryEnabled}
                      onChange={(e) => void onUpdateSettings({ memoryEnabled: e.target.checked })}
                      className="h-4 w-4 accent-[#C8FF2E]"
                    />
                    <span>{t.settings.enableMemoryContext}</span>
                  </label>
                </div>

                <div className="flex gap-2">
                  <select
                    value={newMemoryTier}
                    onChange={(e) => setNewMemoryTier(e.target.value as MemoryTier)}
                    className="rounded-lg border border-[var(--novair-border)] bg-[var(--novair-bg)] px-2.5 py-2 text-xs"
                  >
                    <option value="long_term">{t.modals.memoryTiers.long_term}</option>
                    <option value="short_term">{t.modals.memoryTiers.short_term}</option>
                    <option value="project">{t.modals.memoryTiers.project}</option>
                    <option value="task">{t.modals.memoryTiers.task}</option>
                  </select>
                  <input
                    type="text"
                    value={newMemoryText}
                    onChange={(e) => setNewMemoryText(e.target.value)}
                    placeholder={t.modals.memoryPlaceholder}
                    className="flex-1 rounded-lg border border-[var(--novair-border)] bg-[var(--novair-bg)] px-3 py-2 text-xs focus:border-[var(--novair-accent)] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void handleAddMemory()}
                    className="inline-flex items-center gap-1 rounded-lg bg-[var(--novair-accent-strong)] px-3 py-2 text-xs font-semibold text-[var(--novair-accent-fg)]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{t.common.add}</span>
                  </button>
                </div>

                {memoryError && <p className="text-xs text-rose-400">{memoryError}</p>}

                <div className="space-y-2">
                  {memories.length === 0 ? (
                    <p className="text-xs text-[var(--novair-text-muted)]">
                      {t.modals.memorySecurityFooter}
                    </p>
                  ) : (
                    memories.map((m) => {
                      const isEditing = editingMemoryId === m.id;
                      return (
                        <div
                          key={m.id}
                          className="flex items-start justify-between gap-3 rounded-xl border border-[var(--novair-border-subtle)] bg-[var(--novair-elevated)] p-3 text-xs"
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="text-[11px] text-[var(--novair-text-muted)]">
                              {t.modals.memoryTiers[m.tier]} · {m.source} · {formatRelativeTime(m.updatedAt, language)}
                            </div>
                            {isEditing ? (
                              <div className="flex items-center gap-2 pt-1">
                                <input
                                  type="text"
                                  value={editingMemoryDraft}
                                  onChange={(e) => setEditingMemoryDraft(e.target.value)}
                                  className="flex-1 rounded-lg border border-[var(--novair-accent)] bg-[var(--novair-bg)] px-2.5 py-1 text-xs text-[var(--novair-text)] focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const clean = editingMemoryDraft.trim();
                                    if (!clean) return;
                                    try {
                                      const updated = await novairApi.updateMemory(m.id, clean);
                                      setMemories((prev) => prev.map((item) => (item.id === m.id ? updated : item)));
                                      setEditingMemoryId(null);
                                      setMemoryError(null);
                                    } catch (err) {
                                      setMemoryError(err instanceof Error ? err.message : 'Unable to update memory');
                                    }
                                  }}
                                  className="rounded-lg bg-[var(--novair-accent-strong)] p-1.5 text-[var(--novair-accent-fg)]"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingMemoryId(null)}
                                  className="rounded-lg p-1.5 text-[var(--novair-text-muted)] hover:bg-[var(--novair-hover)]"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            ) : (
                              <div className="text-[var(--novair-text)] break-words">{m.content}</div>
                            )}
                          </div>
                          {!isEditing && (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                title={t.common.edit}
                                onClick={() => {
                                  setEditingMemoryId(m.id);
                                  setEditingMemoryDraft(m.content);
                                }}
                                className="rounded p-1 text-[var(--novair-text-muted)] hover:text-[var(--novair-accent)]"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                title={t.common.delete}
                                onClick={async () => {
                                  await novairApi.deleteMemory(m.id);
                                  setMemories((prev) => prev.filter((item) => item.id !== m.id));
                                }}
                                className="rounded p-1 text-[var(--novair-text-muted)] hover:text-rose-400"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {section === 'voice' && (
              <div className="space-y-5 max-w-xl">
                <h3 className="font-display text-base font-semibold">{t.settings.voiceTitle}</h3>
                <div className="rounded-xl border border-[var(--novair-border)] bg-[var(--novair-elevated)] p-3.5 text-xs space-y-1.5">
                  <div>
                    <span className="text-[var(--novair-text-secondary)]">{t.settings.engine} </span>
                    <span dir="ltr" className="ltr-isolate font-medium text-[var(--novair-text)]">
                      {voiceCaps.engineLabel}
                    </span>
                  </div>
                  <div>
                    <span className="text-[var(--novair-text-secondary)]">{t.settings.stt} </span>
                    <span className={voiceCaps.sttSupported ? 'text-emerald-400' : 'text-amber-400'}>
                      {voiceCaps.sttSupported ? t.settings.available : t.settings.unavailableRuntime}
                    </span>
                  </div>
                  <div>
                    <span className="text-[var(--novair-text-secondary)]">{t.settings.tts} </span>
                    <span className={voiceCaps.ttsSupported ? 'text-emerald-400' : 'text-amber-400'}>
                      {voiceCaps.ttsSupported ? t.settings.available : t.settings.unavailableRuntime}
                    </span>
                  </div>
                </div>

                <label className="block space-y-1.5 text-xs">
                  <span className="text-[var(--novair-text-secondary)]">
                    {t.settings.speechRate} ({settings.voiceRate.toFixed(1)}x)
                  </span>
                  <input
                    type="range"
                    min="0.7"
                    max="1.5"
                    step="0.1"
                    value={settings.voiceRate}
                    onChange={(e) => void onUpdateSettings({ voiceRate: Number(e.target.value) })}
                    className="w-full accent-[#C8FF2E]"
                  />
                </label>

                {speechVoices.length > 0 && (
                  <label className="block space-y-1.5 text-xs">
                    <span className="text-[var(--novair-text-secondary)]">{t.settings.systemVoice}</span>
                    <select
                      value={settings.voiceName}
                      onChange={(e) => void onUpdateSettings({ voiceName: e.target.value })}
                      className="w-full rounded-lg border border-[var(--novair-border)] bg-[var(--novair-bg)] px-3 py-2 text-xs"
                    >
                      <option value="">{t.settings.systemDefault}</option>
                      {speechVoices.map((v) => (
                        <option key={v.name} value={v.name}>
                          {v.name} ({v.lang})
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
            )}

            {section === 'tools' && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-base font-semibold">{t.settings.toolsTitle}</h3>
                  {onOpenLocalAgentPanel && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenLocalAgentPanel();
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--novair-border)] bg-[var(--novair-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--novair-text)] hover:bg-[var(--novair-hover)]"
                    >
                      <Laptop className="h-3.5 w-3.5 text-[var(--novair-pink)]" />
                      <span>{t.settings.manageLocalAgent}</span>
                    </button>
                  )}
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-medium text-[var(--novair-text-secondary)]">
                    {t.settings.permissionPosture}
                  </label>
                  <select
                    value={settings.permissionPosture}
                    onChange={(e) =>
                      void onUpdateSettings({
                        permissionPosture: e.target.value as NovairSettings['permissionPosture'],
                      })
                    }
                    className="w-full max-w-md rounded-lg border border-[var(--novair-border)] bg-[var(--novair-bg)] px-3 py-2 text-xs"
                  >
                    <option value="balanced">{t.settings.postureBalanced}</option>
                    <option value="strict">{t.settings.postureStrict}</option>
                    <option value="workspace_trusted">{t.settings.postureTrusted}</option>
                  </select>
                </div>

                {/* Authorized Local Tool Paths */}
                <div className="rounded-xl border border-[var(--novair-border)] bg-[var(--novair-elevated)] p-3.5 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-semibold text-[var(--novair-text)]">
                      <FolderLock className="h-3.5 w-3.5 text-[var(--novair-accent)]" />
                      <span>{t.settings.authorizedPaths}</span>
                    </div>
                    <span className="font-mono text-[11px] text-[var(--novair-text-muted)]">
                      {localAgentStatus?.connected && localAgentStatus?.authenticated
                        ? `${localAgentStatus.allowedDirectories.length}`
                        : t.studio.files.sourceWorkspaceSandbox}
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    {diagnostics?.securityPolicy?.workspaceRoot && (
                      <div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--novair-border-subtle)] bg-[var(--novair-bg)] px-2.5 py-1.5">
                        <span className="text-[var(--novair-text-secondary)]">{t.settings.serverWorkspaceRoot}</span>
                        <span dir="ltr" className="ltr-isolate truncate font-mono text-[11px] text-[var(--novair-text)]">
                          {diagnostics.securityPolicy.workspaceRoot}
                        </span>
                      </div>
                    )}

                    {activeProjectWorkspacePath && (
                      <div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--novair-border-subtle)] bg-[var(--novair-bg)] px-2.5 py-1.5">
                        <span className="text-[var(--novair-text-secondary)]">{t.settings.activeProjectScope}</span>
                        <span dir="ltr" className="ltr-isolate truncate font-mono text-[11px] text-[var(--novair-accent)]">
                          {activeProjectWorkspacePath}
                        </span>
                      </div>
                    )}

                    {(localAgentStatus?.connected && localAgentStatus?.authenticated
                      ? localAgentStatus.allowedDirectories
                      : diagnostics?.securityPolicy?.allowedDirectories ?? []
                    ).map((dir) => (
                      <div
                        key={dir}
                        className="flex items-center justify-between gap-2 rounded-lg border border-[var(--novair-border-subtle)] bg-[var(--novair-bg)] px-2.5 py-1.5"
                      >
                        <span className="text-[var(--novair-text-secondary)]">
                          {localAgentStatus?.authenticated ? t.activity.permittedWorkspaces : 'NOVAIR_ALLOWED_DIRS'}
                        </span>
                        <span dir="ltr" className="ltr-isolate truncate font-mono text-[11px] text-[var(--novair-text)]" title={dir}>
                          {dir}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Local Agent 5 Independent Permissions */}
                <div className="rounded-xl border border-[var(--novair-border)] bg-[var(--novair-elevated)] p-3.5 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-semibold text-[var(--novair-text)]">
                      <Lock className="h-3.5 w-3.5 text-[var(--novair-pink)]" />
                      <span>{t.settings.localAgentPermissions}</span>
                    </div>
                    <span
                      dir="ltr"
                      className={`ltr-isolate ${
                        localAgentStatus?.connected && localAgentStatus?.authenticated
                          ? 'font-medium text-emerald-400'
                          : 'text-[var(--novair-text-muted)]'
                      }`}
                    >
                      {localAgentStatus?.connected && localAgentStatus?.authenticated
                        ? localAgentStatus.url
                        : diagnostics?.securityPolicy?.localAgentUrl ?? 'http://127.0.0.1:47719'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {PERMISSION_KEYS.map((key) => {
                      const isPaired = Boolean(localAgentStatus?.connected && localAgentStatus?.authenticated);
                      const checked = localAgentStatus ? localAgentStatus.permissions[key] : key === 'readOnly';
                      const info = t.activity.permissions[key];
                      return (
                        <label
                          key={key}
                          className={`flex items-center justify-between gap-2 rounded-lg border border-[var(--novair-border-subtle)] bg-[var(--novair-bg)] px-2.5 py-2 ${
                            isPaired && onToggleLocalPermission ? 'cursor-pointer' : 'opacity-85'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="font-medium text-[var(--novair-text)]">{info.label}</div>
                            <div className="truncate text-[11px] text-[var(--novair-text-muted)]">{info.desc}</div>
                          </div>
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={!isPaired || !onToggleLocalPermission}
                            onChange={(e) => {
                              if (onToggleLocalPermission) {
                                void onToggleLocalPermission(key, e.target.checked);
                              }
                            }}
                            className="h-3.5 w-3.5 shrink-0 accent-[#C8FF2E]"
                          />
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* Safety Guardrails */}
                {diagnostics?.securityPolicy && (
                  <div className="rounded-xl border border-[var(--novair-border)] bg-[var(--novair-elevated)] p-3.5 space-y-3 text-xs">
                    <div className="flex items-center gap-1.5 font-semibold text-[var(--novair-text)]">
                      <ShieldCheck className="h-3.5 w-3.5 text-[var(--novair-accent)]" />
                      <span>{t.settings.guardrailsTitle}</span>
                    </div>

                    <ul className="space-y-1.5 text-[11px] text-[var(--novair-text-secondary)]">
                      {diagnostics.securityPolicy.guardrails.map((rule) => (
                        <li key={rule} className="flex items-start gap-2">
                          <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--novair-accent)]" />
                          <span dir="ltr" className="ltr-isolate">{rule}</span>
                        </li>
                      ))}
                    </ul>

                    <div className="grid grid-cols-1 gap-2 border-t border-[var(--novair-border-subtle)] pt-2.5 sm:grid-cols-2 text-[11px]">
                      <div className="rounded-lg bg-[var(--novair-bg)] p-2.5 space-y-1">
                        <div className="font-medium text-[var(--novair-text)]">
                          {t.settings.allowedCommands} ({diagnostics.securityPolicy.allowedTerminalCommands.length})
                        </div>
                        <div dir="ltr" className="ltr-isolate font-mono text-[10px] leading-relaxed text-[var(--novair-text-muted)]">
                          {diagnostics.securityPolicy.allowedTerminalCommands.join(', ')}
                        </div>
                      </div>
                      <div className="rounded-lg bg-[var(--novair-bg)] p-2.5 space-y-1">
                        <div className="font-medium text-[var(--novair-text)]">{t.settings.blockedFilesDirs}</div>
                        <div dir="ltr" className="ltr-isolate font-mono text-[10px] leading-relaxed text-[var(--novair-text-muted)]">
                          {[...diagnostics.securityPolicy.blockedFiles, ...diagnostics.securityPolicy.blockedSegments].join(', ')}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <div className="text-xs font-semibold text-[var(--novair-text-secondary)]">
                    {t.settings.registeredTools} ({tools.length})
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {tools.map((toolItem) => (
                      <div
                        key={toolItem.id}
                        className="rounded-lg border border-[var(--novair-border-subtle)] bg-[var(--novair-elevated)] p-2.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span dir="ltr" className="ltr-isolate font-mono font-medium text-[var(--novair-text)]">
                            {toolItem.id}
                          </span>
                          <span className="text-[11px] text-[var(--novair-text-muted)]">{toolItem.permissionLevel}</span>
                        </div>
                        <p className="mt-1 text-[11px] text-[var(--novair-text-secondary)]">{toolItem.description}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-semibold text-[var(--novair-text-secondary)]">
                    {t.modals.toolsAuditLog}
                  </div>
                  {toolHistory.length === 0 ? (
                    <p className="text-xs text-[var(--novair-text-muted)]">{t.modals.toolsAuditEmpty}</p>
                  ) : (
                    <div className="space-y-1.5">
                      {toolHistory.slice(0, 12).map((h) => (
                        <div
                          key={h.id}
                          className="flex items-center justify-between rounded-lg border border-[var(--novair-border-subtle)] bg-[var(--novair-bg)] px-3 py-2 text-xs"
                        >
                          <span dir="ltr" className="ltr-isolate font-mono">{h.toolId}</span>
                          <span className="text-[var(--novair-text-muted)] tabular-nums">
                            {h.approvalStatus} · {h.durationMs ?? 0}ms · {formatRelativeTime(h.executedAt, language)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {section === 'privacy' && (
              <div className="space-y-5 max-w-xl">
                <h3 className="font-display text-base font-semibold">{t.settings.privacyTitle}</h3>

                <div className="flex items-center justify-between border-b border-[var(--novair-border-subtle)] pb-4">
                  <div>
                    <div className="font-medium">{t.settings.localOnlyMode}</div>
                    <div className="text-xs text-[var(--novair-text-secondary)]">
                      {t.settings.localOnlyModeDesc}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.localOnlyMode}
                    onChange={(e) => void onUpdateSettings({ localOnlyMode: e.target.checked })}
                    className="h-4 w-4 accent-[#C8FF2E]"
                  />
                </div>

                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-medium">{t.settings.allowWebSearch}</div>
                    <div className="text-xs text-[var(--novair-text-secondary)]">
                      {t.settings.allowWebSearchDesc}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    disabled={settings.localOnlyMode}
                    checked={!settings.localOnlyMode && settings.webSearchEnabled}
                    onChange={(e) => void onUpdateSettings({ webSearchEnabled: e.target.checked })}
                    className="h-4 w-4 accent-[#C8FF2E]"
                  />
                </div>
              </div>
            )}

            {section === 'about' && (
              <div className="space-y-5 max-w-xl">
                <h3 className="font-display text-base font-semibold">{t.settings.aboutTitle}</h3>

                {diagnostics && (
                  <div className="rounded-xl border border-[var(--novair-border)] bg-[var(--novair-elevated)] p-4 text-xs space-y-2">
                    <div className="flex justify-between">
                      <span className="text-[var(--novair-text-secondary)]">{t.settings.version}</span>
                      <span dir="ltr" className="ltr-isolate font-mono">NOVAIR AI 1.0.0</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--novair-text-secondary)]">{t.settings.runtimeBridge}</span>
                      <span dir="ltr" className="ltr-isolate font-mono">{diagnostics.runtime}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--novair-text-secondary)]">{t.activity.environment}</span>
                      <span dir="ltr" className="ltr-isolate font-mono">{diagnostics.environment}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--novair-text-secondary)]">{t.settings.platformArch}</span>
                      <span dir="ltr" className="ltr-isolate font-mono">
                        {diagnostics.platform} · {diagnostics.arch}
                      </span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span className="text-[var(--novair-text-secondary)]">{t.settings.sqliteDb}</span>
                      <span dir="ltr" className="ltr-isolate truncate font-mono">{diagnostics.sqlitePath}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--novair-text-secondary)]">{t.settings.dbSize}</span>
                      <span className="font-mono tabular-nums">{formatBytes(diagnostics.sqliteSizeBytes)}</span>
                    </div>
                    <div className="flex justify-between border-t border-[var(--novair-border-subtle)] pt-2 tabular-nums">
                      <span className="text-[var(--novair-text-secondary)]">{t.settings.storedRecords}</span>
                      <span className="font-mono">
                        {diagnostics.counts.conversations} / {diagnostics.counts.messages} / {diagnostics.counts.memories}
                      </span>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void handleExportBackup()}
                    className="inline-flex items-center gap-2 rounded-lg border border-[var(--novair-border)] bg-[var(--novair-elevated)] px-3.5 py-2 text-xs font-medium hover:bg-[var(--novair-hover)]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>{t.settings.exportBackup}</span>
                  </button>

                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--novair-border)] bg-[var(--novair-elevated)] px-3.5 py-2 text-xs font-medium hover:bg-[var(--novair-hover)]">
                    <Upload className="h-3.5 w-3.5" />
                    <span>{t.settings.restoreBackup}</span>
                    <input
                      type="file"
                      accept=".json"
                      className="hidden"
                      onChange={(e) => {
                        void handleRestoreFile(e.target.files?.[0] ?? null);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
