import {
  Activity,
  AlertCircle,
  Code2,
  Info,
  Languages,
  Laptop,
  PanelLeftOpen,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityPanel } from './components/agent/ActivityPanel';
import { ApprovalDialog } from './components/agent/ApprovalDialog';
import { NovairMark } from './components/common/NovairMark';
import { ToastContainer, type ToastItem } from './components/common/ToastContainer';
import { Composer } from './components/composer/Composer';
import { HomeExperience, type SuggestedPromptItem } from './components/home/HomeExperience';
import { MessageBubble } from './components/messages/MessageBubble';
import { MemoryModal } from './components/modals/MemoryModal';
import { SearchModal } from './components/modals/SearchModal';
import { ToolsModal } from './components/modals/ToolsModal';
import { ProjectsModal } from './components/projects/ProjectsModal';
import { SettingsModal, type SettingsSection } from './components/settings/SettingsModal';
import { Sidebar } from './components/sidebar/Sidebar';
import { WorkspaceStudio } from './components/studio/WorkspaceStudio';
import { I18nProvider, useI18n } from './i18n/I18nContext';
import { normalizeLanguage } from './i18n/translations';
import { novairApi, streamChat } from './services/api';
import { localAgentClient } from './services/localAgentClient';
import {
  createVoiceRecognizer,
  detectVoiceCapabilities,
  speakText,
  stopSpeaking,
} from './services/voice/voiceService';
import type {
  AgentPermissionKey,
  AgentTask,
  AttachmentItem,
  Conversation,
  LocalAgentStatus,
  LocalToolBridgeRequest,
  Message,
  ModelMode,
  NovairSettings,
  OllamaStatus,
  PendingApproval,
  Project,
  ToolExecutionRecord,
  WorkspaceStudioTab,
} from './types/novair';

const DEFAULT_SETTINGS_STATE: NovairSettings = {
  theme: 'dark',
  language: 'ar',
  compactMode: false,
  launchOpenLastChat: false,
  ollamaBaseUrl: 'http://localhost:11434',
  defaultModelMode: 'auto',
  autoRoutingEnabled: true,
  temperature: 0.4,
  numCtx: 32768,
  keepAlive: '10m',
  memoryEnabled: true,
  autoSummarizeChats: true,
  voiceInputEnabled: true,
  voiceOutputEnabled: false,
  voiceRate: 1.0,
  voiceName: '',
  permissionPosture: 'balanced',
  localOnlyMode: false,
  webSearchEnabled: true,
};

export default function App() {
  const [settings, setSettings] = useState<NovairSettings>(() => {
    let savedLang = 'ar';
    try {
      const cached = localStorage.getItem('novair.lang');
      if (cached) savedLang = normalizeLanguage(cached);
    } catch {
      // Ignore storage access failure
    }
    return { ...DEFAULT_SETTINGS_STATE, language: savedLang };
  });

  useEffect(() => {
    try {
      localStorage.setItem('novair.lang', normalizeLanguage(settings.language));
    } catch {
      // Ignore storage access failure
    }
  }, [settings.language]);

  return (
    <I18nProvider language={settings.language}>
      <NovairWorkspaceShell settings={settings} setSettings={setSettings} />
    </I18nProvider>
  );
}

