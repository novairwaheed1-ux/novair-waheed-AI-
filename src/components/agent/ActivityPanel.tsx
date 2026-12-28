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
} from 'lucide-react';
import { useState } from 'react';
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
  onStopLocalProcess: (processId: string) => Promise<void>;
  onControlLocalAgentProcess?: (action: 'start' | 'stop') => Promise<string | null>;
}

const PERMISSION_ROWS: Array<{ key: AgentPermissionKey; label: string; desc: string }> = [
  { key: 'readOnly', label: 'Read-Only Access', desc: 'List files, read code, inspect logs & apps' },
  { key: 'fileEditing', label: 'File Editing', desc: 'Create folders/files & edit with backups' },
  { key: 'terminalExecution', label: 'Terminal Execution', desc: 'Run allowlisted CLI commands & dev servers' },
  { key: 'browserControl', label: 'Browser Control', desc: 'Playwright URL open, inspect, click & fill' },
  { key: 'applicationControl', label: 'macOS Apps', desc: 'Open VS Code, Terminal, Safari, Finder' },
];

export function ActivityPanel({
  open,
  onClose,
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
  onStopLocalProcess,
  onControlLocalAgentProcess,
}: ActivityPanelProps) {
  const [agentUrlInput, setAgentUrlInput] = useState(localAgentStatus.url || 'http://127.0.0.1:47719');
  const [pairingCodeInput, setPairingCodeInput] = useState('');
  const [workspaceInput, setWorkspaceInput] = useState('');
  const [pairingBusy, setPairingBusy] = useState(false);
  const [agentErr, setAgentErr] = useState<string | null>(null);
  const [expandedProcLogs, setExpandedProcLogs] = useState<Record<string, boolean>>({});

  if (!open) return null;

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

  return (
    <>
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 z-30 bg-black/60 backdrop-blur-[1px] lg:hidden"
      />
      <aside className="fixed inset-y-0 right-0 z-40 flex h-full w-[328px] shrink-0 flex-col border-l border-[var(--novair-border)] bg-[var(--novair-surface)] shadow-2xl lg:static lg:shadow-none">
        <div className="flex items-center justify-between border-b border-[var(--novair-border-subtle)] px-4 py-3">
          <span className="font-display text-xs font-semibold text-[var(--novair-text)]">Activity &amp; Agent</span>
          <button
            type="button"
            onClick={onClose}
            title="Close activity panel"
            className="rounded-lg p-1 text-[var(--novair-text-secondary)] hover:bg-[var(--novair-hover)] hover:text-[var(--novair-text)]"
          >
            <PanelRightClose className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-4 text-xs">
          {/* Model & Runtime State */}
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--novair-text-muted)]">
                <Cpu className="h-3.5 w-3.5" />
                <span>Model Runtime</span>
              </div>
              {onRetryConnection && (
                <button
                  type="button"
                  onClick={onRetryConnection}
                  disabled={isRetryingOllama}
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-[var(--novair-accent)] hover:bg-[var(--novair-hover)] disabled:opacity-50"
                >
                  <RefreshCw className={`h-3 w-3 ${isRetryingOllama ? 'animate-spin' : ''}`} />
                  <span>Retry</span>
                </button>
              )}
            </div>

            <div className="rounded-xl border border-[var(--novair-border)] bg-[var(--novair-elevated)] p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--novair-text-secondary)]">Environment</span>
                <span className="font-mono text-[11px] text-[var(--novair-text)]">
                  {ollamaStatus?.environment === 'cloud_preview'
                    ? 'Cloud Preview'
                    : ollamaStatus?.environment === 'tauri_desktop'
                      ? 'Tauri Desktop'
                      : 'Local Dev'}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--novair-text-secondary)]">Ollama</span>
                <span
                  className={
                    ollamaStatus?.connected
                      ? 'font-medium text-emerald-400'
                      : isPreview
                        ? 'font-medium text-[var(--novair-text-secondary)]'
                        : 'font-medium text-amber-400'
                  }
                >
                  {ollamaStatus?.connected ? 'Connected' : isPreview ? 'Unavailable in preview' : 'Disconnected'}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--novair-text-secondary)]">Active Model</span>
                <span className="truncate font-mono text-[var(--novair-text)]">
                  {activeModel || ollamaStatus?.runningModels[0]?.name || 'Standby'}
                </span>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-[var(--novair-text-secondary)]">Agent Mode</span>
                <span className="text-[var(--novair-text)]">{agentMode ? 'Enabled' : 'Standard Chat'}</span>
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
                <span>NOVAIR Local Agent</span>
              </div>
              <button
                type="button"
                onClick={() => void onRefreshLocalAgent()}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-[var(--novair-accent)] hover:bg-[var(--novair-hover)]"
              >
                <RefreshCw className="h-3 w-3" />
                <span>Check</span>
              </button>
            </div>

            <div className="rounded-xl border border-[var(--novair-border)] bg-[var(--novair-elevated)] p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--novair-text-secondary)]">Status</span>
                <span className={isPaired ? 'font-medium text-emerald-400' : 'font-medium text-amber-400'}>
                  {isPaired ? `Connected (${localAgentStatus.platform})` : 'Disconnected'}
                </span>
              </div>

              {!isPaired ? (
                <div className="space-y-2 border-t border-[var(--novair-border-subtle)] pt-2">
                  <div className="text-[11px] text-[var(--novair-text-secondary)] leading-relaxed">
                    Run <code className="font-mono text-[var(--novair-text)]">npm run agent:start</code> on your Mac and enter the pairing code shown in Terminal.
                  </div>

                  <input
                    type="text"
                    value={agentUrlInput}
                    onChange={(e) => setAgentUrlInput(e.target.value)}
                    placeholder="http://127.0.0.1:47719"
                    className="w-full rounded-lg border border-[var(--novair-border)] bg-[var(--novair-bg)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--novair-text)]"
                  />

                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={pairingCodeInput}
                      onChange={(e) => setPairingCodeInput(e.target.value)}
                      placeholder="NV-XXXX-XXXX"
                      className="min-w-0 flex-1 rounded-lg border border-[var(--novair-border)] bg-[var(--novair-bg)] px-2.5 py-1.5 font-mono text-[11px] uppercase text-[var(--novair-text)]"
                    />
                    <button
                      type="button"
                      disabled={pairingBusy || !pairingCodeInput.trim()}
                      onClick={() => void handlePair()}
                      className="rounded-lg bg-[var(--novair-accent-strong)] px-3 py-1.5 text-[11px] font-semibold text-[var(--novair-accent-fg)] hover:opacity-90 disabled:opacity-50"
                    >
                      Pair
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
                      <span>Start &amp; Pair Local Agent</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-3 border-t border-[var(--novair-border-subtle)] pt-2.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[var(--novair-text-muted)]">Host: {localAgentStatus.hostname}</span>
                    <div className="flex items-center gap-2">
                      {canStartLocally && (
                        <button
                          type="button"
                          onClick={() => void onControlLocalAgentProcess?.('stop')}
                          className="text-rose-400 hover:underline"
                        >
                          Stop Service
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={onDisconnectLocalAgent}
                        className="text-[var(--novair-text-secondary)] hover:text-[var(--novair-text)]"
                      >
                        Disconnect
                      </button>
                    </div>
                  </div>

                  {/* 5 Independent Permission Toggles */}
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-[var(--novair-text-muted)]">Agent Permissions</div>
                    {PERMISSION_ROWS.map((row) => {
                      const enabled = localAgentStatus.permissions[row.key];
                      return (
                        <label
                          key={row.key}
                          className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-[var(--novair-border-subtle)] bg-[var(--novair-surface)] px-2.5 py-1.5"
                        >
                          <div className="min-w-0">
                            <div className="text-[11px] font-medium text-[var(--novair-text)]">{row.label}</div>
                            <div className="truncate text-[10px] text-[var(--novair-text-muted)]">{row.desc}</div>
                          </div>
                          <input
                            type="checkbox"
                            checked={enabled}
                            onChange={(e) => void onToggleLocalPermission(row.key, e.target.checked)}
                            className="h-3.5 w-3.5 accent-[var(--novair-accent-strong)]"
                          />
                        </label>
                      );
                    })}
                  </div>

                  {/* Permitted Workspaces */}
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-[var(--novair-text-muted)]">Permitted Workspaces</div>
                    <div className="space-y-1">
                      {localAgentStatus.allowedDirectories.map((dir) => (
                        <div
                          key={dir}
                          className="truncate rounded bg-[var(--novair-bg)] px-2 py-1 font-mono text-[10px] text-[var(--novair-text-secondary)]"
                          title={dir}
                        >
                          {dir}
                        </div>
                      ))}
                    </div>
                    <div className="flex items-center gap-1">
                      <input
                        type="text"
                        value={workspaceInput}
                        onChange={(e) => setWorkspaceInput(e.target.value)}
                        placeholder="/Users/you/Projects/app"
                        className="min-w-0 flex-1 rounded-lg border border-[var(--novair-border)] bg-[var(--novair-bg)] px-2 py-1 font-mono text-[10px] text-[var(--novair-text)]"
                      />
                      <button
                        type="button"
                        onClick={() => void handleAddWorkspace()}
                        title="Add workspace directory"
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
                <span>Local Processes</span>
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
                        <span className="truncate font-mono text-[11px] font-medium text-[var(--novair-text)]">
                          $ {proc.command} {proc.args.join(' ')}
                        </span>
                        {isRunning ? (
                          <button
                            type="button"
                            onClick={() => void onStopLocalProcess(proc.processId)}
                            className="inline-flex shrink-0 items-center gap-1 rounded border border-rose-500/30 bg-rose-500/10 px-1.5 py-0.5 text-[10px] font-medium text-rose-300 hover:bg-rose-500/20"
                          >
                            <Square className="h-2.5 w-2.5" />
                            <span>Stop</span>
                          </button>
                        ) : (
                          <span className="shrink-0 font-mono text-[10px] text-[var(--novair-text-muted)]">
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
                          {showLogs ? 'Hide logs' : 'Logs'}
                        </button>
                      </div>

                      {showLogs && (
                        <pre className="max-h-36 overflow-auto rounded bg-[var(--novair-bg)] p-2 font-mono text-[10px] whitespace-pre-wrap break-words text-[var(--novair-text-secondary)]">
                          {proc.outputTail || 'No output captured yet.'}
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
            <div className="text-[11px] font-semibold text-[var(--novair-text-muted)]">Current Task</div>

            {!currentTask ? (
              <div className="rounded-xl border border-[var(--novair-border-subtle)] bg-[var(--novair-bg)]/50 p-3 text-[var(--novair-text-muted)]">
                {agentMode
                  ? 'Send a request with Agent Mode enabled to inspect execution steps and tool results here.'
                  : 'Enable Agent Mode in the composer to run multi-step workspace tools.'}
              </div>
            ) : (
              <div className="rounded-xl border border-[var(--novair-border)] bg-[var(--novair-elevated)] p-3 space-y-3">
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-[var(--novair-text)] line-clamp-2">{currentTask.objective}</span>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-[var(--novair-text-muted)]">
                    <span>Status: {currentTask.status.replace('_', ' ')}</span>
                    {activeToolName && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-[var(--novair-accent)]">Running {activeToolName}</span>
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
              <span>Recent Actions</span>
            </div>

            {recentExecutions.length === 0 ? (
              <div className="text-[var(--novair-text-muted)]">No tools executed yet.</div>
            ) : (
              <div className="space-y-1.5">
                {recentExecutions.slice(0, 10).map((ex) => (
                  <div
                    key={ex.id}
                    className="rounded-lg border border-[var(--novair-border-subtle)] bg-[var(--novair-elevated)] px-2.5 py-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-mono text-[11px] font-medium text-[var(--novair-text)]">
                        {ex.toolId}
                      </span>
                      <span className="tabular-nums text-[10px] text-[var(--novair-text-muted)]">
                        {ex.durationMs !== null ? `${ex.durationMs}ms` : ''}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[var(--novair-text-secondary)]">
                      <span>{ex.approvalStatus.replace('_', ' ')}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatRelativeTime(ex.executedAt)}</span>
                    </div>
                    {ex.errorMessage && <div className="mt-1 text-[11px] text-rose-400">{ex.errorMessage}</div>}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </aside>
    </>
  );
}
