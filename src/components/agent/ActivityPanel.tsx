import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Cpu,
  FolderPlus,
  Laptop,
  Loader2,
  PanelRightClose,
  Play,
  RefreshCw,
  ShieldAlert,
  Square,
  Terminal,
  Wrench,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { useI18n } from '../../i18n/I18nContext';
import { formatTemplate } from '../../i18n/translations';
import type {
  AgentPermissionKey,
  AgentTask,
  LocalAgentStatus,
  OllamaStatus,
  ToolExecutionRecord,
} from '../../types/novair';
import { formatRelativeTime } from '../../utils/dateGroups';

interface ActivityPanelProps {
  open: boolean;
  onClose: () => void;
  embedded?: boolean;
  ollamaStatus: OllamaStatus | null;
  isRetryingOllama?: boolean;
  onRetryConnection?: () => void;
  activeModel: string | null;
  switchingNotice: string | null;
  agentMode: boolean;
  currentTask: AgentTask | null;
  activeToolName: string | null;
  recentExecutions: ToolExecutionRecord[];
  localAgentStatus: LocalAgentStatus;
  onPairLocalAgent: (pairingCode: string, agentUrl: string) => Promise<void>;
  onDisconnectLocalAgent: () => void;
  onRefreshLocalAgent: () => Promise<void>;
  onToggleLocalPermission: (key: AgentPermissionKey, value: boolean) => Promise<void>;
  onAddLocalWorkspace: (dirPath: string) => Promise<void>;
  onRemoveLocalWorkspace?: (dirPath: string) => Promise<void>;
  onStopLocalProcess: (processId: string) => Promise<void>;
  onControlLocalAgentProcess?: (action: 'start' | 'stop') => Promise<string | null>;
}

const PERMISSION_KEYS: AgentPermissionKey[] = [
  'readOnly',
  'fileEditing',
  'terminalExecution',
  'browserControl',
  'applicationControl',
];