function NovairWorkspaceShell({
  settings,
  setSettings,
}: {
  settings: NovairSettings;
  setSettings: React.Dispatch<React.SetStateAction<NovairSettings>>;
}) {
  const { language, t } = useI18n();
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  );
  const [activityOpen, setActivityOpen] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);
  const [studioTab, setStudioTab] = useState<WorkspaceStudioTab>('files');

  const [ollamaStatus, setOllamaStatus] = useState<OllamaStatus | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [savedOnly, setSavedOnly] = useState(false);

  const [composerText, setComposerText] = useState('');
  const [modelMode, setModelMode] = useState<ModelMode>('auto');
  const [preferredModel, setPreferredModel] = useState<string | null>(null);
  const [agentMode, setAgentMode] = useState(false);
  const [attachments, setAttachments] = useState<AttachmentItem[]>([]);
  const [isUploadingAttachment, setIsUploadingAttachment] = useState(false);

  const [isStreaming, setIsStreaming] = useState(false);
  const [activeStreamId, setActiveStreamId] = useState<string | null>(null);
  const [activeModel, setActiveModel] = useState<string | null>(null);
  const [switchingNotice, setSwitchingNotice] = useState<string | null>(null);
  const [currentTask, setCurrentTask] = useState<AgentTask | null>(null);
  const [activeToolName, setActiveToolName] = useState<string | null>(null);
  const [recentExecutions, setRecentExecutions] = useState<ToolExecutionRecord[]>([]);
  const [pendingApproval, setPendingApproval] = useState<PendingApproval | null>(null);
  const [pendingLocalApproval, setPendingLocalApproval] = useState<{
    bridgeReq: LocalToolBridgeRequest;
    approval: PendingApproval;
  } | null>(null);
  const [pendingToolRetry, setPendingToolRetry] = useState<{
    approval: PendingApproval;
    messageId: string;
    toolCallId: string;
  } | null>(null);
  const [localAgentStatus, setLocalAgentStatus] = useState<LocalAgentStatus>(() => localAgentClient.getStatus());

  const [searchOpen, setSearchOpen] = useState(false);
  const [projectsModalOpen, setProjectsModalOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [settingsSection, setSettingsSection] = useState<SettingsSection>('general');
  const [memoryModalOpen, setMemoryModalOpen] = useState(false);
  const [toolsModalOpen, setToolsModalOpen] = useState(false);

  const openSettingsAt = useCallback((section: SettingsSection = 'general') => {
    setSettingsSection(section);
    setSettingsModalOpen(true);
  }, []);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [isRecording, setIsRecording] = useState(false);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [isRetryingOllama, setIsRetryingOllama] = useState(false);
  const [previewNoticeDismissed, setPreviewNoticeDismissed] = useState(false);

  const streamAbortRef = useRef<AbortController | null>(null);
  const recognizerRef = useRef<ReturnType<typeof createVoiceRecognizer>>(null);
  const threadEndRef = useRef<HTMLDivElement>(null);

  const voiceCaps = useMemo(() => detectVoiceCapabilities(), []);

  const pushToast = useCallback((message: string, tone: ToastItem['tone'] = 'lime') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  // Apply theme class to document root
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [settings.theme]);

  const refreshOllamaStatus = useCallback(async (baseUrl?: string) => {
    setIsRetryingOllama(true);
    try {
      const status = await novairApi.getOllamaStatus(baseUrl);
      setOllamaStatus(status);
      if (status.connected) {
        setBannerError(null);
      }
    } catch {
      // Ignore transient network failure
    } finally {
      setIsRetryingOllama(false);
    }
  }, []);

  const refreshLists = useCallback(async () => {
    const [convs, projs, hist] = await Promise.all([
      novairApi.listConversations(),
      novairApi.listProjects(),
      novairApi.listToolHistory(20),
    ]);
    setConversations(convs);
    setProjects(projs);
    setRecentExecutions(hist);
    return { convs, projs };
  }, []);

  const loadConversation = useCallback(async (id: string) => {
    const data = await novairApi.getConversation(id);
    setActiveConversationId(data.conversation.id);
    setMessages(data.messages);
    setModelMode(data.conversation.modelMode);
    setCurrentTask(data.tasks[0] ?? null);
    if (data.conversation.projectId) {
      setActiveProjectId(data.conversation.projectId);
    }
  }, []);

  // Initial bootstrap
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [loadedSettings, listRes] = await Promise.all([novairApi.getSettings(), refreshLists()]);
        if (!mounted) return;
        setSettings(loadedSettings);
        setModelMode(loadedSettings.defaultModelMode);
        await refreshOllamaStatus(loadedSettings.ollamaBaseUrl);

        if (loadedSettings.launchOpenLastChat && listRes.convs.length > 0) {
          await loadConversation(listRes.convs[0].id);
        }
      } catch (err) {
        if (mounted) {
          setBannerError(err instanceof Error ? err.message : 'Failed to initialize NOVAIR workspace');
        }
      }
    })();
    return () => {
      mounted = false;
    };
  }, [loadConversation, refreshLists, refreshOllamaStatus]);

  // Subscribe to NOVAIR Local Agent status & probe 127.0.0.1:47719 cleanly
  useEffect(() => {
    const unsub = localAgentClient.subscribeStatus(setLocalAgentStatus);
    void localAgentClient.refreshStatus();
    return () => {
      unsub();
    };
  }, []);

  // Cmd+K shortcut for search & Cmd+J shortcut for Workspace Studio
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        setStudioOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  // Auto-scroll on message updates
  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: isStreaming ? 'auto' : 'smooth' });
  }, [messages, isStreaming]);

  const handleNewChat = useCallback(() => {
    stopSpeaking();
    setSpeakingMessageId(null);
    setActiveConversationId(null);
    setMessages([]);
    setCurrentTask(null);
    setAttachments([]);
    setBannerError(null);
  }, []);

  const handleAttachFiles = useCallback(async (fileList: FileList | File[]) => {
    setIsUploadingAttachment(true);
    setBannerError(null);
    try {
      const uploaded: AttachmentItem[] = [];
      for (const file of Array.from(fileList)) {
        const buffer = await file.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        let binary = '';
        for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
        const base64Content = btoa(binary);

        const parsed = await novairApi.parseAttachment({
          name: file.name,
          mimeType: file.type || 'text/plain',
          base64Content,
        });
        uploaded.push(parsed);
      }
      setAttachments((prev) => [...prev, ...uploaded]);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Failed to process attached file');
    } finally {
      setIsUploadingAttachment(false);
    }
  }, []);

  const dispatchChat = useCallback(
    async (opts: {
      prompt: string;
      action?: 'send' | 'regenerate' | 'edit' | 'continue';
      targetMessageId?: string;
      overrideMode?: ModelMode;
      overridePreferredModel?: string | null;
      overrideAgentMode?: boolean;
      explicitAttachments?: AttachmentItem[];
    }) => {
      if (streamAbortRef.current) {
        return;
      }

      const cleanPrompt = opts.prompt.trim();
      const atts = opts.explicitAttachments ?? attachments;
      if (!cleanPrompt && atts.length === 0 && opts.action !== 'regenerate' && opts.action !== 'continue') {
        return;
      }

      stopSpeaking();
      setSpeakingMessageId(null);
      setBannerError(null);
      setSwitchingNotice(null);

      const usedMode = opts.overrideMode ?? modelMode;
      const usedPreferred = opts.overridePreferredModel !== undefined ? opts.overridePreferredModel : preferredModel;
      const usedAgent = opts.overrideAgentMode ?? agentMode;

      if (usedAgent) {
        setActivityOpen(true);
      }

      const clientRequestId =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `req-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const tempUserId = `temp-user-${Date.now()}`;
      const tempAssistantId = `temp-asst-${Date.now()}`;

      if (!opts.action || opts.action === 'send') {
        const optimisticUser: Message = {
          id: tempUserId,
          conversationId: activeConversationId || 'pending',
          role: 'user',
          content: cleanPrompt,
          modelUsed: null,
          attachments: atts,
          toolCalls: [],
          status: 'complete',
          createdAt: new Date().toISOString(),
        };
        const optimisticAssistant: Message = {
          id: tempAssistantId,
          conversationId: activeConversationId || 'pending',
          role: 'assistant',
          content: '',
          modelUsed: usedPreferred || null,
          attachments: [],
          toolCalls: [],
          status: 'streaming',
          createdAt: new Date().toISOString(),
        };
        setMessages((prev) => [...prev, optimisticUser, optimisticAssistant]);
        setComposerText('');
        setAttachments([]);
      } else if (opts.action === 'regenerate' && opts.targetMessageId) {
        setMessages((prev) => {
          const idx = prev.findIndex((m) => m.id === opts.targetMessageId);
          const trimmed = idx >= 0 ? prev.slice(0, idx) : prev;
          return [
            ...trimmed,
            {
              id: tempAssistantId,
              conversationId: activeConversationId || 'pending',
              role: 'assistant',
              content: '',
              modelUsed: usedPreferred || null,
              attachments: [],
              toolCalls: [],
              status: 'streaming',
              createdAt: new Date().toISOString(),
            },
          ];
        });
      } else if (opts.action === 'edit' && opts.targetMessageId) {
        setMessages((prev) => {
          const idx = prev.findIndex((m) => m.id === opts.targetMessageId);
          const sliced = idx >= 0 ? prev.slice(0, idx + 1) : prev;
          return sliced.map((m, i) => (i === idx ? { ...m, content: cleanPrompt } : m)).concat({
            id: tempAssistantId,
            conversationId: activeConversationId || 'pending',
            role: 'assistant',
            content: '',
            modelUsed: usedPreferred || null,
            attachments: [],
            toolCalls: [],
            status: 'streaming',
            createdAt: new Date().toISOString(),
          });
        });
      } else if (opts.action === 'continue' && opts.targetMessageId) {
        setMessages((prev) =>
          prev.map((m) => (m.id === opts.targetMessageId ? { ...m, status: 'streaming' } : m)),
        );
      }

      const abort = new AbortController();
      streamAbortRef.current = abort;
      setIsStreaming(true);

      let resolvedConvId = activeConversationId;
      let resolvedAssistantId = opts.targetMessageId || tempAssistantId;

      const markAssistantError = (messageText: string, errorCode?: Message['errorCode']) => {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === tempAssistantId || m.id === resolvedAssistantId || m.status === 'streaming'
              ? {
                  ...m,
                  status: 'error',
                  errorCode: errorCode ?? null,
                  errorMessage: messageText,
                }
              : m,
          ),
        );
      };

      try {
        await streamChat(
          {
            conversationId: activeConversationId,
            prompt: cleanPrompt,
            modelMode: usedMode,
            preferredModel: usedPreferred,
            clientRequestId,
            attachments: atts,
            agentMode: usedAgent,
            localAgentConnected: localAgentClient.isPaired(),
            action: opts.action ?? 'send',
            targetMessageId: opts.targetMessageId,
            projectId: activeProjectId,
          },
          {
            onMeta: (meta) => {
              setActiveStreamId(meta.streamId);
              resolvedConvId = meta.conversation.id;
              setActiveConversationId(meta.conversation.id);
              if (meta.routing) {
                setActiveModel(meta.routing.modelId);
              }
              if (meta.switchingFrom && meta.switchingFrom.length > 0 && meta.routing) {
                setSwitchingNotice(`Switching from ${meta.switchingFrom.join(', ')} to ${meta.routing.modelId}...`);
              }
            },
            onModelSwitch: (info) => {
              setSwitchingNotice(`Unloaded ${info.unloaded.join(', ')} · Loaded ${info.loaded}`);
            },
            onThinking: (info) => {
              if (info.assistantMessageId) resolvedAssistantId = info.assistantMessageId;
              if (info.model) setActiveModel(info.model);
              setSwitchingNotice((prev) => prev || `${info.model || 'Model'} reasoning...`);
            },
            onToken: (data) => {
              resolvedAssistantId = data.assistantMessageId;
              setSwitchingNotice(null);
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === tempAssistantId || m.id === opts.targetMessageId || m.id === data.assistantMessageId
                    ? { ...m, id: data.assistantMessageId, content: data.fullText, status: 'streaming' }
                    : m,
                ),
              );
            },
            onTask: (task) => {
              setCurrentTask(task);
            },
            onApprovalRequired: (approval) => {
              setPendingApproval(approval);
            },
            onLocalToolRequest: async (bridgeReq) => {
              const currentAgent = localAgentClient.getStatus();
              if (!currentAgent.permissions[bridgeReq.permissionKey]) {
                await novairApi
                  .submitLocalToolResult(bridgeReq.invocationId, {
                    ok: false,
                    error: `Permission "${bridgeReq.permissionKey}" is disabled in NOVAIR Local Agent. Enable it in Activity -> Local Agent.`,
                    durationMs: 0,
                    approvalStatus: 'denied',
                  })
                  .catch(() => {});
                return;
              }

              const needsConfirm =
                bridgeReq.requiresApproval || settings.permissionPosture === 'strict';
              if (!needsConfirm && settings.permissionPosture !== 'strict') {
                const execRes = await localAgentClient.executeLocalTool(bridgeReq, 'auto_approved');
                await novairApi.submitLocalToolResult(bridgeReq.invocationId, execRes).catch(() => {});
                return;
              }

              const diffPreview = await localAgentClient.previewDiffIfApplicable(bridgeReq);
              const cmdName = typeof bridgeReq.arguments.command === 'string' ? bridgeReq.arguments.command : null;
              const cmdArgs = Array.isArray(bridgeReq.arguments.args)
                ? bridgeReq.arguments.args.map(String).join(' ')
                : '';
              setPendingLocalApproval({
                bridgeReq,
                approval: {
                  approvalId: bridgeReq.invocationId,
                  toolId: bridgeReq.toolId,
                  toolName: bridgeReq.toolName,
                  category: bridgeReq.category,
                  permissionLevel: 'execute',
                  description: bridgeReq.riskSummary,
                  arguments: bridgeReq.arguments,
                  riskSummary: bridgeReq.riskSummary,
                  commandLine: cmdName ? `${cmdName} ${cmdArgs}`.trim() : undefined,
                  reason: bridgeReq.reason,
                  cwd:
                    typeof bridgeReq.arguments.cwd === 'string'
                      ? bridgeReq.arguments.cwd
                      : bridgeReq.workspacePath,
                  diffPreview,
                  isLocalAgentTool: true,
                  permissionKey: bridgeReq.permissionKey,
                },
              });
            },
            onToolStart: (data) => {
              setActiveToolName(data.toolId);
            },
            onToolResult: (record) => {
              setActiveToolName(null);
              setMessages((prev) =>
                prev.map((m) =>
                  m.status === 'streaming'
                    ? { ...m, toolCalls: [...m.toolCalls.filter((t) => t.id !== record.id), record] }
                    : m,
                ),
              );
            },
            onMemorySaved: (saved) => {
              pushToast(
                saved.deduplicated
                  ? language === 'ar'
                    ? 'الذاكرة محفوظة مسبقاً'
                    : 'Memory already stored'
                  : language === 'ar'
                    ? 'تم الحفظ في الذاكرة طويلة المدى'
                    : 'Saved to long-term memory',
                'pink',
              );
            },
            onDone: async (data) => {
              setSwitchingNotice(null);
              if (data.conversation) {
                resolvedConvId = data.conversation.id;
              }
              if (resolvedConvId) {
                try {
                  const full = await novairApi.getConversation(resolvedConvId);
                  setMessages(full.messages);
                  setCurrentTask(full.tasks[0] ?? null);
                } catch {
                  setMessages((prev) =>
                    prev.map((m) =>
                      m.id === tempAssistantId || m.id === data.message.id || m.status === 'streaming'
                        ? data.message
                        : m,
                    ),
                  );
                }
              }
              await refreshLists().catch(() => {});
              await refreshOllamaStatus().catch(() => {});
              if (settings.voiceOutputEnabled && data.message?.content) {
                setSpeakingMessageId(data.message.id);
                speakText(data.message.content, {
                  rate: settings.voiceRate,
                  voiceName: settings.voiceName,
                  language: settings.language,
                  onEnd: () => setSpeakingMessageId(null),
                });
              }
            },
            onError: async (err) => {
              setSwitchingNotice(null);
              if (err.assistantMessageId) resolvedAssistantId = err.assistantMessageId;
              const errDetail = err.detail || err.message;
              if (err.errorCode !== 'CLOUD_PREVIEW_NO_LOCAL_OLLAMA') {
                setBannerError(errDetail);
              }
              if (resolvedConvId) {
                try {
                  const full = await novairApi.getConversation(resolvedConvId);
                  setMessages(full.messages);
                } catch {
                  markAssistantError(errDetail, err.errorCode ?? null);
                }
              } else {
                markAssistantError(errDetail, err.errorCode ?? null);
              }
              await refreshLists().catch(() => {});
            },
          },
          abort.signal,
        );
      } catch (err) {
        if (!(err instanceof Error && err.name === 'AbortError')) {
          const errMsg = err instanceof Error ? err.message : 'Streaming failed';
          setBannerError(errMsg);
          markAssistantError(errMsg, 'SERVER_ERROR');
        }
      } finally {
        setIsStreaming(false);
        setActiveStreamId(null);
        setActiveToolName(null);
        setSwitchingNotice(null);
        streamAbortRef.current = null;
      }
    },
    [
      activeConversationId,
      activeProjectId,
      agentMode,
      attachments,
      modelMode,
      preferredModel,
      pushToast,
      refreshLists,
      refreshOllamaStatus,
      settings.voiceName,
      settings.voiceOutputEnabled,
      settings.voiceRate,
    ],
  );

  const handleStopStreaming = useCallback(async () => {
    if (activeStreamId) {
      await novairApi.stopStream(activeStreamId).catch(() => {});
    }
    streamAbortRef.current?.abort();
    setIsStreaming(false);
    setPendingApproval(null);
    if (activeConversationId) {
      const full = await novairApi.getConversation(activeConversationId).catch(() => null);
      if (full) setMessages(full.messages);
    }
  }, [activeConversationId, activeStreamId]);

  const handleRetryTool = useCallback(
    async (messageId: string, toolCallId: string, userConfirmed = false) => {
      try {
        const res = await novairApi.retryTool({
          conversationId: activeConversationId,
          messageId,
          toolCallId,
          userConfirmed,
        });
        if (res.requiresApproval) {
          const targetMsg = messages.find((m) => m.id === messageId);
          const tc = targetMsg?.toolCalls.find((t) => t.id === toolCallId);
          if (tc) {
            setPendingToolRetry({
              messageId,
              toolCallId,
              approval: {
                approvalId: `retry-${toolCallId}`,
                toolId: tc.toolId,
                toolName: tc.toolId,
                category: 'system',
                permissionLevel: 'execute',
                description: 'Approve retrying this previously blocked or failed tool action.',
                arguments: tc.arguments,
                riskSummary: res.riskSummary || `Retry tool "${tc.toolId}"`,
              },
            });
          }
          return;
        }
        if (res.message) {
          setMessages((prev) => prev.map((m) => (m.id === messageId ? res.message! : m)));
        }
        await refreshLists().catch(() => {});
        pushToast(res.ok ? 'Tool retried successfully' : 'Tool retry returned an error', res.ok ? 'lime' : 'pink');
      } catch (err) {
        setBannerError(err instanceof Error ? err.message : 'Unable to retry tool');
      }
    },
    [activeConversationId, messages, pushToast, refreshLists],
  );

  const handleToggleVoiceInput = useCallback(() => {
    if (isRecording) {
      recognizerRef.current?.stop();
      setIsRecording(false);
      return;
    }

    const baseText = composerText;
    const recognizer = createVoiceRecognizer({
      onTranscript: (transcript) => {
        setComposerText(baseText ? `${baseText} ${transcript}` : transcript);
      },
      onError: (msg) => {
        setBannerError(msg);
        setIsRecording(false);
      },
      onEnd: () => {
        setIsRecording(false);
      },
    });

    if (!recognizer) {
      setBannerError('Speech recognition is unavailable in this browser environment.');
      return;
    }

    recognizerRef.current = recognizer;
    recognizer.start();
    setIsRecording(true);
  }, [composerText, isRecording]);

  const handleSpeakToggle = useCallback(
    (msg: Message) => {
      if (speakingMessageId === msg.id) {
        stopSpeaking();
        setSpeakingMessageId(null);
        return;
      }
      setSpeakingMessageId(msg.id);
      speakText(msg.content, {
        rate: settings.voiceRate,
        voiceName: settings.voiceName,
        language: settings.language,
        onEnd: () => setSpeakingMessageId(null),
      });
    },
    [settings.language, settings.voiceName, settings.voiceRate, speakingMessageId],
  );

  const handleSuggestionPick = (item: SuggestedPromptItem) => {
    setModelMode(item.mode);
    setPreferredModel(null);
    setAgentMode(item.agentMode);
    if (item.sendImmediately) {
      void dispatchChat({
        prompt: item.prompt,
        overrideMode: item.mode,
        overridePreferredModel: null,
        overrideAgentMode: item.agentMode,
      });
    } else {
      setComposerText(item.prompt);
    }
  };

  const activeConversation = conversations.find((c) => c.id === activeConversationId) ?? null;
  const activeProject = projects.find((p) => p.id === activeProjectId) ?? null;

  const lastAssistantId = useMemo(() => {
    const rev = [...messages].reverse().find((m) => m.role === 'assistant');
    return rev?.id ?? null;
  }, [messages]);

  const activeApprovalModal = pendingToolRetry
    ? pendingToolRetry.approval
    : pendingLocalApproval
      ? pendingLocalApproval.approval
      : pendingApproval;

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[var(--novair-bg)] text-[var(--novair-text)]">
      {/* Responsive Left Sidebar */}
      <Sidebar
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        conversations={conversations}
        activeConversationId={activeConversationId}
        projects={projects}
        activeProjectId={activeProjectId}
        savedOnly={savedOnly}
        onToggleSavedOnly={() => setSavedOnly((s) => !s)}
        onSelectProject={(pid) => {
          setActiveProjectId(pid);
          setActiveConversationId(null);
          setMessages([]);
        }}
        onOpenProjectsModal={() => setProjectsModalOpen(true)}
        onNewChat={handleNewChat}
        onSelectConversation={(id) => void loadConversation(id)}
        onRenameConversation={async (id, title) => {
          await novairApi.updateConversation(id, { title });
          await refreshLists();
          pushToast(language === 'ar' ? 'تمت إعادة تسمية المحادثة' : 'Conversation renamed', 'neutral');
        }}
        onToggleSaveConversation={async (id, saved) => {
          await novairApi.updateConversation(id, { saved });
          await refreshLists();
          pushToast(
            saved
              ? language === 'ar'
                ? 'تم حفظ المحادثة'
                : 'Conversation saved'
              : language === 'ar'
                ? 'تمت الإزالة من المحفوظات'
                : 'Removed from saved',
            'neutral',
          );
        }}
        onDeleteConversation={async (id) => {
          await novairApi.deleteConversation(id);
          if (activeConversationId === id) handleNewChat();
          await refreshLists();
          pushToast(language === 'ar' ? 'تم حذف المحادثة' : 'Conversation deleted', 'neutral');
        }}
        onOpenSearch={() => setSearchOpen(true)}
        onOpenSettings={() => openSettingsAt('general')}
      />

      {/* Main Platform Surface */}
      <main className="flex min-w-0 flex-1 flex-col">
        {/* 3-Zone Top Navigation Bar */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-[var(--novair-border-subtle)] bg-[var(--novair-bg)]/95 px-4 backdrop-blur-sm">
          {/* Start Zone: Sidebar Toggle + Brand / Active Title */}
          <div className="flex min-w-0 items-center gap-2.5">
            {!sidebarOpen && (
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                title={t.nav.openSidebar}
                className="rounded-lg p-1.5 text-[var(--novair-text-secondary)] hover:bg-[var(--novair-hover)] hover:text-[var(--novair-text)]"
              >
                <PanelLeftOpen className="h-4 w-4 rtl:rotate-180" />
              </button>
            )}

            <button
              type="button"
              onClick={handleNewChat}
              className="flex min-w-0 items-center gap-2 text-start hover:opacity-90"
            >
              {!sidebarOpen && <NovairMark size={20} className="shrink-0" />}
              <span className="truncate font-display text-sm font-semibold tracking-tight text-[var(--novair-text)]">
                {activeConversation?.title || (activeProject ? activeProject.name : t.common.brand)}
              </span>
            </button>
          </div>

          {/* Center Zone: Navigation Links */}
          <nav className="hidden md:flex items-center gap-5 text-xs font-medium text-[var(--novair-text-secondary)]">
            <button
              type="button"
              onClick={handleNewChat}
              className={`whitespace-nowrap shrink-0 transition-colors ${
                messages.length === 0 ? 'text-[var(--novair-accent)]' : 'hover:text-[var(--novair-text)]'
              }`}
            >
              {t.nav.workspace}
            </button>
            <button
              type="button"
              onClick={() => {
                setStudioOpen((prev) => !prev);
                setActivityOpen(false);
              }}
              title={t.nav.toggleStudioTitle}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                studioOpen ? 'text-[var(--novair-accent)]' : 'hover:text-[var(--novair-accent)]'
              }`}
            >
              <Code2 className="h-3.5 w-3.5" />
              <span>{t.nav.studio}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (messages.length === 0) {
                  document.getElementById('novair-models-section')?.scrollIntoView({ behavior: 'smooth' });
                } else {
                  openSettingsAt('models');
                }
              }}
              className="whitespace-nowrap shrink-0 transition-colors hover:text-[var(--novair-text)]"
            >
              {t.nav.models}
            </button>
            <button
              type="button"
              onClick={() => setMemoryModalOpen(true)}
              className="whitespace-nowrap shrink-0 transition-colors hover:text-[var(--novair-accent)]"
            >
              {t.nav.memory}
            </button>
            <button
              type="button"
              onClick={() => setToolsModalOpen(true)}
              className="whitespace-nowrap shrink-0 transition-colors hover:text-[var(--novair-pink)]"
            >
              {t.nav.tools}
            </button>
          </nav>

          {/* End Zone: Connection Status, Language, Studio/Activity & Primary CTA */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void refreshOllamaStatus()}
              disabled={isRetryingOllama}
              title={t.nav.retryOllamaTitle}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-[var(--novair-border-subtle)] bg-[var(--novair-surface)] px-2.5 py-1.5 text-xs text-[var(--novair-text-secondary)] hover:bg-[var(--novair-hover)] disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <span
                className={
                  ollamaStatus?.connected
                    ? 'text-[var(--novair-accent)]'
                    : ollamaStatus?.errorCode === 'CLOUD_PREVIEW_NO_LOCAL_OLLAMA'
                      ? 'text-[var(--novair-text-secondary)]'
                      : 'text-[var(--novair-pink)]'
                }
              >
                {ollamaStatus?.connected
                  ? t.nav.ollamaReady
                  : ollamaStatus?.errorCode === 'CLOUD_PREVIEW_NO_LOCAL_OLLAMA'
                    ? t.nav.cloudPreview
                    : ollamaStatus?.statusLabel || t.nav.checkingOllama}
              </span>
              {activeModel && ollamaStatus?.connected && (
                <>
                  <span aria-hidden="true">·</span>
                  <span dir="ltr" className="ltr-isolate font-mono text-[11px] text-[var(--novair-text)]">
                    {activeModel}
                  </span>
                </>
              )}
              <RefreshCw className={`h-3 w-3 opacity-70 ${isRetryingOllama ? 'animate-spin' : ''}`} />
            </button>

            <button
              type="button"
              onClick={() => {
                setActivityOpen(true);
                setStudioOpen(false);
              }}
              title={t.nav.localAgentStatusTitle}
              className="hidden lg:inline-flex items-center gap-1.5 rounded-xl border border-[var(--novair-border-subtle)] bg-[var(--novair-surface)] px-2.5 py-1.5 text-xs text-[var(--novair-text-secondary)] hover:bg-[var(--novair-hover)] whitespace-nowrap shrink-0"
            >
              <Laptop
                className={`h-3.5 w-3.5 ${
                  localAgentStatus.connected && localAgentStatus.authenticated
                    ? 'text-emerald-400'
                    : 'text-[var(--novair-text-muted)]'
                }`}
              />
              <span>
                {localAgentStatus.connected && localAgentStatus.authenticated ? t.nav.agentLinked : t.nav.agentOffline}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                const nextLang = language === 'ar' ? 'en' : 'ar';
                void novairApi
                  .updateSettings({ language: nextLang })
                  .then((updated) => setSettings(updated))
                  .catch(() => setSettings((prev) => ({ ...prev, language: nextLang })));
              }}
              title={t.settings.languageLabel}
              className="inline-flex items-center gap-1 rounded-xl border border-[var(--novair-border-subtle)] bg-[var(--novair-surface)] px-2 py-1.5 text-xs font-medium text-[var(--novair-text-secondary)] hover:bg-[var(--novair-hover)] hover:text-[var(--novair-text)] whitespace-nowrap shrink-0"
            >
              <Languages className="h-3.5 w-3.5" />
              <span>{language === 'ar' ? 'EN' : 'ع'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setStudioOpen((o) => !o);
                setActivityOpen(false);
              }}
              title={t.nav.toggleStudioTitle}
              className={`inline-flex md:hidden items-center gap-1 rounded-xl px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                studioOpen
                  ? 'bg-[var(--novair-hover)] text-[var(--novair-accent)]'
                  : 'text-[var(--novair-text-secondary)] hover:bg-[var(--novair-hover)]'
              }`}
            >
              <Code2 className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => {
                setActivityOpen((o) => !o);
                setStudioOpen(false);
              }}
              title={t.nav.toggleActivityTitle}
              className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                activityOpen
                  ? 'bg-[var(--novair-hover)] text-[var(--novair-text)]'
                  : 'text-[var(--novair-text-secondary)] hover:bg-[var(--novair-hover)] hover:text-[var(--novair-text)]'
              }`}
            >
              <Activity className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">{t.nav.activity}</span>
            </button>

            <button
              type="button"
              onClick={handleNewChat}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--novair-accent-strong)] px-3 py-1.5 text-xs font-semibold text-[var(--novair-accent-fg)] transition-opacity hover:opacity-90 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{t.nav.newChat}</span>
            </button>
          </div>
        </header>

        {/* Cloud Preview Informational Bar (non-error) when inside active thread */}
        {messages.length > 0 && !previewNoticeDismissed && ollamaStatus?.errorCode === 'CLOUD_PREVIEW_NO_LOCAL_OLLAMA' && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--novair-border-subtle)] bg-[var(--novair-surface)] px-4 py-2 text-xs text-[var(--novair-text-secondary)]">
            <div className="flex items-center gap-2 min-w-0">
              <Info className="h-3.5 w-3.5 shrink-0 text-[var(--novair-pink)]" />
              <span className="truncate">{t.banners.cloudPreviewBar}</span>
            </div>
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => void refreshOllamaStatus()}
                disabled={isRetryingOllama}
                className="font-medium text-[var(--novair-accent)] hover:underline disabled:opacity-50"
              >
                {isRetryingOllama ? t.home.checking : t.home.retryConnection}
              </button>
              <button
                type="button"
                onClick={() => setPreviewNoticeDismissed(true)}
                className="text-[var(--novair-text-muted)] hover:text-[var(--novair-text)]"
              >
                {t.common.dismiss}
              </button>
            </div>
          </div>
        )}

        {/* Local Diagnostic Error Notice Banner */}
        {bannerError && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-500/25 bg-amber-500/10 px-4 py-2 text-xs text-amber-100">
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="h-4 w-4 shrink-0 text-amber-400" />
              <span className="truncate">{bannerError}</span>
            </div>
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => void refreshOllamaStatus()}
                disabled={isRetryingOllama}
                className="font-medium text-amber-200 underline hover:text-white"
              >
                {isRetryingOllama ? t.home.checking : t.home.retryConnection}
              </button>
              <button
                type="button"
                onClick={() => openSettingsAt('models')}
                className="underline hover:text-white"
              >
                {t.messages.modelSettings}
              </button>
              <button type="button" onClick={() => setBannerError(null)} className="text-amber-300 hover:text-white">
                {t.common.dismiss}
              </button>
            </div>
          </div>
        )}

        {/* Homepage (Zero State) vs Active Conversation Stream */}
        {messages.length === 0 ? (
          <HomeExperience
            composerSlot={
              <Composer
                centered
                value={composerText}
                onChange={setComposerText}
                onSend={() => void dispatchChat({ prompt: composerText })}
                onStop={() => void handleStopStreaming()}
                isStreaming={isStreaming}
                modelMode={modelMode}
                onModelModeChange={setModelMode}
                preferredModel={preferredModel}
                onPreferredModelChange={setPreferredModel}
                agentMode={agentMode}
                onToggleAgentMode={() => setAgentMode((a) => !a)}
                attachments={attachments}
                onAttachFiles={handleAttachFiles}
                onRemoveAttachment={(id) => setAttachments((prev) => prev.filter((a) => a.id !== id))}
                isUploadingAttachment={isUploadingAttachment}
                isRecording={isRecording}
                onToggleVoiceInput={handleToggleVoiceInput}
                voiceSupported={voiceCaps.sttSupported}
                ollamaStatus={ollamaStatus}
              />
            }
            activeProject={activeProject}
            ollamaStatus={ollamaStatus}
            isRetryingOllama={isRetryingOllama}
            modelMode={modelMode}
            preferredModel={preferredModel}
            onSelectRouting={(mode, pref) => {
              setModelMode(mode);
              setPreferredModel(pref);
              pushToast(pref ? `Model selected: ${pref}` : `Routing mode: ${mode}`, 'lime');
            }}
            onRetryConnection={() => void refreshOllamaStatus()}
            onPickSuggestion={handleSuggestionPick}
            onOpenMemory={() => setMemoryModalOpen(true)}
            onOpenTools={() => setToolsModalOpen(true)}
            onOpenProjects={() => setProjectsModalOpen(true)}
            onOpenSettings={() => openSettingsAt('general')}
            onScrollToTop={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          />
        ) : (
          <>
            <div className="flex-1 overflow-y-auto px-4 py-6">
              <div className={`mx-auto max-w-[840px] ${settings.compactMode ? 'space-y-1' : 'space-y-3'}`}>
                {messages.map((msg) => (
                  <MessageBubble
                    key={msg.id}
                    message={msg}
                    isLastAssistant={msg.id === lastAssistantId}
                    isSpeaking={speakingMessageId === msg.id}
                    onCopy={(text) => {
                      void navigator.clipboard?.writeText(text);
                      pushToast(t.common.copied, 'neutral');
                    }}
                    onRegenerate={(id) =>
                      void dispatchChat({ prompt: '', action: 'regenerate', targetMessageId: id })
                    }
                    onContinue={(id) =>
                      void dispatchChat({ prompt: '', action: 'continue', targetMessageId: id })
                    }
                    onEditSave={(id, newContent) =>
                      void dispatchChat({ prompt: newContent, action: 'edit', targetMessageId: id })
                    }
                    onSpeakToggle={handleSpeakToggle}
                    onRetryTool={(msgId, toolId) => handleRetryTool(msgId, toolId)}
                    onStopProcess={async (pid) => {
                      await localAgentClient.stopProcess(pid);
                      pushToast(language === 'ar' ? 'تم إيقاف العملية المحلية' : 'Stopped local process', 'neutral');
                    }}
                    onRetryConnection={() => void refreshOllamaStatus()}
                    onOpenSettings={() => openSettingsAt('models')}
                  />
                ))}
                <div ref={threadEndRef} />
              </div>
            </div>

            <div className="shrink-0 px-4 pb-4 pt-2">
              <Composer
                value={composerText}
                onChange={setComposerText}
                onSend={() => void dispatchChat({ prompt: composerText })}
                onStop={() => void handleStopStreaming()}
                isStreaming={isStreaming}
                modelMode={modelMode}
                onModelModeChange={setModelMode}
                preferredModel={preferredModel}
                onPreferredModelChange={setPreferredModel}
                agentMode={agentMode}
                onToggleAgentMode={() => setAgentMode((a) => !a)}
                attachments={attachments}
                onAttachFiles={handleAttachFiles}
                onRemoveAttachment={(id) => setAttachments((prev) => prev.filter((a) => a.id !== id))}
                isUploadingAttachment={isUploadingAttachment}
                isRecording={isRecording}
                onToggleVoiceInput={handleToggleVoiceInput}
                voiceSupported={voiceCaps.sttSupported}
                ollamaStatus={ollamaStatus}
              />
            </div>
          </>
        )}
      </main>

      {/* Collapsible Right Activity Panel */}
      <ActivityPanel
        open={activityOpen}
        onClose={() => setActivityOpen(false)}
        ollamaStatus={ollamaStatus}
        isRetryingOllama={isRetryingOllama}
        onRetryConnection={() => void refreshOllamaStatus()}
        activeModel={activeModel}
        switchingNotice={switchingNotice}
        agentMode={agentMode}
        currentTask={currentTask}
        activeToolName={activeToolName}
        recentExecutions={recentExecutions}
        localAgentStatus={localAgentStatus}
        onPairLocalAgent={async (code, url) => {
          await localAgentClient.pair(code, url);
          pushToast(language === 'ar' ? 'تم اقتران وكيل NOVAIR المحلي' : 'NOVAIR Local Agent paired', 'lime');
        }}
        onDisconnectLocalAgent={() => {
          localAgentClient.disconnect();
          pushToast(language === 'ar' ? 'تم قطع الاتصال بالوكيل المحلي' : 'Disconnected Local Agent', 'neutral');
        }}
        onRefreshLocalAgent={async () => {
          await localAgentClient.refreshStatus();
        }}
        onToggleLocalPermission={async (key: AgentPermissionKey, value: boolean) => {
          await localAgentClient.updatePermissions({ [key]: value });
          pushToast(
            `${t.activity.permissions[key].label}: ${value ? t.common.enabled : t.common.disabled}`,
            'neutral',
          );
        }}
        onAddLocalWorkspace={async (dirPath: string) => {
          await localAgentClient.addWorkspace(dirPath);
          pushToast(
            language === 'ar' ? 'تمت إضافة مجلد العمل المصرح به' : 'Added permitted workspace directory',
            'lime',
          );
        }}
        onRemoveLocalWorkspace={async (dirPath: string) => {
          await localAgentClient.removeWorkspace(dirPath);
          pushToast(
            language === 'ar' ? 'تمت إزالة مجلد العمل المصرح به' : 'Removed permitted workspace directory',
            'neutral',
          );
        }}
        onStopLocalProcess={async (pid: string) => {
          await localAgentClient.stopProcess(pid);
          pushToast(language === 'ar' ? 'تم إيقاف العملية' : 'Process stopped', 'neutral');
        }}
        onControlLocalAgentProcess={
          ollamaStatus?.environment === 'local_dev'
            ? async (action) => {
                const res = await novairApi.controlLocalAgent(action);
                if (action === 'stop') {
                  localAgentClient.disconnect();
                  pushToast(
                    language === 'ar' ? 'تم إيقاف خدمة الوكيل المحلي' : 'Local Agent service stopped',
                    'neutral',
                  );
                }
                return res.pairingCode;
              }
            : undefined
        }
      />

      {/* Full Development Workspace Studio (Files, Preview, Terminal, Browser, Activity) */}
      <WorkspaceStudio
        open={studioOpen}
        onClose={() => setStudioOpen(false)}
        activeTab={studioTab}
        onTabChange={setStudioTab}
        ollamaStatus={ollamaStatus}
        isRetryingOllama={isRetryingOllama}
        onRetryConnection={() => void refreshOllamaStatus()}
        activeModel={activeModel}
        switchingNotice={switchingNotice}
        agentMode={agentMode}
        currentTask={currentTask}
        activeToolName={activeToolName}
        recentExecutions={recentExecutions}
        localAgentStatus={localAgentStatus}
        activeProjectWorkspacePath={activeProject?.workspacePath ?? null}
        onPairLocalAgent={async (code, url) => {
          await localAgentClient.pair(code, url);
          pushToast(language === 'ar' ? 'تم اقتران وكيل NOVAIR المحلي' : 'NOVAIR Local Agent paired', 'lime');
        }}
        onDisconnectLocalAgent={() => {
          localAgentClient.disconnect();
          pushToast(language === 'ar' ? 'تم قطع الاتصال بالوكيل المحلي' : 'Disconnected Local Agent', 'neutral');
        }}
        onRefreshLocalAgent={async () => {
          await localAgentClient.refreshStatus();
        }}
        onToggleLocalPermission={async (key: AgentPermissionKey, value: boolean) => {
          await localAgentClient.updatePermissions({ [key]: value });
          pushToast(
            `${t.activity.permissions[key].label}: ${value ? t.common.enabled : t.common.disabled}`,
            'neutral',
          );
        }}
        onAddLocalWorkspace={async (dirPath: string) => {
          await localAgentClient.addWorkspace(dirPath);
          pushToast(
            language === 'ar' ? 'تمت إضافة مجلد العمل المصرح به' : 'Added permitted workspace directory',
            'lime',
          );
        }}
        onRemoveLocalWorkspace={async (dirPath: string) => {
          await localAgentClient.removeWorkspace(dirPath);
          pushToast(
            language === 'ar' ? 'تمت إزالة مجلد العمل المصرح به' : 'Removed permitted workspace directory',
            'neutral',
          );
        }}
        onStopLocalProcess={async (pid: string) => {
          await localAgentClient.stopProcess(pid);
          pushToast(language === 'ar' ? 'تم إيقاف العملية' : 'Process stopped', 'neutral');
        }}
        onControlLocalAgentProcess={
          ollamaStatus?.environment === 'local_dev'
            ? async (action) => {
                const res = await novairApi.controlLocalAgent(action);
                if (action === 'stop') {
                  localAgentClient.disconnect();
                  pushToast(
                    language === 'ar' ? 'تم إيقاف خدمة الوكيل المحلي' : 'Local Agent service stopped',
                    'neutral',
                  );
                }
                return res.pairingCode;
              }
            : undefined
        }
        onAnalyzeErrorInChat={(errorText) => {
          const promptPrefix =
            language === 'ar'
              ? 'حلّل هذه الأخطاء من الطرفية أو المعاينة واشرح السبب الجذري مع خطوات الإصلاح:\n\n'
              : 'Analyze these terminal/preview errors, explain the root cause, and provide exact fixes:\n\n';
          setComposerText(`${promptPrefix}\`\`\`\n${errorText}\n\`\`\``);
          setAgentMode(true);
          setModelMode('coding');
          setStudioOpen(false);
        }}
        onToast={pushToast}
      />

      {/* Modals */}
      <ApprovalDialog
        approval={activeApprovalModal}
        onDecision={async (approvalId, approved) => {
          if (pendingToolRetry && approvalId === pendingToolRetry.approval.approvalId) {
            const target = pendingToolRetry;
            setPendingToolRetry(null);
            if (approved) {
              await handleRetryTool(target.messageId, target.toolCallId, true);
            }
            return;
          }
          if (pendingLocalApproval && approvalId === pendingLocalApproval.approval.approvalId) {
            const { bridgeReq } = pendingLocalApproval;
            setPendingLocalApproval(null);
            if (!approved) {
              await novairApi
                .submitLocalToolResult(bridgeReq.invocationId, {
                  ok: false,
                  error: 'Execution denied by user.',
                  durationMs: 0,
                  approvalStatus: 'denied',
                })
                .catch(() => {});
              return;
            }
            const execRes = await localAgentClient.executeLocalTool(bridgeReq, 'approved');
            await novairApi.submitLocalToolResult(bridgeReq.invocationId, execRes).catch(() => {});
            return;
          }
          setPendingApproval(null);
          await novairApi.respondApproval(approvalId, approved).catch(() => {});
        }}
      />

      <SearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onSelectConversation={(id) => void loadConversation(id)}
      />

      <MemoryModal
        open={memoryModalOpen}
        onClose={() => setMemoryModalOpen(false)}
        memoryEnabled={settings.memoryEnabled}
        onToggleMemoryEnabled={async (enabled) => {
          const updated = await novairApi.updateSettings({ memoryEnabled: enabled });
          setSettings(updated);
          pushToast(
            enabled
              ? language === 'ar'
                ? 'تم تفعيل سياق الذاكرة'
                : 'Memory context enabled'
              : language === 'ar'
                ? 'تم إيقاف سياق الذاكرة مؤقتاً'
                : 'Memory context paused',
            'neutral',
          );
        }}
        onToast={pushToast}
      />

      <ToolsModal
        open={toolsModalOpen}
        onClose={() => setToolsModalOpen(false)}
        settings={settings}
        onUpdateSettings={async (patch) => {
          const updated = await novairApi.updateSettings(patch);
          setSettings(updated);
          pushToast(language === 'ar' ? 'تم تحديث سياسة الأدوات' : 'Tool policy updated', 'lime');
        }}
        agentMode={agentMode}
        onEnableAgentMode={() => {
          setAgentMode(true);
          setActivityOpen(true);
          pushToast(language === 'ar' ? 'تم تفعيل وضع الوكيل المستقل' : 'Autonomous Agent Mode enabled', 'pink');
        }}
        onOpenAgentPermissions={() => openSettingsAt('tools')}
      />

      <ProjectsModal
        open={projectsModalOpen}
        onClose={() => setProjectsModalOpen(false)}
        projects={projects}
        activeProjectId={activeProjectId}
        onSelectProject={setActiveProjectId}
        onProjectsChanged={async () => {
          await refreshLists();
        }}
        onStartProjectChat={(pid) => {
          setActiveProjectId(pid);
          handleNewChat();
        }}
      />

      <SettingsModal
        open={settingsModalOpen}
        onClose={() => setSettingsModalOpen(false)}
        settings={settings}
        onUpdateSettings={async (patch) => {
          const updated = await novairApi.updateSettings(patch);
          setSettings(updated);
          if (patch.ollamaBaseUrl) {
            await refreshOllamaStatus(patch.ollamaBaseUrl);
          }
        }}
        ollamaStatus={ollamaStatus}
        onRefreshOllama={() => refreshOllamaStatus()}
        initialSection={settingsSection}
        localAgentStatus={localAgentStatus}
        activeProjectWorkspacePath={activeProject?.workspacePath ?? null}
        onToggleLocalPermission={async (key: AgentPermissionKey, value: boolean) => {
          await localAgentClient.updatePermissions({ [key]: value });
          pushToast(`${key} ${value ? 'enabled' : 'disabled'}`, 'neutral');
        }}
        onOpenLocalAgentPanel={() => setActivityOpen(true)}
      />

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}
