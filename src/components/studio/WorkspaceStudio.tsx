import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  Code2,
  Eye,
  FileCode2,
  FilePlus,
  Folder,
  FolderPlus,
  Globe,
  History,
  Laptop,
  Monitor,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Smartphone,
  Sparkles,
  Square,
  Tablet,
  Terminal as TerminalIcon,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../../i18n/I18nContext';
import { novairApi } from '../../services/api';
import { localAgentClient } from '../../services/localAgentClient';
import type {
  AgentPermissionKey,
  AgentTask,
  BrowserConsoleError,
  BrowserDomInspection,
  BrowserTabInfo,
  FileBackupEntry,
  LocalAgentStatus,
  OllamaStatus,
  PreviewProjectInfo,
  PreviewRuntimeError,
  TerminalSessionInfo,
  ToolExecutionRecord,
  WorkspaceFileEntry,
  WorkspaceStudioTab,
} from '../../types/novair';
import { formatRelativeTime } from '../../utils/dateGroups';
import { ActivityPanel } from '../agent/ActivityPanel';

interface WorkspaceStudioProps {
  open: boolean;
  onClose: () => void;
  activeTab: WorkspaceStudioTab;
  onTabChange: (tab: WorkspaceStudioTab) => void;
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
  activeProjectWorkspacePath?: string | null;
  onPairLocalAgent: (pairingCode: string, agentUrl: string) => Promise<void>;
  onDisconnectLocalAgent: () => void;
  onRefreshLocalAgent: () => Promise<void>;
  onToggleLocalPermission: (key: AgentPermissionKey, value: boolean) => Promise<void>;
  onAddLocalWorkspace: (dirPath: string) => Promise<void>;
  onRemoveLocalWorkspace?: (dirPath: string) => Promise<void>;
  onStopLocalProcess: (processId: string) => Promise<void>;
  onControlLocalAgentProcess?: (action: 'start' | 'stop') => Promise<string | null>;
  onAnalyzeErrorInChat?: (errorText: string) => void;
  onToast?: (message: string, tone?: 'lime' | 'pink' | 'neutral') => void;
}

const DEPTH_PADDING_CLASSES = ['ps-2', 'ps-5', 'ps-8', 'ps-11', 'ps-14'];

function depthPaddingClass(depth: number): string {
  const idx = Math.max(0, Math.min(depth, DEPTH_PADDING_CLASSES.length - 1));
  return DEPTH_PADDING_CLASSES[idx];
}