export function ActivityPanel({
  open,
  onClose,
  embedded = false,
  ollamaStatus,
  isRetryingOllama = false,
  onRetryConnection,
  activeModel,
  switchingNotice,
  agentMode,
  currentTask,
  activeToolName,
  recentExecutions,
  localAgentStatus,
  onPairLocalAgent,
  onDisconnectLocalAgent,
  onRefreshLocalAgent,
  onToggleLocalPermission,
  onAddLocalWorkspace,
  onRemoveLocalWorkspace,
  onStopLocalProcess,
  onControlLocalAgentProcess,
}: ActivityPanelProps) {
  const { language, t } = useI18n();
  const [agentUrlInput, setAgentUrlInput] = useState(localAgentStatus.url || 'http://127.0.0.1:47719');
  const [pairingCodeInput, setPairingCodeInput] = useState('');
  const [workspaceInput, setWorkspaceInput] = useState('');
  const [pairingBusy, setPairingBusy] = useState(false);
  const [agentErr, setAgentErr] = useState<string | null>(null);
  const [expandedProcLogs, setExpandedProcLogs] = useState<Record<string, boolean>>({});

  if (!open && !embedded) return null;

  const isPreview = ollamaStatus?.errorCode === 'CLOUD_PREVIEW_NO_LOCAL_OLLAMA';
  const canStartLocally = ollamaStatus?.environment === 'local_dev' && Boolean(onControlLocalAgentProcess);
  const isPaired = localAgentStatus.connected && localAgentStatus.authenticated;

  const handlePair = async () => {
    if (!pairingCodeInput.trim()) return;
    setPairingBusy(true);
    setAgentErr(null);
    try {
      await onPairLocalAgent(pairingCodeInput.trim(), agentUrlInput.trim());
      setPairingCodeInput('');
    } catch (err) {
      setAgentErr(err instanceof Error ? err.message : 'Pairing failed');
    } finally {
      setPairingBusy(false);
    }
  };

  const handleLocalStart = async () => {
    if (!onControlLocalAgentProcess) return;
    setPairingBusy(true);
    setAgentErr(null);
    try {
      const autoCode = await onControlLocalAgentProcess('start');
      if (autoCode) {
        setPairingCodeInput(autoCode);
        await onPairLocalAgent(autoCode, agentUrlInput.trim());
        setPairingCodeInput('');
      } else {
        await onRefreshLocalAgent();
      }
    } catch (err) {
      setAgentErr(err instanceof Error ? err.message : 'Unable to start Local Agent');
    } finally {
      setPairingBusy(false);
    }
  };

  const handleAddWorkspace = async () => {
    if (!workspaceInput.trim()) return;
    setAgentErr(null);
    try {
      await onAddLocalWorkspace(workspaceInput.trim());
      setWorkspaceInput('');
    } catch (err) {
      setAgentErr(err instanceof Error ? err.message : 'Unable to add directory');
    }
  };

  const body = (
    <div className="flex-1 space-y-5 overflow-y-auto p-4 text-xs">
      {/* Model & Runtime State */}
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--novair-text-muted)]">
            <Cpu className="h-3.5 w-3.5" />
            <span>{t.activity.modelRuntime}</span>
          </div>
          {onRetryConnection && (
            <button
              type="button"
              onClick={onRetryConnection}
              disabled={isRetryingOllama}
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-[var(--novair-accent)] hover:bg-[var(--novair-hover)] disabled:opacity-50"
            >
              <RefreshCw className={`h-3 w-3 ${isRetryingOllama ? 'animate-spin' : ''}`} />
              <span>{t.common.retry}</span>
            </button>
          )}
        </div>

        <div className="rounded-xl border border-[var(--novair-border)] bg-[var(--novair-elevated)] p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[var(--novair-text-secondary)]">{t.activity.environment}</span>
            <span className="font-mono text-[11px] text-[var(--novair-text)]">
              {ollamaStatus?.environment === 'cloud_preview'
                ? t.activity.envCloud
                : ollamaStatus?.environment === 'tauri_desktop'
                  ? t.activity.envTauri
                  : t.activity.envLocal}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[var(--novair-text-secondary)]">{t.activity.ollama}</span>
            <span
              className={
                ollamaStatus?.connected
                  ? 'font-medium text-emerald-400'
                  : isPreview
                    ? 'font-medium text-[var(--novair-text-secondary)]'
                    : 'font-medium text-amber-400'
              }
            >
              {ollamaStatus?.connected
                ? t.activity.connected
                : isPreview
                  ? t.activity.unavailablePreview
                  : t.activity.disconnected}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[var(--novair-text-secondary)]">{t.activity.activeModel}</span>
            <span className="truncate font-mono text-[var(--novair-text)] ltr-isolate" dir="ltr">
              {activeModel || ollamaStatus?.runningModels[0]?.name || t.common.standby}
            </span>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-[var(--novair-text-secondary)]">{t.activity.agentMode}</span>
            <span className="text-[var(--novair-text)]">
              {agentMode ? t.activity.enabledMode : t.activity.standardChat}
            </span>
          </div>

          {ollamaStatus?.hint && !ollamaStatus.connected && (
            <div className="rounded-lg border border-[var(--novair-border-subtle)] bg-[var(--novair-surface)] px-2.5 py-2 text-[11px] leading-relaxed text-[var(--novair-text-secondary)]">
              {ollamaStatus.hint}
            </div>
          )}

          {switchingNotice && (
            <div className="rounded-lg border border-[var(--novair-border-subtle)] bg-[var(--novair-surface)] px-2.5 py-1.5 text-[11px] text-[var(--novair-accent)]">
              {switchingNotice}
            </div>
          )}
        </div>
      </section>

      {/* NOVAIR Local Agent (macOS Device Control) */}
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--novair-text-muted)]">
            <Laptop className="h-3.5 w-3.5 text-[var(--novair-pink)]" />
            <span>{t.activity.localAgentTitle}</span>
          </div>
          <button
            type="button"
            onClick={() => void onRefreshLocalAgent()}
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-[var(--novair-accent)] hover:bg-[var(--novair-hover)]"
          >
            <RefreshCw className="h-3 w-3" />
            <span>{t.activity.check}</span>
          </button>
        </div>

        <div className="rounded-xl border border-[var(--novair-border)] bg-[var(--novair-elevated)] p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[var(--novair-text-secondary)]">{t.activity.status}</span>
            <span className={isPaired ? 'font-medium text-emerald-400' : 'font-medium text-amber-400'}>
              {isPaired ? `${t.activity.connected} (${localAgentStatus.platform})` : t.activity.disconnected}
            </span>
          </div>

          {!isPaired ? (
            <div className="space-y-2 border-t border-[var(--novair-border-subtle)] pt-2">
              <div className="text-[11px] text-[var(--novair-text-secondary)] leading-relaxed">
                {t.activity.pairInstructions}
              </div>

              <input
                type="text"
                dir="ltr"
                value={agentUrlInput}
                onChange={(e) => setAgentUrlInput(e.target.value)}
                placeholder="http://127.0.0.1:47719"
                className="ltr-isolate w-full rounded-lg border border-[var(--novair-border)] bg-[var(--novair-bg)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--novair-text)]"
              />

              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  dir="ltr"
                  value={pairingCodeInput}
                  onChange={(e) => setPairingCodeInput(e.target.value)}
                  placeholder="NV-XXXX-XXXX"
                  className="ltr-isolate min-w-0 flex-1 rounded-lg border border-[var(--novair-border)] bg-[var(--novair-bg)] px-2.5 py-1.5 font-mono text-[11px] uppercase text-[var(--novair-text)]"
                />
                <button
                  type="button"
                  disabled={pairingBusy || !pairingCodeInput.trim()}
                  onClick={() => void handlePair()}
                  className="rounded-lg bg-[var(--novair-accent-strong)] px-3 py-1.5 text-[11px] font-semibold text-[var(--novair-accent-fg)] hover:opacity-90 disabled:opacity-50"
                >
                  {t.activity.pairBtn}
                </button>
              </div>

              {canStartLocally && (
                <button
                  type="button"
                  disabled={pairingBusy}
                  onClick={() => void handleLocalStart()}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--novair-border)] bg-[var(--novair-surface)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--novair-text)] hover:bg-[var(--novair-hover)] disabled:opacity-50"
                >
                  <Play className="h-3 w-3 text-[var(--novair-accent)]" />
                  <span>{t.activity.startAndPair}</span>
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3 border-t border-[var(--novair-border-subtle)] pt-2.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[var(--novair-text-muted)]">
                  {t.activity.host}{' '}
                  <span className="ltr-isolate font-mono" dir="ltr">
                    {localAgentStatus.hostname}
                  </span>
                </span>
                <div className="flex items-center gap-2">
                  {canStartLocally && (
                    <button
                      type="button"
                      onClick={() => void onControlLocalAgentProcess?.('stop')}
                      className="text-rose-400 hover:underline"
                    >
                      {t.activity.stopService}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onDisconnectLocalAgent}
                    className="text-[var(--novair-text-secondary)] hover:text-[var(--novair-text)]"
                  >
                    {t.activity.disconnect}
                  </button>
                </div>
              </div>

              {/* 5 Independent Permission Toggles */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-[var(--novair-text-muted)]">
                  {t.activity.agentPermissions}
                </div>
                {PERMISSION_KEYS.map((key) => {
                  const enabled = localAgentStatus.permissions[key];
                  const row = t.activity.permissions[key];
                  return (
                    <label
                      key={key}
                      className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-[var(--novair-border-subtle)] bg-[var(--novair-surface)] px-2.5 py-1.5"
                    >
                      <div className="min-w-0">
                        <div className="text-[11px] font-medium text-[var(--novair-text)]">{row.label}</div>
                        <div className="truncate text-[10px] text-[var(--novair-text-muted)]">{row.desc}</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={enabled}
                        onChange={(e) => void onToggleLocalPermission(key, e.target.checked)}
                        className="h-3.5 w-3.5 accent-[var(--novair-accent-strong)]"
                      />
                    </label>
                  );
                })}
              </div>

              {/* Permitted Workspaces */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-[var(--novair-text-muted)]">
                  {t.activity.permittedWorkspaces}
                </div>
                <div className="space-y-1">
                  {localAgentStatus.allowedDirectories.map((dir) => (
                    <div
                      key={dir}
                      className="flex items-center justify-between gap-1.5 rounded bg-[var(--novair-bg)] px-2 py-1 font-mono text-[10px] text-[var(--novair-text-secondary)]"
                      title={dir}
                    >
                      <span className="truncate ltr-isolate" dir="ltr">
                        {dir}
                      </span>
                      {onRemoveLocalWorkspace && localAgentStatus.allowedDirectories.length > 1 && (
                        <button
                          type="button"
                          title={t.activity.removeWorkspaceTitle}
                          onClick={() => void onRemoveLocalWorkspace(dir)}
                          className="shrink-0 text-[var(--novair-text-muted)] hover:text-rose-400"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    dir="ltr"
                    value={workspaceInput}
                    onChange={(e) => setWorkspaceInput(e.target.value)}
                    placeholder={t.activity.workspacePlaceholder}
                    className="ltr-isolate min-w-0 flex-1 rounded-lg border border-[var(--novair-border)] bg-[var(--novair-bg)] px-2 py-1 font-mono text-[10px] text-[var(--novair-text)]"
                  />
                  <button
                    type="button"
                    onClick={() => void handleAddWorkspace()}
                    title={t.activity.addWorkspaceTitle}
                    className="rounded-lg border border-[var(--novair-border)] bg-[var(--novair-surface)] p-1 text-[var(--novair-accent)] hover:bg-[var(--novair-hover)]"
                  >
                    <FolderPlus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {(agentErr || localAgentStatus.error) && (
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200">
              {agentErr || localAgentStatus.error}
            </div>
          )}
        </div>
      </section>

      {/* Running Local Processes */}
      {localAgentStatus.runningProcesses.length > 0 && (
        <section className="space-y-2">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--novair-text-muted)]">
            <Terminal className="h-3.5 w-3.5 text-[var(--novair-accent)]" />
            <span>{t.activity.localProcesses}</span>
          </div>
          <div className="space-y-1.5">
            {localAgentStatus.runningProcesses.slice(0, 8).map((proc) => {
              const showLogs = Boolean(expandedProcLogs[proc.processId]);
              const isRunning = proc.status === 'running';
              return (
                <div
                  key={proc.processId}
                  className="rounded-lg border border-[var(--novair-border)] bg-[var(--novair-elevated)] p-2.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-mono text-[11px] font-medium text-[var(--novair-text)] ltr-isolate" dir="ltr">
                      $ {proc.command} {proc.args.join(' ')}
                    </span>
                    {isRunning ? (
                      <button
                        type="button"
                        onClick={() => void onStopLocalProcess(proc.processId)}
                        className="inline-flex shrink-0 items-center gap-1 rounded border border-rose-500/30 bg-rose-500/10 px-1.5 py-0.5 text-[10px] font-medium text-rose-300 hover:bg-rose-500/20"
                      >
                        <Square className="h-2.5 w-2.5" />
                        <span>{t.common.stop}</span>
                      </button>
                    ) : (
                      <span className="shrink-0 font-mono text-[10px] text-[var(--novair-text-muted)] ltr-isolate" dir="ltr">
                        {proc.status} ({proc.exitCode ?? 0})
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between text-[10px] text-[var(--novair-text-muted)]">
                    <span className="truncate">{proc.reason}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedProcLogs((prev) => ({ ...prev, [proc.processId]: !prev[proc.processId] }))
                      }
                      className="shrink-0 text-[var(--novair-accent)] hover:underline"
                    >
                      {showLogs ? t.activity.hideLogs : t.activity.logs}
                    </button>
                  </div>

                  {showLogs && (
                    <pre
                      dir="ltr"
                      className="ltr-isolate max-h-36 overflow-auto rounded bg-[var(--novair-bg)] p-2 font-mono text-[10px] whitespace-pre-wrap break-words text-[var(--novair-text-secondary)]"
                    >
                      {proc.outputTail || t.activity.noOutputYet}
                    </pre>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Active Task Progress */}
      <section className="space-y-2">
        <div className="text-[11px] font-semibold text-[var(--novair-text-muted)]">{t.activity.currentTask}</div>

        {!currentTask ? (
          <div className="rounded-xl border border-[var(--novair-border-subtle)] bg-[var(--novair-bg)]/50 p-3 text-[var(--novair-text-muted)]">
            {agentMode ? t.activity.taskEmptyAgent : t.activity.taskEmptyStandard}
          </div>
        ) : (
          <div className="rounded-xl border border-[var(--novair-border)] bg-[var(--novair-elevated)] p-3 space-y-3">
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-[var(--novair-text)] line-clamp-2">{currentTask.objective}</span>
              </div>
              <div className="flex items-center gap-2 text-[11px] text-[var(--novair-text-muted)]">
                <span>
                  {t.activity.status}: {currentTask.status.replace('_', ' ')}
                </span>
                {activeToolName && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-[var(--novair-accent)]">
                      {formatTemplate(t.activity.runningTool, { tool: activeToolName })}
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="space-y-2 border-t border-[var(--novair-border-subtle)] pt-2.5">
              {currentTask.steps.map((step) => (
                <div key={step.id} className="flex items-start gap-2">
                  {step.status === 'completed' ? (
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  ) : step.status === 'running' ? (
                    <Loader2 className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin text-[var(--novair-accent)]" />
                  ) : step.status === 'awaiting_approval' ? (
                    <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                  ) : step.status === 'failed' ? (
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
                  ) : (
                    <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--novair-text-muted)]" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-[var(--novair-text)]">{step.title}</div>
                    {step.summary && (
                      <div className="mt-0.5 text-[11px] text-[var(--novair-text-muted)] break-words">
                        {step.summary}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Recent Tool Executions */}
      <section className="space-y-2">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--novair-text-muted)]">
          <Wrench className="h-3.5 w-3.5" />
          <span>{t.activity.recentActions}</span>
        </div>

        {recentExecutions.length === 0 ? (
          <div className="text-[var(--novair-text-muted)]">{t.activity.noToolsYet}</div>
        ) : (
          <div className="space-y-1.5">
            {recentExecutions.slice(0, 10).map((ex) => (
              <div
                key={ex.id}
                className="rounded-lg border border-[var(--novair-border-subtle)] bg-[var(--novair-elevated)] px-2.5 py-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-mono text-[11px] font-medium text-[var(--novair-text)] ltr-isolate" dir="ltr">
                    {ex.toolId}
                  </span>
                  <span className="tabular-nums text-[10px] text-[var(--novair-text-muted)] ltr-isolate" dir="ltr">
                    {ex.durationMs !== null ? `${ex.durationMs}ms` : ''}
                  </span>
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[var(--novair-text-secondary)]">
                  <span>{ex.approvalStatus.replace('_', ' ')}</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatRelativeTime(ex.executedAt, language)}</span>
                </div>
                {ex.errorMessage && <div className="mt-1 text-[11px] text-rose-400">{ex.errorMessage}</div>}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );

  if (embedded) {
    return <div className="flex h-full flex-col overflow-hidden">{body}</div>;
  }

  return (
    <>
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 z-30 bg-black/60 backdrop-blur-[1px] lg:hidden"
      />
      <aside className="fixed inset-y-0 end-0 z-40 flex h-full w-[328px] shrink-0 flex-col border-s border-[var(--novair-border)] bg-[var(--novair-surface)] shadow-2xl lg:static lg:shadow-none">
        <div className="flex items-center justify-between border-b border-[var(--novair-border-subtle)] px-4 py-3">
          <span className="font-display text-xs font-semibold text-[var(--novair-text)]">{t.activity.title}</span>
          <button
            type="button"
            onClick={onClose}
            title={t.activity.closeTitle}
            className="rounded-lg p-1 text-[var(--novair-text-secondary)] hover:bg-[var(--novair-hover)] hover:text-[var(--novair-text)]"
          >
            <PanelRightClose className="h-4 w-4 rtl:rotate-180" />
          </button>
        </div>
        {body}
      </aside>
    </>
  );
}
