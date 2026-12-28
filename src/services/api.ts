import type {
  AgentTask,
  AttachmentItem,
  BatchEditOperation,
  BatchEditResult,
  Conversation,
  FileBackupEntry,
  LocalToolBridgeRequest,
  MemoryEntry,
  MemorySavedPayload,
  MemoryTier,
  Message,
  ModelConfig,
  ModelMode,
  NovairSettings,
  OllamaErrorCode,
  OllamaStatus,
  PendingApproval,
  PreviewProjectInfo,
  Project,
  ProjectFile,
  RuntimeEnvironment,
  SearchResults,
  SystemDiagnostics,
  TerminalSessionInfo,
  ToolCallRecord,
  ToolDefinition,
  ToolExecutionRecord,
  ToolRetryResponse,
  WorkspaceFileEntry,
} from '../types/novair';
import type { LocalToolExecutionPayload } from './localAgentClient';

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function detectClientEnvironment(): RuntimeEnvironment {
  if (isTauriRuntime()) return 'tauri_desktop';
  if (typeof window !== 'undefined') {
    const host = window.location.hostname.toLowerCase();
    const isLocalHost =
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === '[::1]' ||
      host.endsWith('.local');
    if (!isLocalHost) {
      return 'cloud_preview';
    }
  }
  return 'local_dev';
}

interface TauriInternals {
  invoke?: <R>(cmd: string, payload?: Record<string, unknown>) => Promise<R>;
  transformCallback?: (callback: (payload: unknown) => void, once?: boolean) => number;
}

function getTauriInternals(): TauriInternals | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as unknown as { __TAURI_INTERNALS__?: TauriInternals }).__TAURI_INTERNALS__;
}

async function tauriInvoke<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  const internals = getTauriInternals();
  if (!internals?.invoke) {
    throw new Error('Tauri IPC invoke bridge unavailable.');
  }
  return internals.invoke<T>(command, args);
}

async function listenTauriEvent<T>(eventName: string, handler: (payload: T) => void): Promise<() => void> {
  const internals = getTauriInternals();
  if (!internals?.invoke || !internals?.transformCallback) {
    return () => {};
  }
  const callbackId = internals.transformCallback((raw: unknown) => {
    const evt = raw as { payload?: T };
    if (evt && 'payload' in evt && evt.payload !== undefined) {
      handler(evt.payload);
    } else {
      handler(raw as T);
    }
  }, false);

  const unlistenId = await internals.invoke<number>('plugin:event|listen', {
    event: eventName,
    target: { kind: 'Any' },
    handler: callbackId,
  });

  return () => {
    void internals.invoke?.('plugin:event|unlisten', { event: eventName, eventId: unlistenId }).catch(() => {});
  };
}

function logClientDiagnostic(entry: {
  requestId: string;
  stage: string;
  environment: RuntimeEnvironment;
  selectedModel?: string | null;
  apiEndpoint: string;
  httpStatus?: number | null;
  ollamaStatus?: string | null;
  streamingEventsReceived?: number;
  error?: string | null;
  stack?: string | null;
}) {
  const payload = { timestamp: new Date().toISOString(), ...entry };
  const isExpectedPreviewNotice = entry.ollamaStatus === 'CLOUD_PREVIEW_NO_LOCAL_OLLAMA';
  if (entry.error && !isExpectedPreviewNotice) {
    console.error('[NOVAIR-CLIENT-DIAG]', payload);
  } else {
    console.info('[NOVAIR-CLIENT-DIAG]', payload);
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error((body as { error?: string }).error || `Request failed (${res.status})`);
  }
  return (await res.json()) as T;
}