export function WorkspaceStudio({
  open,
  onClose,
  activeTab,
  onTabChange,
  ollamaStatus,
  isRetryingOllama,
  onRetryConnection,
  activeModel,
  switchingNotice,
  agentMode,
  currentTask,
  activeToolName,
  recentExecutions,
  localAgentStatus,
  activeProjectWorkspacePath,
  onPairLocalAgent,
  onDisconnectLocalAgent,
  onRefreshLocalAgent,
  onToggleLocalPermission,
  onAddLocalWorkspace,
  onRemoveLocalWorkspace,
  onStopLocalProcess,
  onControlLocalAgentProcess,
  onAnalyzeErrorInChat,
  onToast,
}: WorkspaceStudioProps) {
  const { language, t } = useI18n();
  const isLocalAgentReady = localAgentStatus.connected && localAgentStatus.authenticated;
  const isCloudPreview = ollamaStatus?.environment === 'cloud_preview';
  const baseDir =
    activeProjectWorkspacePath && activeProjectWorkspacePath !== '.' ? activeProjectWorkspacePath : undefined;

  // --- Files & Editor State ---
  const [treeEntries, setTreeEntries] = useState<Array<WorkspaceFileEntry & { depth: number }>>([]);
  const [treeRoot, setTreeRoot] = useState('.');
  const [treeLoading, setTreeLoading] = useState(false);
  const [fileSearch, setFileSearch] = useState('');
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [originalContent, setOriginalContent] = useState('');
  const [editorContent, setEditorContent] = useState('');
  const [fileLoading, setFileLoading] = useState(false);
  const [fileSaving, setFileSaving] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [diffText, setDiffText] = useState<string | null>(null);
  const [showBackups, setShowBackups] = useState(false);
  const [backups, setBackups] = useState<FileBackupEntry[]>([]);
  const [transactions, setTransactions] = useState<
    Array<{ transactionId: string; createdAt: string; reason?: string; files: string[] }>
  >([]);
  const [inlinePromptMode, setInlinePromptMode] = useState<'newFile' | 'newFolder' | 'rename' | 'confirmDelete' | null>(
    null,
  );
  const [inlineInputValue, setInlineInputValue] = useState('');

  // --- Preview State ---
  const [previewsRunning, setPreviewsRunning] = useState<PreviewProjectInfo[]>([]);
  const [previewFolders, setPreviewFolders] = useState<
    Array<{ name: string; relativePath: string; template: 'html' | 'react-vite' }>
  >([]);
  const [selectedPreviewUrl, setSelectedPreviewUrl] = useState<string | null>(null);
  const [activePreviewId, setActivePreviewId] = useState<string | null>(null);
  const [scaffoldName, setScaffoldName] = useState('my-novair-app');
  const [previewBusy, setPreviewBusy] = useState(false);
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [previewReloadKey, setPreviewReloadKey] = useState(0);
  const [previewErrors, setPreviewErrors] = useState<PreviewRuntimeError[]>([]);
  const [previewErrorMsg, setPreviewErrorMsg] = useState<string | null>(null);

  // --- Terminal State ---
  const [terminalSessions, setTerminalSessions] = useState<Array<TerminalSessionInfo & { history?: string[] }>>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [terminalOutputMap, setTerminalOutputMap] = useState<Record<string, string>>({});
  const [terminalCommand, setTerminalCommand] = useState('');
  const [terminalRunning, setTerminalRunning] = useState(false);
  const [terminalError, setTerminalError] = useState<string | null>(null);
  const terminalOutputRef = useRef<HTMLPreElement>(null);

  // --- Browser Agent State ---
  const [browserUrl, setBrowserUrl] = useState('https://example.com');
  const [browserTabs, setBrowserTabs] = useState<BrowserTabInfo[]>([]);
  const [browserScreenshot, setBrowserScreenshot] = useState<{ base64: string; url: string; title: string } | null>(null);
  const [browserDom, setBrowserDom] = useState<BrowserDomInspection | null>(null);
  const [browserErrors, setBrowserErrors] = useState<BrowserConsoleError[]>([]);
  const [browserSubTab, setBrowserSubTab] = useState<'dom' | 'errors'>('dom');
  const [browserBusy, setBrowserBusy] = useState(false);
  const [browserErrorMsg, setBrowserErrorMsg] = useState<string | null>(null);

  const hasUnsavedChanges = selectedPath !== null && editorContent !== originalContent;

  // --- File Tree & Backups Loaders ---
  const loadTree = useCallback(async () => {
    setTreeLoading(true);
    setFileError(null);
    try {
      const res = isLocalAgentReady
        ? await localAgentClient.getFileTree('.', 4, baseDir)
        : await novairApi.getWorkspaceTree('.', 4);
      setTreeRoot(res.root);
      setTreeEntries(res.entries);
    } catch (err) {
      setFileError(err instanceof Error ? err.message : 'Unable to load workspace tree');
    } finally {
      setTreeLoading(false);
    }
  }, [baseDir, isLocalAgentReady]);

  const loadBackups = useCallback(async () => {
    try {
      const res = isLocalAgentReady
        ? await localAgentClient.listBackups(baseDir)
        : await novairApi.listWorkspaceBackups();
      setBackups(res.backups);
      setTransactions(res.transactions);
    } catch {
      // Non-fatal
    }
  }, [baseDir, isLocalAgentReady]);

  const openFile = useCallback(
    async (relPath: string) => {
      setFileLoading(true);
      setFileError(null);
      setDiffText(null);
      setInlinePromptMode(null);
      try {
        const res = isLocalAgentReady
          ? await localAgentClient.readFile(relPath, baseDir)
          : await novairApi.readWorkspaceFile(relPath);
        setSelectedPath(res.relativePath);
        setOriginalContent(res.content);
        setEditorContent(res.content);
      } catch (err) {
        setFileError(err instanceof Error ? err.message : 'Unable to read file');
      } finally {
        setFileLoading(false);
      }
    },
    [baseDir, isLocalAgentReady],
  );

  const handleSaveFile = useCallback(async () => {
    if (!selectedPath) return;
    setFileSaving(true);
    setFileError(null);
    try {
      if (isLocalAgentReady) {
        await localAgentClient.editFile(selectedPath, editorContent, undefined, false, baseDir);
      } else {
        await novairApi.editWorkspaceFile(selectedPath, editorContent, undefined, false);
      }
      setOriginalContent(editorContent);
      setDiffText(null);
      onToast?.(t.studio.files.savedSuccess, 'lime');
      await loadBackups();
    } catch (err) {
      setFileError(err instanceof Error ? err.message : 'Failed to save file');
    } finally {
      setFileSaving(false);
    }
  }, [baseDir, editorContent, isLocalAgentReady, loadBackups, onToast, selectedPath, t.studio.files.savedSuccess]);

  const handlePreviewDiff = useCallback(async () => {
    if (!selectedPath) return;
    if (diffText !== null) {
      setDiffText(null);
      return;
    }
    try {
      const res = isLocalAgentReady
        ? await localAgentClient.editFile(selectedPath, editorContent, undefined, true, baseDir)
        : await novairApi.editWorkspaceFile(selectedPath, editorContent, undefined, true);
      setDiffText(res.diffPreview || '');
    } catch (err) {
      setFileError(err instanceof Error ? err.message : 'Failed to generate diff');
    }
  }, [baseDir, diffText, editorContent, isLocalAgentReady, selectedPath]);

  const handleConfirmInlineAction = async () => {
    const val = inlineInputValue.trim();
    if (!inlinePromptMode) return;
    setFileError(null);
    try {
      if (inlinePromptMode === 'newFile' && val) {
        if (isLocalAgentReady) {
          await localAgentClient.createFile(val, '', baseDir);
        } else {
          await novairApi.createWorkspaceFile(val, '');
        }
        await loadTree();
        await openFile(val);
      } else if (inlinePromptMode === 'newFolder' && val) {
        if (isLocalAgentReady) {
          await localAgentClient.createFolder(val, baseDir);
        } else {
          await novairApi.createWorkspaceFolder(val);
        }
        await loadTree();
      } else if (inlinePromptMode === 'rename' && selectedPath && val && val !== selectedPath) {
        if (isLocalAgentReady) {
          await localAgentClient.renamePath(selectedPath, val, baseDir);
        } else {
          await novairApi.renameWorkspacePath(selectedPath, val);
        }
        await loadTree();
        await openFile(val);
      } else if (inlinePromptMode === 'confirmDelete' && selectedPath) {
        if (isLocalAgentReady) {
          await localAgentClient.deletePath(selectedPath, baseDir);
        } else {
          await novairApi.deleteWorkspacePath(selectedPath);
        }
        setSelectedPath(null);
        setEditorContent('');
        setOriginalContent('');
        await loadTree();
        await loadBackups();
      }
      setInlinePromptMode(null);
      setInlineInputValue('');
    } catch (err) {
      setFileError(err instanceof Error ? err.message : 'Workspace operation failed');
    }
  };

  // --- Preview Loaders & Listeners ---
  const loadPreviews = useCallback(async () => {
    setPreviewErrorMsg(null);
    try {
      const res = isLocalAgentReady ? await localAgentClient.listPreviews() : await novairApi.listPreviews();
      setPreviewsRunning(res.running);
      setPreviewFolders(res.folders);
      const firstRunning = res.running.find((p) => p.status === 'running' && p.url);
      if (firstRunning && !selectedPreviewUrl) {
        setActivePreviewId(firstRunning.id);
        setSelectedPreviewUrl(firstRunning.url);
      }
    } catch (err) {
      setPreviewErrorMsg(err instanceof Error ? err.message : 'Failed to load previews');
    }
  }, [isLocalAgentReady, selectedPreviewUrl]);

  const handleScaffoldAndStart = async (template: 'html' | 'react-vite') => {
    const cleanName = scaffoldName.trim() || 'novair-app';
    setPreviewBusy(true);
    setPreviewErrorMsg(null);
    try {
      const scaffold = isLocalAgentReady
        ? await localAgentClient.scaffoldPreview({ name: cleanName, template, title: cleanName })
        : await novairApi.scaffoldPreviewProject({ name: cleanName, template, title: cleanName });

      const started = isLocalAgentReady
        ? await localAgentClient.startPreview({ projectPath: scaffold.relativePath, name: cleanName })
        : await novairApi.startPreview({ projectPath: scaffold.relativePath, name: cleanName });

      const sameOrigin =
        'sameOriginUrl' in started && typeof started.sameOriginUrl === 'string' ? started.sameOriginUrl : null;
      const nextUrl = sameOrigin && isCloudPreview ? sameOrigin : started.preview.url;
      setActivePreviewId(started.preview.id);
      setSelectedPreviewUrl(nextUrl);
      setPreviewReloadKey((k) => k + 1);
      await loadPreviews();
      await loadTree();
    } catch (err) {
      setPreviewErrorMsg(err instanceof Error ? err.message : 'Failed to scaffold or start preview');
    } finally {
      setPreviewBusy(false);
    }
  };

  const handleStartFolderPreview = async (relativePath: string, name: string) => {
    setPreviewBusy(true);
    setPreviewErrorMsg(null);
    try {
      const started = isLocalAgentReady
        ? await localAgentClient.startPreview({ projectPath: relativePath, name })
        : await novairApi.startPreview({ projectPath: relativePath, name });
      const sameOrigin =
        'sameOriginUrl' in started && typeof started.sameOriginUrl === 'string' ? started.sameOriginUrl : null;
      const nextUrl = sameOrigin && isCloudPreview ? sameOrigin : started.preview.url;
      setActivePreviewId(started.preview.id);
      setSelectedPreviewUrl(nextUrl);
      setPreviewReloadKey((k) => k + 1);
      await loadPreviews();
    } catch (err) {
      setPreviewErrorMsg(err instanceof Error ? err.message : 'Failed to start preview server');
    } finally {
      setPreviewBusy(false);
    }
  };

  // --- Terminal Loaders & Listeners ---
  const loadTerminalSessions = useCallback(async () => {
    setTerminalError(null);
    try {
      if (isLocalAgentReady) {
        const res = await localAgentClient.listTerminalSessions();
        setTerminalSessions(res.sessions);
        if (!activeSessionId && res.sessions[0]) {
          setActiveSessionId(res.sessions[0].sessionId);
        }
        setTerminalOutputMap((prev) => {
          const next = { ...prev };
          for (const s of res.sessions) {
            if (!next[s.sessionId] && s.outputTail) {
              next[s.sessionId] = s.outputTail;
            }
          }
          return next;
        });
      } else {
        const res = await novairApi.listServerTerminalSessions();
        setTerminalSessions(res.sessions);
        if (!activeSessionId && res.sessions[0]) {
          setActiveSessionId(res.sessions[0].sessionId);
        }
        setTerminalOutputMap((prev) => {
          const next = { ...prev };
          for (const s of res.sessions) {
            if (!next[s.sessionId] && s.outputTail) {
              next[s.sessionId] = s.outputTail;
            }
          }
          return next;
        });
      }
    } catch (err) {
      setTerminalError(err instanceof Error ? err.message : 'Failed to load terminal sessions');
    }
  }, [activeSessionId, isLocalAgentReady]);

  const handleCreateTerminalSession = async (): Promise<string | null> => {
    setTerminalError(null);
    try {
      const res = isLocalAgentReady
        ? await localAgentClient.createTerminalSession()
        : await novairApi.createServerTerminalSession();
      setTerminalSessions((prev) => [res.session, ...prev]);
      setActiveSessionId(res.session.sessionId);
      return res.session.sessionId;
    } catch (err) {
      setTerminalError(err instanceof Error ? err.message : 'Unable to create terminal session');
      return null;
    }
  };

  const handleRunTerminalCommand = async () => {
    const cmd = terminalCommand.trim();
    if (!cmd) return;
    setTerminalRunning(true);
    setTerminalError(null);
    try {
      let sid = activeSessionId;
      if (!sid) {
        sid = await handleCreateTerminalSession();
      }
      if (!sid) return;

      setTerminalOutputMap((prev) => ({
        ...prev,
        [sid!]: `${prev[sid!] || ''}\n$ ${cmd}\n`,
      }));
      setTerminalCommand('');

      const res = isLocalAgentReady
        ? await localAgentClient.execInTerminalSession(sid, cmd, false)
        : await novairApi.execInServerTerminalSession(sid, cmd, false);

      const combined = [res.stdout, res.stderr].filter(Boolean).join('');
      setTerminalSessions((prev) => prev.map((s) => (s.sessionId === sid ? res.session : s)));
      if (combined) {
        setTerminalOutputMap((prev) => ({
          ...prev,
          [sid!]: `${prev[sid!] || ''}${combined.endsWith('\n') ? combined : `${combined}\n`}`,
        }));
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Terminal execution failed';
      setTerminalError(msg);
      if (activeSessionId) {
        setTerminalOutputMap((prev) => ({
          ...prev,
          [activeSessionId]: `${prev[activeSessionId] || ''}[error] ${msg}\n`,
        }));
      }
    } finally {
      setTerminalRunning(false);
    }
  };

  // --- Initial & Tab-Triggered Effects ---
  useEffect(() => {
    if (!open) return;
    if (activeTab === 'files') {
      void loadTree();
      void loadBackups();
    } else if (activeTab === 'preview') {
      void loadPreviews();
    } else if (activeTab === 'terminal') {
      void loadTerminalSessions();
    } else if (activeTab === 'browser' && isLocalAgentReady && localAgentStatus.permissions.browserControl) {
      void localAgentClient
        .browserTabs()
        .then((res) => setBrowserTabs(res.tabs))
        .catch(() => {});
    }
  }, [
    open,
    activeTab,
    isLocalAgentReady,
    localAgentStatus.permissions.browserControl,
    loadTree,
    loadBackups,
    loadPreviews,
    loadTerminalSessions,
  ]);

  // Listen to preview iframe runtime errors + Local Agent preview auto-reload
  useEffect(() => {
    if (!open) return;
    const onMessage = (event: MessageEvent) => {
      const data = event.data as {
        type?: string;
        kind?: PreviewRuntimeError['kind'];
        message?: string;
        source?: string;
        line?: number;
      };
      if (data && data.type === 'novair-preview-error' && data.message) {
        setPreviewErrors((prev) => [
          {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            kind: data.kind || 'console_error',
            message: String(data.message),
            source: data.source,
            line: data.line,
            timestamp: new Date().toISOString(),
          },
          ...prev.slice(0, 49),
        ]);
      }
    };
    window.addEventListener('message', onMessage);
    const unsubReload = localAgentClient.subscribePreviewReload(() => {
      setPreviewReloadKey((k) => k + 1);
    });
    return () => {
      window.removeEventListener('message', onMessage);
      unsubReload();
    };
  }, [open]);

  // Subscribe to Local Agent live terminal WS output
  useEffect(() => {
    if (!open) return;
    const unsub = localAgentClient.subscribeProcessEvents((evt) => {
      if (evt.type === 'terminal_session_event' && evt.session) {
        setTerminalSessions((prev) => {
          const exists = prev.some((s) => s.sessionId === evt.session!.sessionId);
          return exists
            ? prev.map((s) => (s.sessionId === evt.session!.sessionId ? evt.session! : s))
            : [evt.session!, ...prev];
        });
        if (evt.chunk) {
          setTerminalOutputMap((prev) => ({
            ...prev,
            [evt.session!.sessionId]: `${prev[evt.session!.sessionId] || ''}${evt.chunk}`,
          }));
        }
      }
    });
    return () => unsub();
  }, [open]);

  useEffect(() => {
    if (terminalOutputRef.current) {
      terminalOutputRef.current.scrollTop = terminalOutputRef.current.scrollHeight;
    }
  }, [terminalOutputMap, activeSessionId]);

  const filteredTree = useMemo(() => {
    const q = fileSearch.trim().toLowerCase();
    if (!q) return treeEntries;
    return treeEntries.filter((e) => e.relativePath.toLowerCase().includes(q) || e.name.toLowerCase().includes(q));
  }, [fileSearch, treeEntries]);

  if (!open) return null;

  const activeTerminalOutput = activeSessionId ? terminalOutputMap[activeSessionId] || '' : '';
  const activePreview = previewsRunning.find((p) => p.id === activePreviewId) ?? previewsRunning[0] ?? null;
  const terminalBlockedInCloud = isCloudPreview && !isLocalAgentReady;

  const tabs: Array<{ id: WorkspaceStudioTab; label: string; icon: typeof Code2 }> = [
    { id: 'files', label: t.studio.tabs.files, icon: Code2 },
    { id: 'preview', label: t.studio.tabs.preview, icon: Eye },
    { id: 'terminal', label: t.studio.tabs.terminal, icon: TerminalIcon },
    { id: 'browser', label: t.studio.tabs.browser, icon: Globe },
    { id: 'activity', label: t.studio.tabs.activity, icon: Activity },
  ];

  return (
    <aside className="fixed inset-y-0 end-0 z-40 flex w-full flex-col border-s border-[var(--novair-border)] bg-[var(--novair-surface)] shadow-2xl md:w-[58vw] lg:w-[54vw] xl:w-[50vw]">
      {/* Studio Header + Tab Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--novair-border-subtle)] px-3 py-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <Code2 className="h-4 w-4 shrink-0 text-[var(--novair-accent)]" />
          <span className="font-display text-sm font-semibold text-[var(--novair-text)] truncate">
            {t.studio.title}
          </span>
          <span className="inline-flex items-center gap-1 rounded-md border border-[var(--novair-border)] bg-[var(--novair-bg)] px-2 py-0.5 text-[10px] text-[var(--novair-text-secondary)]">
            <Laptop className={`h-3 w-3 ${isLocalAgentReady ? 'text-emerald-400' : 'text-[var(--novair-text-muted)]'}`} />
            <span>{isLocalAgentReady ? t.studio.files.sourceLocalAgent : t.studio.files.sourceWorkspaceSandbox}</span>
          </span>
        </div>

        <button
          type="button"
          onClick={onClose}
          title={t.studio.collapse}
          className="rounded-lg p-1.5 text-[var(--novair-text-muted)] hover:bg-[var(--novair-hover)] hover:text-[var(--novair-text)]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-[var(--novair-border-subtle)] bg-[var(--novair-bg)]/50 px-3 py-1.5">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? 'bg-[var(--novair-elevated)] text-[var(--novair-accent)] border border-[var(--novair-border)]'
                  : 'text-[var(--novair-text-secondary)] hover:bg-[var(--novair-hover)] hover:text-[var(--novair-text)]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: FILES & EDITOR */}
      {activeTab === 'files' && (
        <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
          {/* File Explorer Column */}
          <div className="flex h-52 shrink-0 flex-col border-b border-[var(--novair-border-subtle)] bg-[var(--novair-bg)]/40 sm:h-auto sm:w-64 sm:border-b-0 sm:border-e">
            <div className="flex items-center justify-between gap-1 border-b border-[var(--novair-border-subtle)] px-2.5 py-2">
              <span className="text-[11px] font-semibold text-[var(--novair-text-secondary)]">
                {t.studio.files.explorer}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  title={t.studio.files.newFile}
                  onClick={() => {
                    setInlinePromptMode('newFile');
                    setInlineInputValue('');
                  }}
                  className="rounded p-1 text-[var(--novair-text-muted)] hover:bg-[var(--novair-hover)] hover:text-[var(--novair-accent)]"
                >
                  <FilePlus className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  title={t.studio.files.newFolder}
                  onClick={() => {
                    setInlinePromptMode('newFolder');
                    setInlineInputValue('');
                  }}
                  className="rounded p-1 text-[var(--novair-text-muted)] hover:bg-[var(--novair-hover)] hover:text-[var(--novair-accent)]"
                >
                  <FolderPlus className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  title={t.studio.files.refresh}
                  onClick={() => void loadTree()}
                  className="rounded p-1 text-[var(--novair-text-muted)] hover:bg-[var(--novair-hover)] hover:text-[var(--novair-text)]"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${treeLoading ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            <div className="p-2">
              <div className="relative">
                <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-[var(--novair-text-muted)]" />
                <input
                  type="text"
                  value={fileSearch}
                  onChange={(e) => setFileSearch(e.target.value)}
                  placeholder={t.studio.files.searchFilesPlaceholder}
                  className="w-full rounded-lg border border-[var(--novair-border)] bg-[var(--novair-bg)] py-1 ps-7 pe-2 text-[11px] text-[var(--novair-text)] focus:border-[var(--novair-accent)] focus:outline-none"
                />
              </div>
              <div dir="ltr" className="ltr-isolate mt-1.5 truncate font-mono text-[10px] text-[var(--novair-text-muted)]">
                {treeRoot}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-1.5 pb-2 space-y-0.5">
              {filteredTree.map((entry) => {
                const isSelected = selectedPath === entry.relativePath;
                return (
                  <button
                    key={entry.relativePath}
                    type="button"
                    onClick={() => {
                      if (entry.type === 'file') {
                        void openFile(entry.relativePath);
                      }
                    }}
                    className={`flex w-full items-center gap-1.5 rounded-md py-1 pe-2 text-start text-xs transition-colors ${depthPaddingClass(
                      entry.depth,
                    )} ${
                      isSelected
                        ? 'bg-[var(--novair-hover)] text-[var(--novair-accent)]'
                        : 'text-[var(--novair-text-secondary)] hover:bg-[var(--novair-hover)]/60 hover:text-[var(--novair-text)]'
                    }`}
                  >
                    {entry.type === 'dir' ? (
                      <Folder className="h-3.5 w-3.5 shrink-0 text-[var(--novair-pink)]" />
                    ) : (
                      <FileCode2 className="h-3.5 w-3.5 shrink-0 text-[var(--novair-text-muted)]" />
                    )}
                    <span dir="ltr" className="ltr-isolate truncate font-mono text-[11px]">
                      {entry.name}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Code Editor + Diff + Backups Column */}
          <div className="flex min-w-0 flex-1 flex-col">
            {inlinePromptMode && (
              <div className="flex flex-wrap items-center gap-2 border-b border-[var(--novair-accent)]/30 bg-[var(--novair-accent)]/10 px-3 py-2 text-xs">
                {inlinePromptMode === 'confirmDelete' ? (
                  <>
                    <span className="text-[var(--novair-text)]">
                      {t.studio.files.deleteFile}:{' '}
                      <code dir="ltr" className="ltr-isolate font-mono text-[var(--novair-pink)]">
                        {selectedPath}
                      </code>
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleConfirmInlineAction()}
                      className="rounded-md bg-rose-500 px-2.5 py-1 text-[11px] font-semibold text-white hover:opacity-90"
                    >
                      {t.common.delete}
                    </button>
                  </>
                ) : (
                  <>
                    <input
                      type="text"
                      dir="ltr"
                      autoFocus
                      value={inlineInputValue}
                      onChange={(e) => setInlineInputValue(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void handleConfirmInlineAction();
                        if (e.key === 'Escape') setInlinePromptMode(null);
                      }}
                      placeholder={
                        inlinePromptMode === 'newFile'
                          ? 'src/example.ts'
                          : inlinePromptMode === 'newFolder'
                            ? 'src/components'
                            : selectedPath || ''
                      }
                      className="ltr-isolate flex-1 rounded-md border border-[var(--novair-border)] bg-[var(--novair-bg)] px-2.5 py-1 font-mono text-xs text-[var(--novair-text)] focus:border-[var(--novair-accent)] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void handleConfirmInlineAction()}
                      className="inline-flex items-center gap-1 rounded-md bg-[var(--novair-accent-strong)] px-2.5 py-1 text-[11px] font-semibold text-[var(--novair-accent-fg)]"
                    >
                      <Check className="h-3 w-3" />
                      <span>{t.common.save}</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setInlinePromptMode(null)}
                  className="rounded-md px-2 py-1 text-[11px] text-[var(--novair-text-secondary)] hover:bg-[var(--novair-hover)]"
                >
                  {t.common.cancel}
                </button>
              </div>
            )}

            {fileError && (
              <div className="border-b border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-200">
                {fileError}
              </div>
            )}

            {/* Editor Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--novair-border-subtle)] px-3 py-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                {selectedPath ? (
                  <>
                    <span dir="ltr" className="ltr-isolate truncate font-mono text-xs text-[var(--novair-text)]">
                      {selectedPath}
                    </span>
                    {hasUnsavedChanges && (
                      <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-300">
                        {t.studio.files.unsavedChanges}
                      </span>
                    )}
                  </>
                ) : (
                  <span className="text-[var(--novair-text-muted)]">{t.studio.files.noFileSelected}</span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {selectedPath && (
                  <>
                    <button
                      type="button"
                      disabled={!hasUnsavedChanges || fileSaving}
                      onClick={() => void handleSaveFile()}
                      className="inline-flex items-center gap-1 rounded-lg bg-[var(--novair-accent-strong)] px-2.5 py-1 text-[11px] font-semibold text-[var(--novair-accent-fg)] disabled:opacity-40"
                    >
                      <Save className="h-3 w-3" />
                      <span>{fileSaving ? t.common.saving : t.studio.files.saveFile}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handlePreviewDiff()}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] ${
                        diffText !== null
                          ? 'border-[var(--novair-accent)] text-[var(--novair-accent)]'
                          : 'border-[var(--novair-border)] text-[var(--novair-text-secondary)] hover:bg-[var(--novair-hover)]'
                      }`}
                    >
                      <span>{t.studio.files.diffView}</span>
                    </button>
                    <button
                      type="button"
                      title={t.studio.files.rename}
                      onClick={() => {
                        setInlinePromptMode('rename');
                        setInlineInputValue(selectedPath);
                      }}
                      className="rounded-lg border border-[var(--novair-border)] p-1 text-[var(--novair-text-secondary)] hover:bg-[var(--novair-hover)]"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title={t.studio.files.deleteFile}
                      onClick={() => setInlinePromptMode('confirmDelete')}
                      className="rounded-lg border border-[var(--novair-border)] p-1 text-[var(--novair-text-muted)] hover:border-rose-500/40 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setShowBackups((s) => !s);
                    void loadBackups();
                  }}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] ${
                    showBackups
                      ? 'border-[var(--novair-pink)] text-[var(--novair-pink)]'
                      : 'border-[var(--novair-border)] text-[var(--novair-text-secondary)] hover:bg-[var(--novair-hover)]'
                  }`}
                >
                  <History className="h-3.5 w-3.5" />
                  <span>{t.studio.files.history}</span>
                </button>
              </div>
            </div>

            {/* Editor Body / Diff / Backups */}
            {showBackups ? (
              <div className="flex-1 overflow-y-auto p-3 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--novair-text)]">{t.studio.files.backupsTitle}</span>
                  {transactions[0] && (
                    <button
                      type="button"
                      onClick={async () => {
                        const txId = transactions[0].transactionId;
                        if (isLocalAgentReady) {
                          await localAgentClient.rollbackTransaction(txId, baseDir);
                        } else {
                          await novairApi.rollbackWorkspaceTransaction(txId);
                        }
                        onToast?.(t.studio.files.rollbackLast, 'lime');
                        await loadTree();
                        await loadBackups();
                        if (selectedPath) await openFile(selectedPath);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--novair-pink)]/40 bg-[var(--novair-pink-soft)] px-2.5 py-1 text-[11px] font-medium text-[var(--novair-pink)]"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>{t.studio.files.rollbackLast}</span>
                    </button>
                  )}
                </div>

                {backups.length === 0 ? (
                  <p className="text-xs text-[var(--novair-text-muted)]">{t.studio.files.noBackups}</p>
                ) : (
                  <div className="space-y-1.5">
                    {backups.slice(0, 30).map((b) => (
                      <div
                        key={b.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-[var(--novair-border-subtle)] bg-[var(--novair-elevated)] px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div dir="ltr" className="ltr-isolate truncate font-mono text-[11px] text-[var(--novair-text)]">
                            {b.relativePath}
                          </div>
                          <div className="text-[10px] text-[var(--novair-text-muted)]">
                            {formatRelativeTime(b.createdAt, language)}
                            {b.reason ? ` · ${b.reason}` : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            if (isLocalAgentReady) {
                              await localAgentClient.restoreBackup(b.id, baseDir);
                            } else {
                              await novairApi.restoreWorkspaceBackup(b.id);
                            }
                            onToast?.(t.studio.files.restoreVersion, 'lime');
                            await loadTree();
                            if (selectedPath === b.relativePath) await openFile(b.relativePath);
                          }}
                          className="shrink-0 rounded-md border border-[var(--novair-border)] px-2 py-1 text-[11px] hover:border-[var(--novair-accent)] hover:text-[var(--novair-accent)]"
                        >
                          {t.studio.files.restoreVersion}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : diffText !== null ? (
              <pre
                dir="ltr"
                className="ltr-isolate flex-1 overflow-auto bg-[#050507] p-3 font-mono text-xs leading-relaxed text-[#E2E8F0]"
              >
                {diffText || 'No changes detected.'}
              </pre>
            ) : selectedPath ? (
              <div className="relative flex-1 min-h-0">
                <textarea
                  dir="ltr"
                  spellCheck={false}
                  disabled={fileLoading}
                  value={editorContent}
                  onChange={(e) => setEditorContent(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
                      e.preventDefault();
                      void handleSaveFile();
                    }
                  }}
                  className="ltr-isolate h-full w-full resize-none bg-[#050507] p-3.5 font-mono text-xs leading-relaxed text-[#E2E8F0] focus:outline-none"
                />
              </div>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center p-6 text-center text-xs text-[var(--novair-text-muted)]">
                <FileCode2 className="mb-2 h-8 w-8 opacity-40" />
                <p className="font-medium text-[var(--novair-text-secondary)]">{t.studio.files.noFileSelected}</p>
                <p className="mt-1 max-w-sm leading-relaxed">{t.studio.files.selectFileHint}</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: LIVE PROJECT PREVIEW ENGINE */}
      {activeTab === 'preview' && (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="space-y-2.5 border-b border-[var(--novair-border-subtle)] p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-[var(--novair-text)]">{t.studio.preview.title}</span>
              <div className="flex items-center gap-1 rounded-lg border border-[var(--novair-border)] bg-[var(--novair-bg)] p-0.5">
                <button
                  type="button"
                  title={t.studio.preview.desktop}
                  onClick={() => setPreviewViewport('desktop')}
                  className={`rounded p-1 ${
                    previewViewport === 'desktop'
                      ? 'bg-[var(--novair-elevated)] text-[var(--novair-accent)]'
                      : 'text-[var(--novair-text-muted)]'
                  }`}
                >
                  <Monitor className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  title={t.studio.preview.tablet}
                  onClick={() => setPreviewViewport('tablet')}
                  className={`rounded p-1 ${
                    previewViewport === 'tablet'
                      ? 'bg-[var(--novair-elevated)] text-[var(--novair-accent)]'
                      : 'text-[var(--novair-text-muted)]'
                  }`}
                >
                  <Tablet className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  title={t.studio.preview.mobile}
                  onClick={() => setPreviewViewport('mobile')}
                  className={`rounded p-1 ${
                    previewViewport === 'mobile'
                      ? 'bg-[var(--novair-elevated)] text-[var(--novair-accent)]'
                      : 'text-[var(--novair-text-muted)]'
                  }`}
                >
                  <Smartphone className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {isCloudPreview && !isLocalAgentReady && (
              <div className="rounded-lg border border-[var(--novair-border-subtle)] bg-[var(--novair-bg)] px-2.5 py-1.5 text-[11px] text-[var(--novair-text-secondary)]">
                {t.studio.preview.cloudNotice}
              </div>
            )}

            {/* Quick Scaffold Bar */}
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                dir="ltr"
                value={scaffoldName}
                onChange={(e) => setScaffoldName(e.target.value)}
                placeholder={t.studio.preview.projectNamePlaceholder}
                className="ltr-isolate min-w-[160px] flex-1 rounded-lg border border-[var(--novair-border)] bg-[var(--novair-bg)] px-2.5 py-1.5 font-mono text-xs text-[var(--novair-text)] focus:border-[var(--novair-accent)] focus:outline-none"
              />
              <button
                type="button"
                disabled={previewBusy}
                onClick={() => void handleScaffoldAndStart('html')}
                className="inline-flex items-center gap-1 rounded-lg bg-[var(--novair-accent-strong)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--novair-accent-fg)] disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{t.studio.preview.scaffoldHtml}</span>
              </button>
              <button
                type="button"
                disabled={previewBusy}
                onClick={() => void handleScaffoldAndStart('react-vite')}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--novair-border)] bg-[var(--novair-elevated)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--novair-text)] hover:bg-[var(--novair-hover)] disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{t.studio.preview.scaffoldReact}</span>
              </button>
            </div>

            {/* Project Folders & Active Preview Bar */}
            {previewFolders.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {previewFolders.map((folder) => {
                  const runningMatch = previewsRunning.find(
                    (p) => p.projectPath === folder.relativePath && p.status === 'running',
                  );
                  return (
                    <button
                      key={folder.relativePath}
                      type="button"
                      onClick={() => {
                        if (runningMatch) {
                          setActivePreviewId(runningMatch.id);
                          setSelectedPreviewUrl(runningMatch.url);
                        } else {
                          void handleStartFolderPreview(folder.relativePath, folder.name);
                        }
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] ${
                        runningMatch
                          ? 'border-[var(--novair-accent)]/40 bg-[var(--novair-accent)]/10 text-[var(--novair-accent)]'
                          : 'border-[var(--novair-border)] text-[var(--novair-text-secondary)] hover:bg-[var(--novair-hover)]'
                      }`}
                    >
                      <Play className="h-3 w-3" />
                      <span dir="ltr" className="ltr-isolate font-mono">
                        {folder.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {activePreview && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--novair-border-subtle)] bg-[var(--novair-bg)] px-2.5 py-1.5">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[11px] text-[var(--novair-text-secondary)]">{t.studio.preview.runningAt}</span>
                  <span dir="ltr" className="ltr-isolate truncate font-mono text-[11px] text-[var(--novair-accent)]">
                    {selectedPreviewUrl || activePreview.url}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPreviewReloadKey((k) => k + 1)}
                    className="inline-flex items-center gap-1 rounded border border-[var(--novair-border)] px-2 py-0.5 text-[11px] hover:bg-[var(--novair-hover)]"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>{t.studio.preview.reloadIframe}</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = isLocalAgentReady
                        ? await localAgentClient.restartPreview(activePreview.id)
                        : await novairApi.restartPreview(activePreview.id);
                      const sameOrigin =
                        'sameOriginUrl' in res && typeof res.sameOriginUrl === 'string' ? res.sameOriginUrl : null;
                      const nextUrl = sameOrigin && isCloudPreview ? sameOrigin : res.preview.url;
                      setSelectedPreviewUrl(nextUrl);
                      setPreviewReloadKey((k) => k + 1);
                      await loadPreviews();
                    }}
                    className="rounded border border-[var(--novair-border)] px-2 py-0.5 text-[11px] hover:bg-[var(--novair-hover)]"
                  >
                    {t.studio.preview.restartServer}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (isLocalAgentReady) {
                        await localAgentClient.stopPreview(activePreview.id);
                      } else {
                        await novairApi.stopPreview(activePreview.id);
                      }
                      setSelectedPreviewUrl(null);
                      setActivePreviewId(null);
                      await loadPreviews();
                    }}
                    className="rounded border border-rose-500/30 px-2 py-0.5 text-[11px] text-rose-300 hover:bg-rose-500/10"
                  >
                    {t.studio.preview.stopServer}
                  </button>
                </div>
              </div>
            )}

            {previewErrorMsg && (
              <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-200">
                {previewErrorMsg}
              </div>
            )}
          </div>

          {/* Preview Iframe Canvas */}
          <div className="flex-1 overflow-auto bg-[#050507] p-3">
            {selectedPreviewUrl ? (
              <div
                className={`h-full overflow-hidden rounded-xl border border-[var(--novair-border)] bg-white transition-all ${
                  previewViewport === 'desktop'
                    ? 'w-full'
                    : previewViewport === 'tablet'
                      ? 'mx-auto w-[768px] max-w-full'
                      : 'mx-auto w-[390px] max-w-full'
                }`}
              >
                <iframe
                  key={`${selectedPreviewUrl}-${previewReloadKey}`}
                  src={selectedPreviewUrl}
                  title="NOVAIR Live Preview"
                  className="h-full w-full border-0"
                />
              </div>
            ) : (
              <div className="flex h-full flex-col items-center justify-center text-center text-xs text-[var(--novair-text-muted)]">
                <Eye className="mb-2 h-8 w-8 opacity-40" />
                <p className="font-medium text-[var(--novair-text-secondary)]">{t.studio.preview.noActivePreview}</p>
                <p className="mt-1 max-w-sm leading-relaxed">{t.studio.preview.noActivePreviewDesc}</p>
              </div>
            )}
          </div>

          {/* Captured Preview Runtime Errors */}
          <div className="max-h-36 overflow-y-auto border-t border-[var(--novair-border-subtle)] bg-[var(--novair-bg)]/70 p-2.5 text-xs">
            <div className="mb-1.5 flex items-center justify-between">
              <div className="flex items-center gap-1.5 font-medium text-[var(--novair-text-secondary)]">
                <AlertTriangle className={`h-3.5 w-3.5 ${previewErrors.length > 0 ? 'text-amber-400' : ''}`} />
                <span>
                  {t.studio.preview.consoleErrors} ({previewErrors.length})
                </span>
              </div>
              <div className="flex items-center gap-2">
                {previewErrors.length > 0 && onAnalyzeErrorInChat && (
                  <button
                    type="button"
                    onClick={() =>
                      onAnalyzeErrorInChat(previewErrors.map((e) => `[${e.kind}] ${e.message}`).join('\n'))
                    }
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--novair-accent)] hover:underline"
                  >
                    <Sparkles className="h-3 w-3" />
                    <span>{t.studio.terminal.analyzeWithAi}</span>
                  </button>
                )}
                {previewErrors.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setPreviewErrors([])}
                    className="text-[11px] text-[var(--novair-text-muted)] hover:text-[var(--novair-text)]"
                  >
                    {t.studio.preview.clearErrors}
                  </button>
                )}
              </div>
            </div>
            {previewErrors.length === 0 ? (
              <p className="text-[11px] text-[var(--novair-text-muted)]">{t.studio.preview.noErrors}</p>
            ) : (
              <div className="space-y-1">
                {previewErrors.map((err) => (
                  <div
                    key={err.id}
                    dir="ltr"
                    className="ltr-isolate rounded bg-rose-500/10 px-2 py-1 font-mono text-[11px] text-rose-200"
                  >
                    [{err.kind}] {err.message}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: INTEGRATED INTERACTIVE TERMINAL */}
      {activeTab === 'terminal' && (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--novair-border-subtle)] px-3 py-2 text-xs">
            <span className="font-semibold text-[var(--novair-text)]">{t.studio.terminal.title}</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={terminalBlockedInCloud}
                onClick={() => void handleCreateTerminalSession()}
                className="inline-flex items-center gap-1 rounded-lg bg-[var(--novair-accent-strong)] px-2.5 py-1 text-[11px] font-semibold text-[var(--novair-accent-fg)] disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{t.studio.terminal.newSession}</span>
              </button>
              {activeSessionId && (
                <>
                  <button
                    type="button"
                    onClick={async () => {
                      if (isLocalAgentReady) {
                        await localAgentClient.stopTerminalSession(activeSessionId);
                      } else {
                        await novairApi.stopServerTerminalSession(activeSessionId);
                      }
                      await loadTerminalSessions();
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--novair-border)] px-2 py-1 text-[11px] text-[var(--novair-text-secondary)] hover:bg-[var(--novair-hover)]"
                  >
                    <Square className="h-3 w-3" />
                    <span>{t.common.stop}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setTerminalOutputMap((prev) => ({
                        ...prev,
                        [activeSessionId]: '',
                      }))
                    }
                    className="rounded-lg border border-[var(--novair-border)] px-2 py-1 text-[11px] text-[var(--novair-text-secondary)] hover:bg-[var(--novair-hover)]"
                  >
                    {t.studio.terminal.clearOutput}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (isLocalAgentReady) {
                        await localAgentClient.closeTerminalSession(activeSessionId);
                      } else {
                        await novairApi.closeServerTerminalSession(activeSessionId);
                      }
                      setActiveSessionId(null);
                      await loadTerminalSessions();
                    }}
                    className="rounded-lg border border-rose-500/30 px-2 py-1 text-[11px] text-rose-300 hover:bg-rose-500/10"
                  >
                    {t.studio.terminal.closeSession}
                  </button>
                </>
              )}
            </div>
          </div>

          {terminalBlockedInCloud && (
            <div className="border-b border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
              {t.studio.terminal.cloudNotice}
            </div>
          )}

          {terminalSessions.length > 0 && (
            <div className="flex items-center gap-1 overflow-x-auto border-b border-[var(--novair-border-subtle)] bg-[var(--novair-bg)]/50 px-3 py-1.5">
              {terminalSessions.map((sess) => (
                <button
                  key={sess.sessionId}
                  type="button"
                  onClick={() => setActiveSessionId(sess.sessionId)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1 font-mono text-[11px] ${
                    activeSessionId === sess.sessionId
                      ? 'bg-[var(--novair-elevated)] text-[var(--novair-accent)]'
                      : 'text-[var(--novair-text-muted)] hover:bg-[var(--novair-hover)]'
                  }`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${sess.status === 'running' ? 'bg-emerald-400' : 'bg-zinc-500'}`} />
                  <span dir="ltr" className="ltr-isolate">{sess.title}</span>
                </button>
              ))}
            </div>
          )}

          {terminalError && (
            <div className="border-b border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-200">
              {terminalError}
            </div>
          )}

          <pre
            ref={terminalOutputRef}
            dir="ltr"
            className="ltr-isolate flex-1 overflow-auto bg-[#050507] p-3.5 font-mono text-xs leading-relaxed text-[#E2E8F0] whitespace-pre-wrap"
          >
            {activeTerminalOutput || t.studio.terminal.noSession}
          </pre>

          <div className="space-y-2 border-t border-[var(--novair-border-subtle)] bg-[var(--novair-surface)] p-3">
            <div className="flex items-center gap-2">
              <input
                type="text"
                dir="ltr"
                disabled={terminalBlockedInCloud || terminalRunning}
                value={terminalCommand}
                onChange={(e) => setTerminalCommand(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleRunTerminalCommand();
                  }
                }}
                placeholder={t.studio.terminal.commandPlaceholder}
                className="ltr-isolate flex-1 rounded-lg border border-[var(--novair-border)] bg-[var(--novair-bg)] px-3 py-2 font-mono text-xs text-[var(--novair-text)] focus:border-[var(--novair-accent)] focus:outline-none disabled:opacity-50"
              />
              <button
                type="button"
                disabled={terminalBlockedInCloud || terminalRunning || !terminalCommand.trim()}
                onClick={() => void handleRunTerminalCommand()}
                className="inline-flex items-center gap-1 rounded-lg bg-[var(--novair-accent-strong)] px-3.5 py-2 text-xs font-semibold text-[var(--novair-accent-fg)] disabled:opacity-40"
              >
                <Play className="h-3.5 w-3.5" />
                <span>{t.studio.terminal.run}</span>
              </button>
              {onAnalyzeErrorInChat && activeTerminalOutput.trim() && (
                <button
                  type="button"
                  onClick={() => onAnalyzeErrorInChat(activeTerminalOutput.slice(-2500))}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--novair-pink)]/40 bg-[var(--novair-pink-soft)] px-2.5 py-2 text-xs font-medium text-[var(--novair-pink)]"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{t.studio.terminal.analyzeWithAi}</span>
                </button>
              )}
            </div>
            <div dir="ltr" className="ltr-isolate text-[10px] font-mono text-[var(--novair-text-muted)]">
              {t.studio.terminal.allowlistHint}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: AUTOMATED PLAYWRIGHT BROWSER */}
      {activeTab === 'browser' && (
        <div className="flex min-h-0 flex-1 flex-col">
          {!isLocalAgentReady || !localAgentStatus.permissions.browserControl ? (
            <div className="flex flex-1 flex-col items-center justify-center p-6 text-center text-xs">
              <Globe className="mb-3 h-9 w-9 text-[var(--novair-text-muted)] opacity-50" />
              <p className="max-w-sm text-[var(--novair-text-secondary)] leading-relaxed">
                {t.studio.browser.requiresLocalAgent}
              </p>
              <button
                type="button"
                onClick={() => onTabChange('activity')}
                className="mt-4 rounded-lg bg-[var(--novair-accent-strong)] px-3.5 py-2 text-xs font-semibold text-[var(--novair-accent-fg)]"
              >
                {t.studio.tabs.activity}
              </button>
            </div>
          ) : (
            <>
              <div className="space-y-2 border-b border-[var(--novair-border-subtle)] p-3 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={browserBusy}
                    title={t.common.back}
                    onClick={async () => {
                      const res = await localAgentClient.browserBack();
                      setBrowserUrl(res.url);
                      const shot = await localAgentClient.browserScreenshot();
                      setBrowserScreenshot(shot);
                    }}
                    className="rounded-lg border border-[var(--novair-border)] p-1.5 text-[var(--novair-text-secondary)] hover:bg-[var(--novair-hover)]"
                  >
                    <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" />
                  </button>
                  <button
                    type="button"
                    disabled={browserBusy}
                    title={t.common.forward}
                    onClick={async () => {
                      const res = await localAgentClient.browserForward();
                      setBrowserUrl(res.url);
                      const shot = await localAgentClient.browserScreenshot();
                      setBrowserScreenshot(shot);
                    }}
                    className="rounded-lg border border-[var(--novair-border)] p-1.5 text-[var(--novair-text-secondary)] hover:bg-[var(--novair-hover)]"
                  >
                    <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
                  </button>
                  <input
                    type="text"
                    dir="ltr"
                    value={browserUrl}
                    onChange={(e) => setBrowserUrl(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void (async () => {
                          setBrowserBusy(true);
                          setBrowserErrorMsg(null);
                          try {
                            await localAgentClient.browserOpen(browserUrl.trim());
                            const [tabsRes, shotRes] = await Promise.all([
                              localAgentClient.browserTabs(),
                              localAgentClient.browserScreenshot(),
                            ]);
                            setBrowserTabs(tabsRes.tabs);
                            setBrowserScreenshot(shotRes);
                          } catch (err) {
                            setBrowserErrorMsg(err instanceof Error ? err.message : 'Navigation failed');
                          } finally {
                            setBrowserBusy(false);
                          }
                        })();
                      }
                    }}
                    placeholder={t.studio.browser.urlPlaceholder}
                    className="ltr-isolate flex-1 rounded-lg border border-[var(--novair-border)] bg-[var(--novair-bg)] px-3 py-1.5 font-mono text-xs text-[var(--novair-text)] focus:border-[var(--novair-accent)] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={browserBusy}
                    onClick={async () => {
                      setBrowserBusy(true);
                      setBrowserErrorMsg(null);
                      try {
                        await localAgentClient.browserOpen(browserUrl.trim());
                        const [tabsRes, shotRes] = await Promise.all([
                          localAgentClient.browserTabs(),
                          localAgentClient.browserScreenshot(),
                        ]);
                        setBrowserTabs(tabsRes.tabs);
                        setBrowserScreenshot(shotRes);
                      } catch (err) {
                        setBrowserErrorMsg(err instanceof Error ? err.message : 'Navigation failed');
                      } finally {
                        setBrowserBusy(false);
                      }
                    }}
                    className="rounded-lg bg-[var(--novair-accent-strong)] px-3 py-1.5 font-semibold text-[var(--novair-accent-fg)] disabled:opacity-50"
                  >
                    {t.studio.browser.go}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={async () => {
                      setBrowserBusy(true);
                      try {
                        setBrowserScreenshot(await localAgentClient.browserScreenshot());
                      } catch (err) {
                        setBrowserErrorMsg(err instanceof Error ? err.message : 'Screenshot failed');
                      } finally {
                        setBrowserBusy(false);
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--novair-border)] px-2 py-1 text-[11px] hover:bg-[var(--novair-hover)]"
                  >
                    <Camera className="h-3 w-3" />
                    <span>{t.studio.browser.screenshot}</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      setBrowserSubTab('dom');
                      setBrowserDom(await localAgentClient.browserInspect());
                    }}
                    className="rounded-md border border-[var(--novair-border)] px-2 py-1 text-[11px] hover:bg-[var(--novair-hover)]"
                  >
                    {t.studio.browser.inspectDom}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      setBrowserSubTab('errors');
                      const res = await localAgentClient.browserGetErrors(false);
                      setBrowserErrors(res.errors);
                    }}
                    className="rounded-md border border-[var(--novair-border)] px-2 py-1 text-[11px] hover:bg-[var(--novair-hover)]"
                  >
                    {t.studio.browser.detectErrors}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await localAgentClient.browserSetViewport('desktop');
                      setBrowserScreenshot(await localAgentClient.browserScreenshot());
                    }}
                    className="rounded-md border border-[var(--novair-border)] px-2 py-1 text-[11px] hover:bg-[var(--novair-hover)]"
                  >
                    {t.studio.browser.viewportDesktop}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await localAgentClient.browserSetViewport('mobile');
                      setBrowserScreenshot(await localAgentClient.browserScreenshot());
                    }}
                    className="rounded-md border border-[var(--novair-border)] px-2 py-1 text-[11px] hover:bg-[var(--novair-hover)]"
                  >
                    {t.studio.browser.viewportMobile}
                  </button>
                </div>

                {browserTabs.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1 pt-1">
                    {browserTabs.map((tab) => (
                      <div
                        key={tab.index}
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] ${
                          tab.active
                            ? 'border-[var(--novair-accent)]/40 bg-[var(--novair-accent)]/10 text-[var(--novair-accent)]'
                            : 'border-[var(--novair-border)] text-[var(--novair-text-secondary)]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await localAgentClient.browserSwitchTab(tab.index);
                            setBrowserTabs(res.tabs);
                            setBrowserScreenshot(await localAgentClient.browserScreenshot());
                          }}
                          className="max-w-[140px] truncate"
                        >
                          {tab.title || tab.url}
                        </button>
                        {browserTabs.length > 1 && (
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await localAgentClient.browserCloseTab(tab.index);
                              setBrowserTabs(res.tabs);
                            }}
                            className="hover:text-rose-400"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await localAgentClient.browserNewTab(browserUrl);
                        setBrowserTabs(res.tabs);
                      }}
                      className="inline-flex items-center gap-1 rounded-md border border-[var(--novair-border)] px-2 py-0.5 text-[11px] text-[var(--novair-text-secondary)] hover:bg-[var(--novair-hover)]"
                    >
                      <Plus className="h-3 w-3" />
                      <span>{t.studio.browser.newTab}</span>
                    </button>
                  </div>
                )}

                {browserErrorMsg && (
                  <div className="rounded bg-rose-500/10 px-2.5 py-1 text-[11px] text-rose-200">{browserErrorMsg}</div>
                )}
              </div>

              <div className="flex-1 overflow-y-auto p-3 space-y-3 bg-[#050507]">
                {browserScreenshot && (
                  <div className="overflow-hidden rounded-xl border border-[var(--novair-border)]">
                    <img
                      src={`data:${'mimeType' in browserScreenshot ? (browserScreenshot as { mimeType?: string }).mimeType : 'image/png'};base64,${browserScreenshot.base64}`}
                      alt={browserScreenshot.title}
                      className="w-full object-contain"
                    />
                  </div>
                )}

                {browserSubTab === 'dom' && browserDom && (
                  <div className="rounded-xl border border-[var(--novair-border)] bg-[var(--novair-surface)] p-3 text-xs space-y-2">
                    <div className="font-semibold text-[var(--novair-text)]">{t.studio.browser.domTab}</div>
                    <div dir="ltr" className="ltr-isolate font-mono text-[11px] text-[var(--novair-text-secondary)]">
                      {browserDom.title} · {browserDom.viewport.width}x{browserDom.viewport.height} ·{' '}
                      {browserDom.linksCount} links · {browserDom.buttons.length} buttons · {browserDom.inputs.length}{' '}
                      inputs
                    </div>
                  </div>
                )}

                {browserSubTab === 'errors' && (
                  <div className="rounded-xl border border-[var(--novair-border)] bg-[var(--novair-surface)] p-3 text-xs space-y-1.5">
                    <div className="font-semibold text-[var(--novair-text)]">{t.studio.browser.errorsTab}</div>
                    {browserErrors.length === 0 ? (
                      <p className="text-[11px] text-[var(--novair-text-muted)]">{t.studio.preview.noErrors}</p>
                    ) : (
                      browserErrors.map((err, i) => (
                        <div
                          key={`${err.timestamp}-${i}`}
                          dir="ltr"
                          className="ltr-isolate rounded bg-rose-500/10 px-2 py-1 font-mono text-[11px] text-rose-200"
                        >
                          [{err.kind}] {err.message}
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 5: EMBEDDED ACTIVITY & LOCAL AGENT PANEL */}
      {activeTab === 'activity' && (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <ActivityPanel
            embedded
            open
            onClose={onClose}
            ollamaStatus={ollamaStatus}
            isRetryingOllama={isRetryingOllama}
            onRetryConnection={onRetryConnection}
            activeModel={activeModel}
            switchingNotice={switchingNotice}
            agentMode={agentMode}
            currentTask={currentTask}
            activeToolName={activeToolName}
            recentExecutions={recentExecutions}
            localAgentStatus={localAgentStatus}
            onPairLocalAgent={onPairLocalAgent}
            onDisconnectLocalAgent={onDisconnectLocalAgent}
            onRefreshLocalAgent={onRefreshLocalAgent}
            onToggleLocalPermission={onToggleLocalPermission}
            onAddLocalWorkspace={onAddLocalWorkspace}
            onRemoveLocalWorkspace={onRemoveLocalWorkspace}
            onStopLocalProcess={onStopLocalProcess}
            onControlLocalAgentProcess={onControlLocalAgentProcess}
          />
        </div>
      )}
    </aside>
  );
}
