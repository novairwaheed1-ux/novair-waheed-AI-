import type { ModelMode, OllamaErrorCode, OllamaModelInfo, OllamaStatus, RuntimeEnvironment } from '../src/types/novair.js';
import { getSettings, markModelSeen } from './db.js';
import { logPipelineDiagnostic } from './logger.js';

export const MODEL_GENERAL = 'sec-analyst:latest';
export const MODEL_CODING = 'qwen3-coder:30b';

export interface ModelRoutingDecision {
  modelId: string;
  mode: ModelMode;
  reason: string;
  available: boolean;
}

const CODING_KEYWORDS = [
  'code',
  'typescript',
  'javascript',
  'python',
  'rust',
  'swift',
  'react',
  'tauri',
  'sql',
  'sqlite',
  'bug',
  'debug',
  'error',
  'stack trace',
  'refactor',
  'function',
  'class',
  'interface',
  'component',
  'api',
  'endpoint',
  'compile',
  'build',
  'cargo',
  'npm',
  'git',
  'algorithm',
  'regex',
  'docker',
  'css',
  'tailwind',
  'architecture',
  'unit test',
  'test suite',
  'كود',
  'برمجة',
  'بايثون',
  'دالة',
  'خطأ',
  'جافاسكريبت',
  'تايبسكريبت',
  'رياكت',
  'تطبيق',
  'موقع',
  'صفحة',
  'مكون',
  'سيرفر',
  'قاعدة بيانات',
  'واجهة',
  'تطوير',
  'مشروع',
  'ابني',
  'صمم',
  'عدل',
  'ملف',
  'ملفات',
  'تصحيح',
  'معاينة',
  'طرفية',
  'باج',
  'كودينج',
];

export function detectServerEnvironment(requestHost?: string): RuntimeEnvironment {
  if (process.env.NOVAIR_FORCE_LOCAL === 'true') {
    return 'local_dev';
  }
  const appUrl = process.env.APP_URL || '';
  const host = (requestHost || '').toLowerCase();
  if (
    Boolean(process.env.K_SERVICE) ||
    Boolean(process.env.CLOUD_RUN_JOB) ||
    appUrl.includes('.run.app') ||
    host.includes('.run.app') ||
    host.includes('googleusercontent.com')
  ) {
    return 'cloud_preview';
  }
  return 'local_dev';
}

export function isLoopbackOrPrivateAddress(parsedUrl: URL): boolean {
  const host = parsedUrl.hostname.toLowerCase();
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '[::1]' ||
    host.endsWith('.local') ||
    host.startsWith('127.') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    host.startsWith('169.254.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  );
}

export function routeModel(
  prompt: string,
  mode: ModelMode,
  availableModels: OllamaModelInfo[],
  hasCodeAttachment = false,
  preferredModel?: string | null,
): ModelRoutingDecision {
  const names = new Set(availableModels.map((m) => m.name));
  const hasSec = names.has(MODEL_GENERAL) || Array.from(names).some((n) => n.startsWith('sec-analyst'));
  const hasCoder = names.has(MODEL_CODING) || Array.from(names).some((n) => n.startsWith('qwen3-coder'));

  if (preferredModel && preferredModel.trim()) {
    const cleanPref = preferredModel.trim();
    const matched = availableModels.find(
      (m) => m.name === cleanPref || m.name.startsWith(`${cleanPref}:`),
    );
    if (matched) {
      return {
        modelId: matched.name,
        mode,
        reason: `Manual model selected (${matched.name})`,
        available: true,
      };
    }
    return {
      modelId: cleanPref,
      mode,
      reason: `Selected model "${cleanPref}" is not installed in local Ollama`,
      available: false,
    };
  }

  const resolveGeneral = (): { id: string; found: boolean } => {
    if (names.has(MODEL_GENERAL)) return { id: MODEL_GENERAL, found: true };
    const match = availableModels.find((m) => m.name.startsWith('sec-analyst'));
    if (match) return { id: match.name, found: true };
    if (availableModels.length > 0) return { id: availableModels[0].name, found: true };
    return { id: MODEL_GENERAL, found: false };
  };

  const resolveCoding = (): { id: string; found: boolean } => {
    if (names.has(MODEL_CODING)) return { id: MODEL_CODING, found: true };
    const match = availableModels.find((m) => m.name.startsWith('qwen3-coder'));
    if (match) return { id: match.name, found: true };
    if (hasSec) return resolveGeneral();
    if (availableModels.length > 0) return { id: availableModels[0].name, found: true };
    return { id: MODEL_CODING, found: false };
  };

  if (mode === 'general') {
    const target = resolveGeneral();
    return {
      modelId: target.id,
      mode,
      reason: hasSec ? `General Mode selected (${target.id})` : `General Mode routed to ${target.id}`,
      available: target.found,
    };
  }

  if (mode === 'coding') {
    const target = resolveCoding();
    return {
      modelId: target.id,
      mode,
      reason: hasCoder ? `Coding Mode selected (${target.id})` : `Coding Mode routed to ${target.id}`,
      available: target.found,
    };
  }

  const lower = prompt.toLowerCase();
  const hasCodeFence = prompt.includes('```');
  const matchedKeywords = CODING_KEYWORDS.filter((kw) => lower.includes(kw));

  if (hasCodeFence || hasCodeAttachment || matchedKeywords.length >= 1) {
    const target = resolveCoding();
    return {
      modelId: target.id,
      mode: 'auto',
      reason: hasCoder
        ? `Auto-routed to ${target.id} (technical/coding intent detected)`
        : `Technical intent detected; routed to available model ${target.id}`,
      available: target.found,
    };
  }

  const target = resolveGeneral();
  return {
    modelId: target.id,
    mode: 'auto',
    reason: hasSec
      ? `Auto-routed to ${target.id} (general reasoning & planning)`
      : `General intent detected; routed to available model ${target.id}`,
    available: target.found,
  };
}

function normalizeBaseUrl(rawUrl: string): URL {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  const parsed = new URL(trimmed);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Ollama base URL must use http:// or https:// protocol.');
  }
  return parsed;
}

