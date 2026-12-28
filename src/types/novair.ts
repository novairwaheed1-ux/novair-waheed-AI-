export type ModelId = 'sec-analyst:latest' | 'qwen3-coder:30b' | (string & {});

export type ModelMode = 'auto' | 'general' | 'coding';

export type MessageRole = 'user' | 'assistant' | 'system' | 'tool';

export type MemoryTier = 'short_term' | 'long_term' | 'project' | 'task';

export type ToolCategory = 'file' | 'development' | 'system' | 'browser';

export type PermissionLevel = 'read' | 'write' | 'delete' | 'execute' | 'network' | 'system';

export type ApprovalStatus = 'auto_approved' | 'pending' | 'approved' | 'denied';

export interface AttachmentItem {
  id: string;
  name: string;
  mimeType: string;
  extension: string;
  sizeBytes: number;
  extractedText: string;
  truncated: boolean;
  pageCount?: number;
  previewUrl?: string;
}

export interface ToolCallRecord {
  id: string;
  toolId: string;
  arguments: Record<string, unknown>;
  status: 'pending_approval' | 'running' | 'completed' | 'denied' | 'failed';
  output?: unknown;
  error?: string;
  durationMs?: number;
  command?: string;
  args?: string[];
  reason?: string;
  cwd?: string;
  stdout?: string;
  stderr?: string;
  exitCode?: number | null;
  processId?: string;
  diffPreview?: string;
  screenshotBase64?: string;
  screenshotUrl?: string;
  bridgeSource?: 'server_sandbox' | 'local_agent';
}

export interface Message {
  id: string;
  conversationId: string;
  role: MessageRole;
  content: string;
  modelUsed: string | null;
  routingReason?: string | null;
  attachments: AttachmentItem[];
  toolCalls: ToolCallRecord[];
  status: 'complete' | 'streaming' | 'stopped' | 'error';
  errorCode?: OllamaErrorCode | null;
  errorMessage?: string | null;
  createdAt: string;
}

export interface Conversation {
  id: string;
  title: string;
  projectId: string | null;
  modelMode: ModelMode;
  saved: boolean;
  summary: string | null;
  createdAt: string;
  updatedAt: string;
  messageCount?: number;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  instructions: string;
  workspacePath: string;
  createdAt: string;
  updatedAt: string;
  fileCount?: number;
  conversationCount?: number;
}

export interface ProjectFile {
  id: string;
  projectId: string;
  relativePath: string;
  fileType: string;
  sizeBytes: number;
  extractedSummary: string;
  addedAt: string;
}

export interface MemoryEntry {
  id: string;
  tier: MemoryTier;
  projectId: string | null;
  conversationId: string | null;
  content: string;
  source: string;
  createdAt: string;
  updatedAt: string;
}

export interface AgentStep {
  id: string;
  taskId: string;
  stepOrder: number;
  title: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'awaiting_approval';
  toolId: string | null;
  summary: string | null;
}

export interface AgentTask {
  id: string;
  conversationId: string;
  projectId: string | null;
  objective: string;
  status: 'planning' | 'running' | 'awaiting_approval' | 'completed' | 'failed' | 'cancelled';
  modelUsed: string | null;
  finalResult: string | null;
  steps: AgentStep[];
  createdAt: string;
  completedAt: string | null;
}

export interface ToolDefinition {
  id: string;
  name: string;
  category: ToolCategory;
  description: string;
  permissionLevel: PermissionLevel;
  requiresApprovalByDefault: boolean;
  inputSchema: Record<string, unknown>;
}

export interface ToolExecutionRecord {
  id: string;
  taskId: string | null;
  toolId: string;
  inputJson: string;
  outputJson: string | null;
  permissionLevel: PermissionLevel;
  approvalStatus: ApprovalStatus;
  durationMs: number | null;
  errorMessage: string | null;
  executedAt: string;
}

export interface PendingApproval {
  approvalId: string;
  toolId: string;
  toolName: string;
  category: ToolCategory;
  permissionLevel: PermissionLevel;
  description: string;
  arguments: Record<string, unknown>;
  riskSummary: string;
  commandLine?: string;
  reason?: string;
  cwd?: string;
  diffPreview?: string;
  isLocalAgentTool?: boolean;
  permissionKey?: AgentPermissionKey;
}

export type RuntimeEnvironment = 'cloud_preview' | 'local_dev' | 'tauri_desktop';

