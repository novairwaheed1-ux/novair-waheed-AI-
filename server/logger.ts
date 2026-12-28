import type { RuntimeEnvironment } from '../src/types/novair.js';

export interface PipelineDiagnosticLog {
  timestamp: string;
  requestId: string;
  stage:
    | 'request_received'
    | 'env_detected'
    | 'ollama_probe'
    | 'model_routed'
    | 'model_switch'
    | 'ollama_request'
    | 'stream_chunk'
    | 'stream_complete'
    | 'stream_error';
  environment: RuntimeEnvironment;
  selectedModel?: string | null;
  apiEndpoint: string;
  httpStatus?: number | null;
  ollamaStatus?: string | null;
  streamingEventsReceived?: number;
  error?: string | null;
  stack?: string | null;
  meta?: Record<string, unknown>;
}

const MAX_RECENT_LOGS = 60;
const recentLogs: PipelineDiagnosticLog[] = [];

export function logPipelineDiagnostic(entry: Omit<PipelineDiagnosticLog, 'timestamp'>): PipelineDiagnosticLog {
  const record: PipelineDiagnosticLog = {
    timestamp: new Date().toISOString(),
    ...entry,
  };

  recentLogs.unshift(record);
  if (recentLogs.length > MAX_RECENT_LOGS) {
    recentLogs.length = MAX_RECENT_LOGS;
  }

  const isExpectedPreviewNotice = record.ollamaStatus === 'CLOUD_PREVIEW_NO_LOCAL_OLLAMA';
  const line = JSON.stringify(
    isExpectedPreviewNotice ? { ...record, error: undefined, stack: undefined } : record,
  );
  if ((record.stage === 'stream_error' || record.error) && !isExpectedPreviewNotice) {
    console.error(`[NOVAIR-DIAG] ${line}`);
  } else {
    console.log(`[NOVAIR-DIAG] ${line}`);
  }

  return record;
}

export function getRecentPipelineDiagnostics(limit = 20): PipelineDiagnosticLog[] {
  return recentLogs.slice(0, Math.max(1, Math.min(limit, MAX_RECENT_LOGS)));
}