function classifyOllamaError(err: unknown, baseUrl: string): {
  errorCode: OllamaErrorCode;
  statusLabel: string;
  error: string;
  hint: string;
} {
  const errObj = err as { name?: string; message?: string; status?: number; cause?: { code?: string; message?: string } };
  const causeCode = errObj?.cause?.code || '';
  const msg = errObj?.message || '';

  if (typeof errObj?.status === 'number') {
    return {
      errorCode: 'SERVER_ERROR',
      statusLabel: `Ollama Error (HTTP ${errObj.status})`,
      error: msg || `Ollama returned HTTP ${errObj.status}`,
      hint: 'Check Ollama logs on your Mac or verify the configured endpoint URL.',
    };
  }

  if (errObj?.name === 'AbortError' || causeCode === 'ETIMEDOUT' || msg.includes('Timed out')) {
    return {
      errorCode: 'OLLAMA_TIMEOUT',
      statusLabel: 'Ollama Starting / Timeout',
      error: `Timed out waiting for Ollama at ${baseUrl}.`,
      hint: 'Ollama may still be starting up or loading a 30.5B model. Wait a few seconds and click Retry Connection.',
    };
  }

  if (causeCode === 'ECONNREFUSED' || msg.includes('ECONNREFUSED')) {
    return {
      errorCode: 'OLLAMA_OFFLINE',
      statusLabel: 'Ollama Not Running',
      error: `Connection refused at ${baseUrl}.`,
      hint: 'Start the local Ollama daemon on your Mac (`ollama serve` or launch the Ollama app), then click Retry Connection.',
    };
  }

  return {
    errorCode: 'NETWORK_ERROR',
    statusLabel: 'Ollama Unreachable',
    error: `Unable to reach Ollama at ${baseUrl}${causeCode ? ` (${causeCode})` : ''}.`,
    hint: 'Ensure Ollama is running locally and OLLAMA_BASE_URL points to http://localhost:11434.',
  };
}