export type OllamaErrorCode =
  | 'CLOUD_PREVIEW_NO_LOCAL_OLLAMA'
  | 'OLLAMA_OFFLINE'
  | 'OLLAMA_TIMEOUT'
  | 'NETWORK_ERROR'
  | 'MODEL_NOT_FOUND'
  | 'SERVER_ERROR'
  | 'INVALID_URL';

export interface OllamaModelInfo {
  name: string;
  size: number;
  digest: string;
  modifiedAt: string;
  details?: {
    family?: string;
    parameter_size?: string;
    quantization_level?: string;
  };
  loadedInMemory?: boolean;
  contextLength?: number;
}

export interface OllamaStatus {
  connected: boolean;
  environment: RuntimeEnvironment;
  statusLabel: string;
  baseUrl: string;
  version: string | null;
  availableModels: OllamaModelInfo[];
  runningModels: OllamaModelInfo[];
  secAnalystAvailable: boolean;
  qwenCoderAvailable: boolean;
  errorCode: OllamaErrorCode | null;
  error: string | null;
  hint: string | null;
  checkedAt: string;
}

export interface ModelConfig {
  modelId: string;
  displayName: string;
  roleTag: string;
  temperature: number;
  numCtx: number;
  isDefault: boolean;
  lastSeenAt: string | null;
}

export interface NovairSettings {
  theme: 'dark' | 'light';
  language: string;
  compactMode: boolean;
  launchOpenLastChat: boolean;
  ollamaBaseUrl: string;
  defaultModelMode: ModelMode;
  autoRoutingEnabled: boolean;
  temperature: number;
  numCtx: number;
  keepAlive: string;
  memoryEnabled: boolean;
  autoSummarizeChats: boolean;
  voiceInputEnabled: boolean;
  voiceOutputEnabled: boolean;
  voiceRate: number;
  voiceName: string;
  permissionPosture: 'balanced' | 'strict' | 'workspace_trusted';
  localOnlyMode: boolean;
  webSearchEnabled: boolean;
}

export interface SearchResults {
  conversations: Array<{
    id: string;
    title: string;
    updatedAt: string;
    snippet: string;
  }>;
  memories: MemoryEntry[];
  projectFiles: Array<ProjectFile & { projectName: string }>;
}

export interface SystemDiagnostics {
  runtime: 'browser-express' | 'tauri-macos';
  environment: RuntimeEnvironment;
  platform: string;
  arch: string;
  nodeVersion: string;
  sqlitePath: string;
  sqliteSizeBytes: number;
  ollamaBaseUrl: string;
  localOnlyMode: boolean;
  counts: {
    conversations: number;
    messages: number;
    projects: number;
    memories: number;
    tasks: number;
    toolExecutions: number;
  };
}

export interface MemorySavedPayload {
  entry: MemoryEntry;
  deduplicated: boolean;
}

export interface ToolRetryResponse {
  ok: boolean;
  requiresApproval?: boolean;
  riskSummary?: string;
  toolCall?: ToolCallRecord;
  message?: Message;
}

export type AgentPermissionKey =
  | 'readOnly'
  | 'fileEditing'
  | 'terminalExecution'
  | 'browserControl'
  | 'applicationControl';

export interface AgentPermissions {
  readOnly: boolean;
  fileEditing: boolean;
  terminalExecution: boolean;
  browserControl: boolean;
  applicationControl: boolean;
}

export interface LocalProcessInfo {
  processId: string;
  pid: number | null;
  command: string;
  args: string[];
  cwd: string;
  reason: string;
  status: 'running' | 'exited' | 'stopped' | 'error';
  exitCode: number | null;
  startedAt: string;
  endedAt: string | null;
  outputTail: string;
}

export interface LocalAgentStatus {
  connected: boolean;
  authenticated: boolean;
  url: string;
  platform: string;
  arch: string;
  hostname: string;
  isRootBlocked: boolean;
  pid: number | null;
  uptimeSeconds: number;
  permissions: AgentPermissions;
  allowedDirectories: string[];
  runningProcesses: LocalProcessInfo[];
  browserActive: boolean;
  error: string | null;
}

export interface LocalToolBridgeRequest {
  invocationId: string;
  toolId: string;
  toolName: string;
  category: ToolCategory;
  permissionKey: AgentPermissionKey;
  requiresApproval: boolean;
  reason: string;
  riskSummary: string;
  arguments: Record<string, unknown>;
  workspacePath?: string;
}