const TAURI_DEFAULT_SETTINGS: NovairSettings = {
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

async function withTauriFallback<T>(expressCall: () => Promise<T>, tauriFallback: () => Promise<T>): Promise<T> {
  try {
    return await expressCall();
  } catch (err) {
    if (isTauriRuntime()) {
      return tauriFallback();
    }
    throw err;
  }
}

export const novairApi = {
  // Status & Diagnostics (routes through Rust IPC inside Tauri desktop, Express bridge otherwise)
  getOllamaStatus: async (baseUrl?: string): Promise<OllamaStatus> => {
    if (isTauriRuntime()) {
      try {
        return await tauriInvoke<OllamaStatus>('get_ollama_status', { baseUrl: baseUrl ?? null });
      } catch {
        // Fallback to local Express dev bridge if Tauri dev server is active
      }
    }
    return requestJson<OllamaStatus>(
      baseUrl ? `/api/ollama/status?baseUrl=${encodeURIComponent(baseUrl)}` : '/api/ollama/status',
    );
  },
  getDiagnostics: () => requestJson<SystemDiagnostics>('/api/diagnostics'),

  // Settings & Models
  getSettings: () =>
    withTauriFallback(
      () => requestJson<NovairSettings>('/api/settings'),
      async () => {
        try {
          const raw = localStorage.getItem('novair.tauri.settings');
          return raw ? { ...TAURI_DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<NovairSettings>) } : TAURI_DEFAULT_SETTINGS;
        } catch {
          return TAURI_DEFAULT_SETTINGS;
        }
      },
    ),
  updateSettings: (patch: Partial<NovairSettings>) =>
    withTauriFallback(
      () => requestJson<NovairSettings>('/api/settings', { method: 'PATCH', body: JSON.stringify(patch) }),
      async () => {
        const current = await novairApi.getSettings();
        const next = { ...current, ...patch };
        localStorage.setItem('novair.tauri.settings', JSON.stringify(next));
        return next;
      },
    ),
  listModels: () =>
    withTauriFallback(
      () => requestJson<ModelConfig[]>('/api/models'),
      async () => [],
    ),
  updateModelConfig: (modelId: string, patch: Partial<ModelConfig>) =>
    requestJson<ModelConfig[]>(`/api/models/${encodeURIComponent(modelId)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  // Conversations
  listConversations: (opts?: { projectId?: string | null; savedOnly?: boolean }) => {
    const params = new URLSearchParams();
    if (opts?.projectId) params.set('projectId', opts.projectId);
    if (opts?.savedOnly) params.set('savedOnly', 'true');
    const qs = params.toString();
    return withTauriFallback(
      () => requestJson<Conversation[]>(qs ? `/api/conversations?${qs}` : '/api/conversations'),
      () => tauriInvoke<Conversation[]>('list_conversations'),
    );
  },
  createConversation: (input?: { title?: string; projectId?: string | null; modelMode?: ModelMode }) =>
    requestJson<Conversation>('/api/conversations', { method: 'POST', body: JSON.stringify(input ?? {}) }),
  getConversation: (id: string) =>
    requestJson<{ conversation: Conversation; messages: Message[]; tasks: AgentTask[] }>(`/api/conversations/${id}`),
  updateConversation: (
    id: string,
    patch: Partial<Pick<Conversation, 'title' | 'saved' | 'modelMode' | 'projectId' | 'summary'>>,
  ) => requestJson<Conversation>(`/api/conversations/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  deleteConversation: (id: string) =>
    requestJson<{ deleted: boolean }>(`/api/conversations/${id}`, { method: 'DELETE' }),

  // Attachments
  parseAttachment: (input: { name: string; mimeType: string; base64Content: string }) =>
    requestJson<AttachmentItem>('/api/attachments/parse', { method: 'POST', body: JSON.stringify(input) }),

  // Projects
  listProjects: () =>
    withTauriFallback(
      () => requestJson<Project[]>('/api/projects'),
      async () => [],
    ),
  createProject: (input: { name: string; description?: string; instructions?: string; workspacePath?: string }) =>
    requestJson<Project>('/api/projects', { method: 'POST', body: JSON.stringify(input) }),
  getProjectDetail: (id: string) =>
    requestJson<{
      project: Project;
      files: ProjectFile[];
      conversations: Conversation[];
      memories: MemoryEntry[];
    }>(`/api/projects/${id}`),
  updateProject: (id: string, patch: Partial<Pick<Project, 'name' | 'description' | 'instructions' | 'workspacePath'>>) =>
    requestJson<Project>(`/api/projects/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  deleteProject: (id: string) => requestJson<{ deleted: boolean }>(`/api/projects/${id}`, { method: 'DELETE' }),
  addProjectFile: (
    projectId: string,
    input: { relativePath: string; fileType: string; sizeBytes: number; extractedSummary: string },
  ) => requestJson<ProjectFile>(`/api/projects/${projectId}/files`, { method: 'POST', body: JSON.stringify(input) }),
  removeProjectFile: (projectId: string, fileId: string) =>
    requestJson<{ deleted: boolean }>(`/api/projects/${projectId}/files/${fileId}`, { method: 'DELETE' }),

  // Memories
  listMemories: (opts?: { tier?: MemoryTier; projectId?: string; q?: string }) => {
    const params = new URLSearchParams();
    if (opts?.tier) params.set('tier', opts.tier);
    if (opts?.projectId) params.set('projectId', opts.projectId);
    if (opts?.q) params.set('q', opts.q);
    const qs = params.toString();
    return requestJson<MemoryEntry[]>(qs ? `/api/memories?${qs}` : '/api/memories');
  },
  createMemory: (input: { tier: MemoryTier; content: string; projectId?: string | null; conversationId?: string | null }) =>
    requestJson<{ entry: MemoryEntry; deduplicated: boolean }>('/api/memories', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  updateMemory: (id: string, content: string) =>
    requestJson<MemoryEntry>(`/api/memories/${id}`, { method: 'PATCH', body: JSON.stringify({ content }) }),
  deleteMemory: (id: string) => requestJson<{ deleted: boolean }>(`/api/memories/${id}`, { method: 'DELETE' }),

  // Search
  searchKnowledge: (q: string) => requestJson<SearchResults>(`/api/search?q=${encodeURIComponent(q)}`),

  // Tools, Tasks & Approvals
  listTools: () => requestJson<ToolDefinition[]>('/api/tools'),
  listToolHistory: (limit = 50) =>
    withTauriFallback(
      () => requestJson<ToolExecutionRecord[]>(`/api/tools/history?limit=${limit}`),
      async () => [],
    ),
  listTasks: (conversationId?: string) =>
    requestJson<AgentTask[]>(conversationId ? `/api/tasks?conversationId=${conversationId}` : '/api/tasks'),
  respondApproval: (approvalId: string, approved: boolean) =>
    requestJson<{ ok: boolean }>(`/api/approvals/${approvalId}`, {
      method: 'POST',
      body: JSON.stringify({ approved }),
    }),
  retryTool: (input: { conversationId?: string | null; messageId: string; toolCallId: string; userConfirmed?: boolean }) =>
    requestJson<ToolRetryResponse>('/api/tools/retry', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  // Backup & Restore
  exportBackup: () => requestJson<Record<string, unknown>>('/api/backup'),
  restoreBackup: (payload: Record<string, unknown>) =>
    requestJson<{ ok: boolean; restoredConversations: number; restoredProjects: number; restoredMemories: number }>(
      '/api/restore',
      { method: 'POST', body: JSON.stringify(payload) },
    ),

  stopStream: (streamId: string) =>
    requestJson<{ stopped: boolean }>('/api/chat/stop', { method: 'POST', body: JSON.stringify({ streamId }) }).catch(
      () => ({ stopped: false }),
    ),

  submitLocalToolResult: (invocationId: string, result: LocalToolExecutionPayload) =>
    requestJson<{ ok: boolean }>(`/api/tool-invocations/${encodeURIComponent(invocationId)}/result`, {
      method: 'POST',
      body: JSON.stringify(result),
    }),

  controlLocalAgent: (action: 'start' | 'stop' | 'status') =>
    requestJson<{ running: boolean; pid: number | null; pairingCode: string | null; logTail?: string }>(
      '/api/local-agent/control',
      { method: 'POST', body: JSON.stringify({ action }) },
    ),

  // Workspace File System & Atomic Rollback (Sandboxed server workspace)
  getWorkspaceTree: (path = '.', maxDepth = 4) =>
    requestJson<{ root: string; entries: Array<WorkspaceFileEntry & { depth: number }> }>(
      `/api/workspace/tree?path=${encodeURIComponent(path)}&maxDepth=${maxDepth}`,
    ),
  readWorkspaceFile: (path: string) =>
    requestJson<{ path: string; relativePath: string; content: string; truncated: boolean; sizeBytes: number }>(
      `/api/workspace/read?path=${encodeURIComponent(path)}`,
    ),
  searchWorkspaceNames: (pattern: string) =>
    requestJson<{ pattern: string; matches: WorkspaceFileEntry[] }>(
      `/api/workspace/search-names?pattern=${encodeURIComponent(pattern)}`,
    ),
  createWorkspaceFile: (path: string, content: string) =>
    requestJson<{ path: string; relativePath: string; diffPreview: string }>('/api/workspace/create', {
      method: 'POST',
      body: JSON.stringify({ path, content }),
    }),
  createWorkspaceFolder: (path: string) =>
    requestJson<{ createdDirectory: string; relativePath: string }>('/api/workspace/mkdir', {
      method: 'POST',
      body: JSON.stringify({ path }),
    }),
  editWorkspaceFile: (path: string, content: string, search?: string, dryRun = false) =>
    requestJson<{ path: string; relativePath: string; diffPreview: string; backupPath?: string }>(
      '/api/workspace/edit',
      { method: 'POST', body: JSON.stringify({ path, content, search, dryRun }) },
    ),
  renameWorkspacePath: (from: string, to: string) =>
    requestJson<{ movedFrom: string; movedTo: string }>('/api/workspace/rename', {
      method: 'POST',
      body: JSON.stringify({ from, to }),
    }),
  deleteWorkspacePath: (path: string) =>
    requestJson<{ deleted: string; backupPath: string | null }>('/api/workspace/delete', {
      method: 'POST',
      body: JSON.stringify({ path }),
    }),
  applyWorkspaceBatch: (operations: BatchEditOperation[], reason?: string) =>
    requestJson<BatchEditResult>('/api/workspace/batch', {
      method: 'POST',
      body: JSON.stringify({ operations, reason }),
    }),
  rollbackWorkspaceTransaction: (transactionId: string) =>
    requestJson<{ ok: boolean; transactionId: string; restoredFiles: string[] }>('/api/workspace/rollback', {
      method: 'POST',
      body: JSON.stringify({ transactionId }),
    }),
  listWorkspaceBackups: () =>
    requestJson<{
      backups: FileBackupEntry[];
      transactions: Array<{ transactionId: string; createdAt: string; reason?: string; files: string[] }>;
    }>('/api/workspace/backups'),
  restoreWorkspaceBackup: (backupId: string) =>
    requestJson<{ ok: boolean; restoredPath: string; backupId: string }>('/api/workspace/restore', {
      method: 'POST',
      body: JSON.stringify({ backupId }),
    }),

  // Live Project Preview Engine
  listPreviews: () =>
    requestJson<{
      running: PreviewProjectInfo[];
      folders: Array<{ name: string; relativePath: string; template: 'html' | 'react-vite' }>;
    }>('/api/preview/list'),
  scaffoldPreviewProject: (input: { name: string; template: 'html' | 'react-vite'; title?: string }) =>
    requestJson<{ ok: boolean; projectName: string; relativePath: string; filesCreated: string[] }>(
      '/api/preview/scaffold',
      { method: 'POST', body: JSON.stringify(input) },
    ),
  startPreview: (input: { projectPath: string; name?: string }) =>
    requestJson<{ ok: boolean; preview: PreviewProjectInfo; sameOriginUrl?: string }>('/api/preview/start', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  stopPreview: (id: string) =>
    requestJson<{ ok: boolean; preview: PreviewProjectInfo }>('/api/preview/stop', {
      method: 'POST',
      body: JSON.stringify({ id }),
    }),
  restartPreview: (id: string) =>
    requestJson<{ ok: boolean; preview: PreviewProjectInfo; sameOriginUrl?: string }>('/api/preview/restart', {
      method: 'POST',
      body: JSON.stringify({ id }),
    }),

  // Local Dev Terminal Sessions
  listServerTerminalSessions: () =>
    requestJson<{ sessions: Array<TerminalSessionInfo & { history: string[] }>; cloudPreviewBlocked: boolean }>(
      '/api/terminal/sessions',
    ),
  createServerTerminalSession: (input?: { title?: string; cwd?: string }) =>
    requestJson<{ ok: boolean; session: TerminalSessionInfo }>('/api/terminal/sessions', {
      method: 'POST',
      body: JSON.stringify(input ?? {}),
    }),
  execInServerTerminalSession: (sessionId: string, commandLine: string, background = false) =>
    requestJson<{ ok: boolean; session: TerminalSessionInfo; stdout: string; stderr: string }>(
      `/api/terminal/sessions/${encodeURIComponent(sessionId)}/exec`,
      { method: 'POST', body: JSON.stringify({ commandLine, background }) },
    ),
  stopServerTerminalSession: (sessionId: string) =>
    requestJson<{ ok: boolean; session: TerminalSessionInfo }>(
      `/api/terminal/sessions/${encodeURIComponent(sessionId)}/stop`,
      { method: 'POST' },
    ),
  closeServerTerminalSession: (sessionId: string) =>
    requestJson<{ ok: boolean }>(`/api/terminal/sessions/${encodeURIComponent(sessionId)}`, { method: 'DELETE' }),
};

export interface ChatStreamCallbacks {
  onMeta?: (meta: {
    requestId?: string;
    streamId: string;
    conversation: Conversation;
    routing?: { modelId: string; mode: ModelMode; reason: string };
    switchingFrom?: string[];
  }) => void;
  onModelSwitch?: (info: { unloaded: string[]; loaded: string }) => void;
  onThinking?: (info: { assistantMessageId?: string; model?: string }) => void;
  onToken?: (data: { assistantMessageId: string; token: string; fullText: string }) => void;
  onTask?: (task: AgentTask) => void;
  onApprovalRequired?: (approval: PendingApproval) => void;
  onLocalToolRequest?: (req: LocalToolBridgeRequest) => void;
  onToolStart?: (data: { toolId: string; arguments: Record<string, unknown> }) => void;
  onToolResult?: (record: ToolCallRecord) => void;
  onMemorySaved?: (data: MemorySavedPayload) => void;
  onDone?: (data: { message: Message; conversation: Conversation | null; memorySaved?: MemorySavedPayload | null }) => void;
  onError?: (err: {
    requestId?: string;
    message: string;
    detail?: string;
    errorCode?: OllamaErrorCode;
    environment?: RuntimeEnvironment;
    assistantMessageId?: string;
  }) => void;
}

async function streamChatViaTauriIpc(
  requestId: string,
  payload: {
    conversationId?: string | null;
    prompt: string;
    modelMode: ModelMode;
  },
  callbacks: ChatStreamCallbacks,
): Promise<void> {
  const routing = await tauriInvoke<{ modelId: string; mode: ModelMode; reason: string }>('route_model_for_prompt', {
    prompt: payload.prompt,
    mode: payload.modelMode,
  });

  const convId = payload.conversationId || `tauri-${requestId}`;
  const now = new Date().toISOString();
  const assistantMsgId = `tauri-asst-${requestId}`;
  const conv: Conversation = {
    id: convId,
    title: payload.prompt.slice(0, 48) || 'محادثة جديدة',
    projectId: null,
    modelMode: payload.modelMode,
    saved: false,
    summary: null,
    createdAt: now,
    updatedAt: now,
  };

  callbacks.onMeta?.({
    requestId,
    streamId: requestId,
    conversation: conv,
    routing,
  });

  let streamEventsReceived = 0;
  let fullText = '';

  const unlisten = await listenTauriEvent<{
    streamId: string;
    kind: string;
    token?: string;
    fullText?: string;
    model?: string;
    error?: string;
  }>('novair-ollama-stream', (evt) => {
    if (evt.streamId !== requestId) return;
    streamEventsReceived += 1;

    if (evt.kind === 'thinking') {
      callbacks.onThinking?.({ assistantMessageId: assistantMsgId, model: evt.model ?? routing.modelId });
    } else if (evt.kind === 'token' && evt.token) {
      fullText = evt.fullText ?? fullText + evt.token;
      callbacks.onToken?.({ assistantMessageId: assistantMsgId, token: evt.token, fullText });
    } else if (evt.kind === 'error') {
      callbacks.onError?.({
        requestId,
        message: evt.error || 'Tauri Ollama stream failed',
        errorCode: 'SERVER_ERROR',
        environment: 'tauri_desktop',
        assistantMessageId: assistantMsgId,
      });
    }
  });

  try {
    const resultText = await tauriInvoke<string>('stream_ollama_chat', {
      streamId: requestId,
      model: routing.modelId,
      messages: [{ role: 'user', content: payload.prompt }],
      temperature: 0.4,
      numCtx: 32768,
      baseUrl: null,
    });

    const finalText = resultText || fullText;
    logClientDiagnostic({
      requestId,
      stage: 'tauri_ipc_complete',
      environment: 'tauri_desktop',
      selectedModel: routing.modelId,
      apiEndpoint: 'tauri://stream_ollama_chat',
      httpStatus: 200,
      ollamaStatus: 'complete',
      streamingEventsReceived: streamEventsReceived,
    });

    callbacks.onDone?.({
      message: {
        id: assistantMsgId,
        conversationId: convId,
        role: 'assistant',
        content: finalText,
        modelUsed: routing.modelId,
        routingReason: routing.reason,
        attachments: [],
        toolCalls: [],
        status: 'complete',
        createdAt: new Date().toISOString(),
      },
      conversation: conv,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logClientDiagnostic({
      requestId,
      stage: 'tauri_ipc_error',
      environment: 'tauri_desktop',
      selectedModel: routing.modelId,
      apiEndpoint: 'tauri://stream_ollama_chat',
      ollamaStatus: 'error',
      streamingEventsReceived: streamEventsReceived,
      error: msg,
      stack: err instanceof Error ? err.stack ?? null : null,
    });
    callbacks.onError?.({
      requestId,
      message: msg,
      detail: msg,
      errorCode: 'SERVER_ERROR',
      environment: 'tauri_desktop',
      assistantMessageId: assistantMsgId,
    });
  } finally {
    unlisten();
  }
}

export async function streamChat(
  payload: {
    conversationId?: string | null;
    prompt: string;
    modelMode: ModelMode;
    preferredModel?: string | null;
    clientRequestId?: string;
    attachments?: AttachmentItem[];
    agentMode?: boolean;
    localAgentConnected?: boolean;
    action?: 'send' | 'regenerate' | 'edit' | 'continue';
    targetMessageId?: string;
    projectId?: string | null;
  },
  callbacks: ChatStreamCallbacks,
  signal: AbortSignal,
): Promise<void> {
  const requestId = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `req-${Date.now()}`;
  const environment = detectClientEnvironment();
  const endpoint = '/api/chat/stream';

  logClientDiagnostic({
    requestId,
    stage: 'submit_start',
    environment,
    apiEndpoint: endpoint,
  });

  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify(payload),
      signal,
    });
  } catch (err) {
    // In packaged Tauri desktop builds without Express running, execute directly via Rust IPC
    if (isTauriRuntime() && !(err instanceof Error && err.name === 'AbortError')) {
      return streamChatViaTauriIpc(requestId, payload, callbacks);
    }
    const msg = err instanceof Error ? err.message : 'Failed to connect to NOVAIR server';
    logClientDiagnostic({
      requestId,
      stage: 'fetch_error',
      environment,
      apiEndpoint: endpoint,
      error: msg,
      stack: err instanceof Error ? err.stack ?? null : null,
    });
    throw err;
  }

  if (!res.ok && isTauriRuntime() && res.status === 404) {
    return streamChatViaTauriIpc(requestId, payload, callbacks);
  }

  if (!res.ok || !res.body) {
    const errBody = await res.text().catch(() => '');
    let errMsg = `Chat stream request failed (${res.status})`;
    try {
      const parsed = JSON.parse(errBody) as { error?: string };
      if (parsed.error) errMsg = parsed.error;
    } catch {
      if (errBody) errMsg = `${errMsg}: ${errBody.slice(0, 200)}`;
    }
    logClientDiagnostic({
      requestId,
      stage: 'http_error',
      environment,
      apiEndpoint: endpoint,
      httpStatus: res.status,
      error: errMsg,
    });
    throw new Error(errMsg);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let streamingEventsReceived = 0;
  let selectedModel: string | null = null;
  let receivedTerminalEvent = false;
  let lastErrorMessage: string | null = null;

  const dispatchFrame = (frame: string) => {
    const trimmedFrame = frame.trim();
    if (!trimmedFrame) return;

    const lines = trimmedFrame.split(/\r?\n/);
    let eventName = 'message';
    const dataLines: string[] = [];

    for (const line of lines) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trimStart());
      }
    }

    const dataPayload = dataLines.join('\n').trim();
    if (!dataPayload) return;

    let parsed: unknown;
    try {
      parsed = JSON.parse(dataPayload);
    } catch (parseErr) {
      logClientDiagnostic({
        requestId,
        stage: 'sse_parse_error',
        environment,
        selectedModel,
        apiEndpoint: endpoint,
        httpStatus: res.status,
        streamingEventsReceived,
        error: parseErr instanceof Error ? parseErr.message : 'Invalid SSE JSON frame',
      });
      return;
    }

    streamingEventsReceived += 1;

    switch (eventName) {
      case 'meta': {
        const meta = parsed as Parameters<NonNullable<ChatStreamCallbacks['onMeta']>>[0];
        if (meta.routing?.modelId) selectedModel = meta.routing.modelId;
        callbacks.onMeta?.(meta);
        break;
      }
      case 'model_switch':
        callbacks.onModelSwitch?.(parsed as Parameters<NonNullable<ChatStreamCallbacks['onModelSwitch']>>[0]);
        break;
      case 'thinking':
        callbacks.onThinking?.(parsed as { assistantMessageId?: string; model?: string });
        break;
      case 'token':
        callbacks.onToken?.(parsed as Parameters<NonNullable<ChatStreamCallbacks['onToken']>>[0]);
        break;
      case 'task':
        callbacks.onTask?.(parsed as AgentTask);
        break;
      case 'approval_required':
        callbacks.onApprovalRequired?.(parsed as PendingApproval);
        break;
      case 'local_tool_request':
        callbacks.onLocalToolRequest?.(parsed as LocalToolBridgeRequest);
        break;
      case 'tool_start':
        callbacks.onToolStart?.(parsed as { toolId: string; arguments: Record<string, unknown> });
        break;
      case 'tool_result':
        callbacks.onToolResult?.(parsed as ToolCallRecord);
        break;
      case 'memory_saved':
        callbacks.onMemorySaved?.(parsed as MemorySavedPayload);
        break;
      case 'done':
        receivedTerminalEvent = true;
        logClientDiagnostic({
          requestId,
          stage: 'stream_done',
          environment,
          selectedModel,
          apiEndpoint: endpoint,
          httpStatus: res.status,
          ollamaStatus: 'done',
          streamingEventsReceived,
        });
        callbacks.onDone?.(
          parsed as { message: Message; conversation: Conversation | null; memorySaved?: MemorySavedPayload | null },
        );
        break;
      case 'error': {
        receivedTerminalEvent = true;
        const errPayload = parsed as {
          requestId?: string;
          message: string;
          detail?: string;
          errorCode?: OllamaErrorCode;
          environment?: RuntimeEnvironment;
          assistantMessageId?: string;
        };
        lastErrorMessage = errPayload.detail || errPayload.message;
        const isCloudPreview = errPayload.errorCode === 'CLOUD_PREVIEW_NO_LOCAL_OLLAMA';
        logClientDiagnostic({
          requestId: errPayload.requestId || requestId,
          stage: isCloudPreview ? 'preview_notice' : 'stream_error_event',
          environment: errPayload.environment || environment,
          selectedModel,
          apiEndpoint: endpoint,
          httpStatus: res.status,
          ollamaStatus: errPayload.errorCode || 'error',
          streamingEventsReceived,
          ...(isCloudPreview ? {} : { error: lastErrorMessage }),
        });
        callbacks.onError?.(errPayload);
        break;
      }
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split(/\r?\n\r?\n/);
    buffer = frames.pop() ?? '';

    for (const frame of frames) {
      dispatchFrame(frame);
    }
  }

  // Flush any trailing UTF-8 bytes and final SSE frame when the stream closes
  buffer += decoder.decode();
  if (buffer.trim()) {
    for (const frame of buffer.split(/\r?\n\r?\n/)) {
      dispatchFrame(frame);
    }
  }

  if (!receivedTerminalEvent && !signal.aborted) {
    const unexpectedMsg =
      lastErrorMessage || 'Response stream closed unexpectedly before completion. Check server diagnostics and Retry Connection.';
    logClientDiagnostic({
      requestId,
      stage: 'stream_unexpected_eof',
      environment,
      selectedModel,
      apiEndpoint: endpoint,
      httpStatus: res.status,
      ollamaStatus: 'unexpected_eof',
      streamingEventsReceived,
      error: unexpectedMsg,
    });
    callbacks.onError?.({
      requestId,
      message: unexpectedMsg,
      detail: unexpectedMsg,
      errorCode: 'NETWORK_ERROR',
      environment,
    });
  }
}