export async function getOllamaStatus(
  overrideUrl?: string,
  requestHost?: string,
  requestId = 'probe',
): Promise<OllamaStatus> {
  const settings = getSettings();
  const checkedAt = new Date().toISOString();
  const environment = detectServerEnvironment(requestHost);
  const rawUrl = overrideUrl || settings.ollamaBaseUrl;

  let parsedUrl: URL;
  try {
    parsedUrl = normalizeBaseUrl(rawUrl);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid Ollama URL';
    logPipelineDiagnostic({
      requestId,
      stage: 'ollama_probe',
      environment,
      apiEndpoint: `${rawUrl}/api/tags`,
      httpStatus: null,
      ollamaStatus: 'INVALID_URL',
      error: message,
      stack: err instanceof Error ? err.stack ?? null : null,
    });
    return {
      connected: false,
      environment,
      statusLabel: 'Invalid Ollama URL',
      baseUrl: rawUrl,
      version: null,
      availableModels: [],
      runningModels: [],
      secAnalystAvailable: false,
      qwenCoderAvailable: false,
      errorCode: 'INVALID_URL',
      error: message,
      hint: 'Set Ollama API Endpoint to http://localhost:11434 in Settings.',
      checkedAt,
    };
  }

  const baseUrl = parsedUrl.toString().replace(/\/+$/, '');

  // Security & Preview Mode guard:
  // Inside cloud preview, never attempt SSRF/loopback calls to localhost or private IPs.
  if (environment === 'cloud_preview' && isLoopbackOrPrivateAddress(parsedUrl)) {
    logPipelineDiagnostic({
      requestId,
      stage: 'ollama_probe',
      environment: 'cloud_preview',
      apiEndpoint: `${baseUrl}/api/tags`,
      httpStatus: null,
      ollamaStatus: 'CLOUD_PREVIEW_NO_LOCAL_OLLAMA',
      meta: { reason: 'cloud_preview_guard_skipped_localhost' },
    });
    return {
      connected: false,
      environment: 'cloud_preview',
      statusLabel: 'Local Ollama unavailable in cloud preview',
      baseUrl,
      version: null,
      availableModels: [],
      runningModels: [],
      secAnalystAvailable: false,
      qwenCoderAvailable: false,
      errorCode: 'CLOUD_PREVIEW_NO_LOCAL_OLLAMA',
      error: 'Local Ollama unavailable in cloud preview',
      hint: `This cloud preview cannot access ${baseUrl} on your Mac. Export the project to VS Code and run locally (npm run dev or npm run tauri:dev) with Ollama running.`,
      checkedAt,
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);

  try {
    const [tagsRes, psRes, verRes] = await Promise.all([
      fetch(`${baseUrl}/api/tags`, { signal: controller.signal }),
      fetch(`${baseUrl}/api/ps`, { signal: controller.signal }).catch(() => null),
      fetch(`${baseUrl}/api/version`, { signal: controller.signal }).catch(() => null),
    ]);

    if (!tagsRes.ok) {
      throw Object.assign(new Error(`Ollama returned HTTP ${tagsRes.status} from /api/tags`), {
        status: tagsRes.status,
      });
    }

    const tagsData = (await tagsRes.json()) as {
      models?: Array<{
        name: string;
        size?: number;
        digest?: string;
        modified_at?: string;
        details?: OllamaModelInfo['details'];
      }>;
    };

    const psData =
      psRes && psRes.ok
        ? ((await psRes.json()) as {
            models?: Array<{ name: string; size?: number; digest?: string; expires_at?: string; context_length?: number }>;
          })
        : { models: [] };

    const verData = verRes && verRes.ok ? ((await verRes.json()) as { version?: string }) : null;

    const runningNames = new Set((psData.models ?? []).map((m) => m.name));
    const availableModels: OllamaModelInfo[] = (tagsData.models ?? []).map((m) => ({
      name: m.name,
      size: m.size ?? 0,
      digest: m.digest ?? '',
      modifiedAt: m.modified_at ?? '',
      details: m.details,
      loadedInMemory: runningNames.has(m.name),
    }));

    const runningModels: OllamaModelInfo[] = (psData.models ?? []).map((m) => ({
      name: m.name,
      size: m.size ?? 0,
      digest: m.digest ?? '',
      modifiedAt: m.expires_at ?? '',
      loadedInMemory: true,
      contextLength: m.context_length,
    }));

    if (availableModels.length > 0) {
      markModelSeen(availableModels.map((m) => m.name));
    }

    const secAnalystAvailable = availableModels.some((m) => m.name === MODEL_GENERAL || m.name.startsWith('sec-analyst'));
    const qwenCoderAvailable = availableModels.some((m) => m.name === MODEL_CODING || m.name.startsWith('qwen3-coder'));

    if (!secAnalystAvailable && !qwenCoderAvailable) {
      return {
        connected: true,
        environment,
        statusLabel: 'Ollama Connected · Models Missing',
        baseUrl,
        version: verData?.version ?? null,
        availableModels,
        runningModels,
        secAnalystAvailable,
        qwenCoderAvailable,
        errorCode: 'MODEL_NOT_FOUND',
        error: 'Neither sec-analyst:latest nor qwen3-coder:30b was found in Ollama.',
        hint: 'Run `ollama list` on your Mac to confirm sec-analyst:latest and qwen3-coder:30b are available.',
        checkedAt,
      };
    }

    logPipelineDiagnostic({
      requestId,
      stage: 'ollama_probe',
      environment,
      apiEndpoint: `${baseUrl}/api/tags`,
      httpStatus: tagsRes.status,
      ollamaStatus: 'connected',
      meta: { availableModels: availableModels.map((m) => m.name), runningModels: runningModels.map((m) => m.name) },
    });

    return {
      connected: true,
      environment,
      statusLabel: 'Ollama Ready',
      baseUrl,
      version: verData?.version ?? null,
      availableModels,
      runningModels,
      secAnalystAvailable,
      qwenCoderAvailable,
      errorCode: null,
      error: null,
      hint: null,
      checkedAt,
    };
  } catch (err) {
    const classified = classifyOllamaError(err, baseUrl);
    logPipelineDiagnostic({
      requestId,
      stage: 'ollama_probe',
      environment,
      apiEndpoint: `${baseUrl}/api/tags`,
      httpStatus: (err as { status?: number })?.status ?? null,
      ollamaStatus: classified.errorCode,
      error: classified.error,
      stack: err instanceof Error ? err.stack ?? null : null,
    });
    return {
      connected: false,
      environment,
      statusLabel: classified.statusLabel,
      baseUrl,
      version: null,
      availableModels: [],
      runningModels: [],
      secAnalystAvailable: false,
      qwenCoderAvailable: false,
      errorCode: classified.errorCode,
      error: classified.error,
      hint: classified.hint,
      checkedAt,
    };
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Ensures we never silently keep two 30.5B models loaded simultaneously.
 * Before loading targetModel, sends keep_alive: 0 to any other currently loaded model.
 */
export async function enforceSingleLoadedModel(baseUrl: string, targetModel: string, runningModels: OllamaModelInfo[]): Promise<string[]> {
  const unloaded: string[] = [];
  for (const running of runningModels) {
    if (running.name !== targetModel) {
      try {
        await fetch(`${baseUrl}/api/generate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ model: running.name, keep_alive: 0 }),
          signal: AbortSignal.timeout(4000),
        });
        unloaded.push(running.name);
      } catch {
        // Best effort unload; do not fail inference if unload ping fails
      }
    }
  }
  return unloaded;
}

export interface OllamaChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  tool_calls?: Array<{
    function: {
      name: string;
      arguments: Record<string, unknown> | string;
    };
  }>;
}

export interface OllamaToolSchema {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export interface StreamChatOptions {
  requestId?: string;
  environment?: RuntimeEnvironment;
  baseUrl: string;
  model: string;
  messages: OllamaChatMessage[];
  tools?: OllamaToolSchema[];
  temperature: number;
  numCtx: number;
  keepAlive: string;
  signal: AbortSignal;
  onToken: (token: string) => void;
  onThinking?: (thinkingChunk: string) => void;
  onToolCalls?: (calls: Array<{ name: string; arguments: Record<string, unknown>; malformed?: string }>) => void;
}

export async function streamOllamaChat(opts: StreamChatOptions): Promise<{
  fullText: string;
  thinkingText: string;
  toolCalls: Array<{ name: string; arguments: Record<string, unknown>; malformed?: string }>;
  doneReason?: string;
  evalCount?: number;
  promptEvalCount?: number;
  streamingEventsReceived: number;
}> {
  const requestId = opts.requestId || 'ollama-chat';
  const environment = opts.environment || detectServerEnvironment();
  const baseUrl = normalizeBaseUrl(opts.baseUrl).toString().replace(/\/+$/, '');
  const endpoint = `${baseUrl}/api/chat`;
  const body: Record<string, unknown> = {
    model: opts.model,
    messages: opts.messages,
    stream: true,
    keep_alive: opts.keepAlive,
    options: {
      temperature: opts.temperature,
      num_ctx: opts.numCtx,
    },
  };

  if (opts.tools && opts.tools.length > 0) {
    body.tools = opts.tools;
  }

  logPipelineDiagnostic({
    requestId,
    stage: 'ollama_request',
    environment,
    selectedModel: opts.model,
    apiEndpoint: endpoint,
    ollamaStatus: 'sending',
    meta: { messageCount: opts.messages.length, toolCount: opts.tools?.length ?? 0 },
  });

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: opts.signal,
    });
  } catch (err) {
    const classified = classifyOllamaError(err, baseUrl);
    logPipelineDiagnostic({
      requestId,
      stage: 'stream_error',
      environment,
      selectedModel: opts.model,
      apiEndpoint: endpoint,
      httpStatus: null,
      ollamaStatus: classified.errorCode,
      error: `${classified.error} ${classified.hint}`,
      stack: err instanceof Error ? err.stack ?? null : null,
    });
    throw Object.assign(new Error(`${classified.error} ${classified.hint}`), {
      errorCode: classified.errorCode,
      cause: err,
    });
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    const msg = `Ollama /api/chat returned HTTP ${response.status}: ${errText || response.statusText}`;
    logPipelineDiagnostic({
      requestId,
      stage: 'stream_error',
      environment,
      selectedModel: opts.model,
      apiEndpoint: endpoint,
      httpStatus: response.status,
      ollamaStatus: 'SERVER_ERROR',
      error: msg,
    });
    throw Object.assign(new Error(msg), { status: response.status, errorCode: 'SERVER_ERROR' as OllamaErrorCode });
  }

  if (!response.body) {
    const msg = 'Ollama returned an empty response stream.';
    logPipelineDiagnostic({
      requestId,
      stage: 'stream_error',
      environment,
      selectedModel: opts.model,
      apiEndpoint: endpoint,
      httpStatus: response.status,
      ollamaStatus: 'SERVER_ERROR',
      error: msg,
    });
    throw new Error(msg);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let fullText = '';
  let thinkingText = '';
  let doneReason: string | undefined;
  let evalCount: number | undefined;
  let promptEvalCount: number | undefined;
  let streamingEventsReceived = 0;
  const collectedToolCalls: Array<{ name: string; arguments: Record<string, unknown>; malformed?: string }> = [];

  const processNdjsonLine = (rawLine: string) => {
    const trimmed = rawLine.trim();
    if (!trimmed) return;

    let chunk: {
      error?: string;
      done?: boolean;
      done_reason?: string;
      eval_count?: number;
      prompt_eval_count?: number;
      message?: {
        content?: string;
        thinking?: string;
        tool_calls?: Array<{
          function?: {
            name?: string;
            arguments?: unknown;
          };
        }>;
      };
    };

    try {
      chunk = JSON.parse(trimmed);
    } catch {
      return;
    }

    streamingEventsReceived += 1;

    if (chunk.error) {
      throw new Error(`Ollama stream error: ${chunk.error}`);
    }

    if (chunk.message?.thinking) {
      thinkingText += chunk.message.thinking;
      opts.onThinking?.(chunk.message.thinking);
    }

    if (chunk.message?.content) {
      fullText += chunk.message.content;
      opts.onToken(chunk.message.content);
    }

    if (Array.isArray(chunk.message?.tool_calls) && chunk.message.tool_calls.length > 0) {
      for (const tc of chunk.message.tool_calls) {
        const fnName = tc.function?.name;
        if (!fnName) continue;

        const rawArgs = tc.function?.arguments;
        if (typeof rawArgs === 'string') {
          try {
            const parsed = JSON.parse(rawArgs) as Record<string, unknown>;
            collectedToolCalls.push({ name: fnName, arguments: parsed });
          } catch {
            collectedToolCalls.push({ name: fnName, arguments: {}, malformed: rawArgs });
          }
        } else if (rawArgs && typeof rawArgs === 'object') {
          collectedToolCalls.push({ name: fnName, arguments: rawArgs as Record<string, unknown> });
        } else {
          collectedToolCalls.push({ name: fnName, arguments: {} });
        }
      }
    }

    if (chunk.done) {
      doneReason = chunk.done_reason;
      evalCount = chunk.eval_count;
      promptEvalCount = chunk.prompt_eval_count;
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        processNdjsonLine(line);
      }
    }

    buffer += decoder.decode();
    if (buffer.trim()) {
      for (const line of buffer.split('\n')) {
        processNdjsonLine(line);
      }
    }
  } catch (err) {
    logPipelineDiagnostic({
      requestId,
      stage: 'stream_error',
      environment,
      selectedModel: opts.model,
      apiEndpoint: endpoint,
      httpStatus: response.status,
      ollamaStatus: 'stream_aborted_or_failed',
      streamingEventsReceived,
      error: err instanceof Error ? err.message : String(err),
      stack: err instanceof Error ? err.stack ?? null : null,
    });
    throw err;
  }

  // If Qwen3 emitted only thinking output without a final content block, surface it safely
  if (!fullText.trim() && thinkingText.trim() && collectedToolCalls.length === 0) {
    fullText = thinkingText.trim();
    opts.onToken(fullText);
  }

  if (collectedToolCalls.length > 0 && opts.onToolCalls) {
    opts.onToolCalls(collectedToolCalls);
  }

  logPipelineDiagnostic({
    requestId,
    stage: 'stream_complete',
    environment,
    selectedModel: opts.model,
    apiEndpoint: endpoint,
    httpStatus: response.status,
    ollamaStatus: doneReason || 'done',
    streamingEventsReceived,
    meta: { fullTextLength: fullText.length, thinkingLength: thinkingText.length, toolCallCount: collectedToolCalls.length, evalCount },
  });

  return {
    fullText,
    thinkingText,
    toolCalls: collectedToolCalls,
    doneReason,
    evalCount,
    promptEvalCount,
    streamingEventsReceived,
  };
}
