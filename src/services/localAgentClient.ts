import type {
  AgentPermissions,
  LocalAgentStatus,
  LocalProcessInfo,
  LocalToolBridgeRequest,
} from '../types/novair';

export interface LocalAgentHealth {
  ok: boolean;
  service: string;
  platform: string;
  arch: string;
  hostname: string;
  port: number;
  uptimeSeconds: number;
}

export interface LocalToolExecutionPayload {
  ok: boolean;
  output?: unknown;
  error?: string;
  durationMs: number;
  approvalStatus: 'auto_approved' | 'approved' | 'denied';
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
}

export interface ProcessStreamEvent {
  type: 'process_started' | 'process_output' | 'process_exit';
  processId: string;
  chunk?: string;
  stream?: 'stdout' | 'stderr';
  info: LocalProcessInfo;
}

const DEFAULT_AGENT_URL = 'http://127.0.0.1:47719';

function createDisconnectedStatus(url: string, error: string | null = null): LocalAgentStatus {
  return {
    connected: false,
    authenticated: false,
    url,
    platform: 'unknown',
    arch: 'unknown',
    hostname: 'localhost',
    isRootBlocked: false,
    pid: null,
    uptimeSeconds: 0,
    permissions: {
      readOnly: true,
      fileEditing: false,
      terminalExecution: false,
      browserControl: false,
      applicationControl: false,
    },
    allowedDirectories: [],
    runningProcesses: [],
    browserActive: false,
    error,
  };
}

class LocalAgentClient {
  private baseUrl = DEFAULT_AGENT_URL;
  // Strictly held in JS memory only (never localStorage or sessionStorage)
  private sessionToken: string | null = null;
  private status: LocalAgentStatus = createDisconnectedStatus(DEFAULT_AGENT_URL);
  private ws: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private shouldReconnect = false;

  private readonly statusListeners = new Set<(status: LocalAgentStatus) => void>();
  private readonly processListeners = new Set<(evt: ProcessStreamEvent) => void>();

  getStatus(): LocalAgentStatus {
    return this.status;
  }

  getBaseUrl(): string {
    return this.baseUrl;
  }

  isPaired(): boolean {
    return Boolean(this.sessionToken && this.status.connected && this.status.authenticated);
  }

  setBaseUrl(nextUrl: string) {
    const cleaned = nextUrl.trim().replace(/\/+$/, '');
    if (!cleaned.startsWith('http://127.0.0.1:') && !cleaned.startsWith('http://localhost:')) {
      throw new Error('NOVAIR Local Agent URL must use loopback http://127.0.0.1:<port> or http://localhost:<port>.');
    }
    if (cleaned !== this.baseUrl) {
      this.disconnect();
      this.baseUrl = cleaned;
      this.status = createDisconnectedStatus(cleaned);
      this.emitStatus();
    }
  }

  subscribeStatus(listener: (status: LocalAgentStatus) => void): () => void {
    this.statusListeners.add(listener);
    listener(this.status);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  subscribeProcessEvents(listener: (evt: ProcessStreamEvent) => void): () => void {
    this.processListeners.add(listener);
    return () => {
      this.processListeners.delete(listener);
    };
  }

  private emitStatus() {
    for (const listener of this.statusListeners) {
      listener(this.status);
    }
  }

  private async request<T>(path: string, init?: RequestInit, requireAuth = true): Promise<T> {
    if (requireAuth && !this.sessionToken) {
      throw new Error('NOVAIR Local Agent is not paired yet.');
    }
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...((init?.headers as Record<string, string>) || {}),
    };
    if (requireAuth && this.sessionToken) {
      headers.Authorization = `Bearer ${this.sessionToken}`;
    }

    const res = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers,
    });
    const body = await res.json().catch(() => ({ error: res.statusText }));
    if (!res.ok) {
      if (res.status === 401 && requireAuth) {
        this.sessionToken = null;
        this.status = {
          ...this.status,
          connected: false,
          authenticated: false,
          error: 'Local Agent session expired. Enter the current Pairing Code to reconnect.',
        };
        this.emitStatus();
      }
      throw new Error((body as { error?: string }).error || `Local Agent HTTP ${res.status}`);
    }
    return body as T;
  }

  async probeHealth(): Promise<LocalAgentHealth | null> {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1800);
      const res = await fetch(`${this.baseUrl}/agent/health`, { signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) return null;
      return (await res.json()) as LocalAgentHealth;
    } catch {
      return null;
    }
  }

  async pair(pairingCode: string, customUrl?: string): Promise<LocalAgentStatus> {
    if (customUrl) {
      this.setBaseUrl(customUrl);
    }
    const res = await this.request<{ ok: boolean; token: string; status: LocalAgentStatus }>(
      '/agent/pair',
      {
        method: 'POST',
        body: JSON.stringify({ pairingCode: pairingCode.trim() }),
      },
      false,
    );
    this.sessionToken = res.token;
    this.status = { ...res.status, connected: true, authenticated: true, error: null };
    this.shouldReconnect = true;
    this.emitStatus();
    this.connectWebSocket();
    return this.status;
  }

  disconnect() {
    this.shouldReconnect = false;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.sessionToken = null;
    this.status = createDisconnectedStatus(this.baseUrl);
    this.emitStatus();
  }

  async refreshStatus(): Promise<LocalAgentStatus> {
    if (!this.sessionToken) {
      const health = await this.probeHealth();
      if (!health) {
        this.status = createDisconnectedStatus(this.baseUrl, null);
      } else {
        this.status = {
          ...createDisconnectedStatus(this.baseUrl, 'Detected running Local Agent — enter Pairing Code to link.'),
          platform: health.platform,
          arch: health.arch,
          hostname: health.hostname,
          uptimeSeconds: health.uptimeSeconds,
        };
      }
      this.emitStatus();
      return this.status;
    }

    try {
      const next = await this.request<LocalAgentStatus>('/agent/status');
      this.status = { ...next, connected: true, authenticated: true, error: null };
      this.emitStatus();
      return this.status;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach Local Agent';
      this.status = { ...this.status, connected: false, error: msg };
      this.emitStatus();
      return this.status;
    }
  }

  private connectWebSocket() {
    if (!this.sessionToken) return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    const wsUrl = this.baseUrl.replace(/^http/i, 'ws') + '/ws';
    const ws = new WebSocket(wsUrl);
    this.ws = ws;

    ws.onopen = () => {
      if (this.sessionToken) {
        ws.send(JSON.stringify({ type: 'auth', token: this.sessionToken }));
      }
    };

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(String(event.data)) as {
          type?: string;
          status?: LocalAgentStatus;
          processId?: string;
          chunk?: string;
          stream?: 'stdout' | 'stderr';
          info?: LocalProcessInfo;
        };

        if ((data.type === 'auth_ok' || data.type === 'status_update' || data.type === 'pong') && data.status) {
          this.status = { ...data.status, connected: true, authenticated: true, error: null };
          this.emitStatus();
          return;
        }

        if (
          (data.type === 'process_started' || data.type === 'process_output' || data.type === 'process_exit') &&
          data.processId &&
          data.info
        ) {
          const updatedList = [
            data.info,
            ...this.status.runningProcesses.filter((p) => p.processId !== data.processId),
          ].slice(0, 20);
          this.status = { ...this.status, runningProcesses: updatedList };
          this.emitStatus();

          const procEvent: ProcessStreamEvent = {
            type: data.type,
            processId: data.processId,
            chunk: data.chunk,
            stream: data.stream,
            info: data.info,
          };
          for (const listener of this.processListeners) {
            listener(procEvent);
          }
        }
      } catch {
        // Ignore malformed frame
      }
    };

    ws.onclose = () => {
      this.ws = null;
      if (this.shouldReconnect && this.sessionToken) {
        this.status = {
          ...this.status,
          connected: false,
          error: 'Local Agent connection interrupted. Reconnecting...',
        };
        this.emitStatus();
        this.reconnectTimer = setTimeout(() => {
          this.connectWebSocket();
        }, 2500);
      }
    };
  }

  async updatePermissions(patch: Partial<AgentPermissions>): Promise<LocalAgentStatus> {
    const res = await this.request<{ ok: boolean; status: LocalAgentStatus }>('/agent/permissions', {
      method: 'POST',
      body: JSON.stringify(patch),
    });
    this.status = { ...res.status, connected: true, authenticated: true, error: null };
    this.emitStatus();
    return this.status;
  }

  async addWorkspace(dirPath: string): Promise<LocalAgentStatus> {
    const res = await this.request<{ ok: boolean; status: LocalAgentStatus }>('/agent/workspaces', {
      method: 'POST',
      body: JSON.stringify({ path: dirPath }),
    });
    this.status = { ...res.status, connected: true, authenticated: true, error: null };
    this.emitStatus();
    return this.status;
  }

  async removeWorkspace(dirPath: string): Promise<LocalAgentStatus> {
    const res = await this.request<{ ok: boolean; status: LocalAgentStatus }>('/agent/workspaces', {
      method: 'DELETE',
      body: JSON.stringify({ path: dirPath }),
    });
    this.status = { ...res.status, connected: true, authenticated: true, error: null };
    this.emitStatus();
    return this.status;
  }

  async stopProcess(processId: string): Promise<LocalProcessInfo> {
    const res = await this.request<{ ok: boolean; process: LocalProcessInfo }>(
      `/agent/terminal/${encodeURIComponent(processId)}/stop`,
      { method: 'POST' },
    );
    await this.refreshStatus();
    return res.process;
  }

  async readProcessLogs(processId: string): Promise<{ info: LocalProcessInfo; logs: string }> {
    return this.request<{ info: LocalProcessInfo; logs: string }>(
      `/agent/terminal/${encodeURIComponent(processId)}/logs`,
    );
  }

  async stopAgentService(): Promise<void> {
    await this.request('/agent/stop', { method: 'POST' }).catch(() => {});
    this.disconnect();
  }

  async previewDiffIfApplicable(req: LocalToolBridgeRequest): Promise<string | undefined> {
    if (!this.isPaired()) return undefined;
    try {
      if (req.toolId === 'file_edit') {
        const res = await this.request<{ diffPreview?: string }>('/agent/files/edit', {
          method: 'POST',
          body: JSON.stringify({
            path: String(req.arguments.path ?? ''),
            search: typeof req.arguments.search === 'string' ? req.arguments.search : undefined,
            content: String(req.arguments.content ?? ''),
            baseDir: req.workspacePath && req.workspacePath !== '.' ? req.workspacePath : undefined,
            dryRun: true,
          }),
        });
        return res.diffPreview;
      }
      if (req.toolId === 'file_create') {
        const p = String(req.arguments.path ?? '');
        const content = String(req.arguments.content ?? '');
        const lines = content
          .split('\n')
          .slice(0, 40)
          .map((l, idx) => `+ ${idx + 1}: ${l}`);
        return `+++ b/${p}\n${lines.join('\n')}`;
      }
    } catch {
      return undefined;
    }
    return undefined;
  }

  async executeLocalTool(
    req: LocalToolBridgeRequest,
    approvalStatus: 'auto_approved' | 'approved' | 'denied',
  ): Promise<LocalToolExecutionPayload> {
    if (approvalStatus === 'denied') {
      return {
        ok: false,
        error: 'Execution denied by user.',
        durationMs: 0,
        approvalStatus: 'denied',
      };
    }

    if (!this.isPaired()) {
      return {
        ok: false,
        error: 'NOVAIR Local Agent is not connected or paired.',
        durationMs: 0,
        approvalStatus,
      };
    }

    const startedAt = performance.now();
    const args = req.arguments;
    const baseDir = req.workspacePath && req.workspacePath !== '.' ? req.workspacePath : undefined;

    try {
      switch (req.toolId) {
        case 'terminal_exec':
        case 'terminal_start_server': {
          const command = String(args.command ?? '');
          const cmdArgs = Array.isArray(args.args) ? args.args.map((a) => String(a)) : [];
          const cwd = String(args.cwd ?? '.');
          const reason = String(args.reason ?? req.reason ?? 'Requested by NOVAIR Agent');
          const background = req.toolId === 'terminal_start_server' || Boolean(args.background);
          const timeoutMs = typeof args.timeoutMs === 'number' ? args.timeoutMs : undefined;

          const data = await this.request<{ info: LocalProcessInfo; stdout: string; stderr: string }>(
            '/agent/terminal/exec',
            {
              method: 'POST',
              body: JSON.stringify({ command, args: cmdArgs, cwd, reason, background, timeoutMs }),
            },
          );
          await this.refreshStatus();
          return {
            ok: data.info.status !== 'error' && (data.info.exitCode === null || data.info.exitCode === 0),
            output: data,
            durationMs: Math.round(performance.now() - startedAt),
            approvalStatus,
            command,
            args: cmdArgs,
            reason,
            cwd: data.info.cwd,
            stdout: data.stdout,
            stderr: data.stderr,
            exitCode: data.info.exitCode,
            processId: data.info.processId,
            error:
              data.info.exitCode && data.info.exitCode !== 0
                ? `Command exited with code ${data.info.exitCode}`
                : undefined,
          };
        }

        case 'terminal_read_logs': {
          const processId = String(args.processId ?? '');
          const data = await this.readProcessLogs(processId);
          return {
            ok: true,
            output: data,
            durationMs: Math.round(performance.now() - startedAt),
            approvalStatus,
            command: `${data.info.command} ${data.info.args.join(' ')}`.trim(),
            cwd: data.info.cwd,
            reason: data.info.reason,
            stdout: data.logs,
            exitCode: data.info.exitCode,
            processId: data.info.processId,
          };
        }

        case 'terminal_stop_process': {
          const processId = String(args.processId ?? '');
          const proc = await this.stopProcess(processId);
          return {
            ok: true,
            output: proc,
            durationMs: Math.round(performance.now() - startedAt),
            approvalStatus,
            processId: proc.processId,
            exitCode: proc.exitCode,
          };
        }

        case 'app_list':
        case 'sys_list_apps': {
          const data = await this.request('/agent/apps');
          return {
            ok: true,
            output: data,
            durationMs: Math.round(performance.now() - startedAt),
            approvalStatus,
          };
        }

        case 'app_status': {
          const name = String(args.appName ?? '');
          const data = await this.request(`/agent/apps/status?name=${encodeURIComponent(name)}`);
          return {
            ok: true,
            output: data,
            durationMs: Math.round(performance.now() - startedAt),
            approvalStatus,
          };
        }

        case 'app_open':
        case 'sys_open_app': {
          const appName = String(args.appName ?? '');
          const targetPath = typeof args.targetPath === 'string' ? args.targetPath : undefined;
          const data = await this.request('/agent/apps/open', {
            method: 'POST',
            body: JSON.stringify({ appName, targetPath }),
          });
          return {
            ok: true,
            output: data,
            durationMs: Math.round(performance.now() - startedAt),
            approvalStatus,
          };
        }

        case 'browser_auto_open': {
          const data = await this.request('/agent/browser/open', {
            method: 'POST',
            body: JSON.stringify({ url: String(args.url ?? '') }),
          });
          return {
            ok: true,
            output: data,
            durationMs: Math.round(performance.now() - startedAt),
            approvalStatus,
          };
        }

        case 'browser_auto_content': {
          const data = await this.request('/agent/browser/content');
          return {
            ok: true,
            output: data,
            durationMs: Math.round(performance.now() - startedAt),
            approvalStatus,
          };
        }

        case 'browser_auto_click': {
          const data = await this.request('/agent/browser/click', {
            method: 'POST',
            body: JSON.stringify({ selector: String(args.selector ?? '') }),
          });
          return {
            ok: true,
            output: data,
            durationMs: Math.round(performance.now() - startedAt),
            approvalStatus,
          };
        }

        case 'browser_auto_type': {
          const data = await this.request('/agent/browser/type', {
            method: 'POST',
            body: JSON.stringify({
              selector: String(args.selector ?? ''),
              text: String(args.text ?? ''),
              pressEnter: Boolean(args.pressEnter),
            }),
          });
          return {
            ok: true,
            output: data,
            durationMs: Math.round(performance.now() - startedAt),
            approvalStatus,
          };
        }

        case 'browser_auto_fill': {
          const data = await this.request('/agent/browser/fill', {
            method: 'POST',
            body: JSON.stringify({
              fields: Array.isArray(args.fields) ? args.fields : [],
              submitSelector: typeof args.submitSelector === 'string' ? args.submitSelector : undefined,
            }),
          });
          return {
            ok: true,
            output: data,
            durationMs: Math.round(performance.now() - startedAt),
            approvalStatus,
          };
        }

        case 'browser_auto_screenshot': {
          const data = await this.request<{
            ok: boolean;
            url: string;
            title: string;
            mimeType: string;
            base64: string;
          }>('/agent/browser/screenshot', { method: 'POST' });
          return {
            ok: true,
            output: { url: data.url, title: data.title, captured: true },
            durationMs: Math.round(performance.now() - startedAt),
            approvalStatus,
            screenshotBase64: data.base64,
            screenshotUrl: data.url,
          };
        }

        case 'file_list_dir': {
          const relPath = typeof args.path === 'string' ? args.path : '.';
          const params = new URLSearchParams({ path: relPath });
          if (baseDir) params.set('baseDir', baseDir);
          const data = await this.request(`/agent/files/list?${params.toString()}`);
          return { ok: true, output: data, durationMs: Math.round(performance.now() - startedAt), approvalStatus };
        }

        case 'file_read': {
          const relPath = String(args.path ?? '');
          const params = new URLSearchParams({ path: relPath });
          if (baseDir) params.set('baseDir', baseDir);
          const data = await this.request(`/agent/files/read?${params.toString()}`);
          return { ok: true, output: data, durationMs: Math.round(performance.now() - startedAt), approvalStatus };
        }

        case 'file_search': {
          const data = await this.request('/agent/files/search', {
            method: 'POST',
            body: JSON.stringify({
              query: String(args.query ?? ''),
              path: typeof args.path === 'string' ? args.path : '.',
              baseDir,
            }),
          });
          return { ok: true, output: data, durationMs: Math.round(performance.now() - startedAt), approvalStatus };
        }

        case 'file_inspect_structure': {
          const maxDepth = Number(args.maxDepth ?? 3);
          const params = new URLSearchParams({ maxDepth: String(maxDepth) });
          if (baseDir) params.set('baseDir', baseDir);
          const data = await this.request(`/agent/files/structure?${params.toString()}`);
          return { ok: true, output: data, durationMs: Math.round(performance.now() - startedAt), approvalStatus };
        }

        case 'file_create_dir': {
          const data = await this.request('/agent/files/mkdir', {
            method: 'POST',
            body: JSON.stringify({ path: String(args.path ?? ''), baseDir }),
          });
          return { ok: true, output: data, durationMs: Math.round(performance.now() - startedAt), approvalStatus };
        }

        case 'file_find_error_files': {
          const data = await this.request('/agent/files/error-files', {
            method: 'POST',
            body: JSON.stringify({ errorText: String(args.errorText ?? ''), baseDir }),
          });
          return { ok: true, output: data, durationMs: Math.round(performance.now() - startedAt), approvalStatus };
        }

        case 'file_create': {
          const data = await this.request('/agent/files/create', {
            method: 'POST',
            body: JSON.stringify({
              path: String(args.path ?? ''),
              content: String(args.content ?? ''),
              baseDir,
            }),
          });
          return { ok: true, output: data, durationMs: Math.round(performance.now() - startedAt), approvalStatus };
        }

        case 'file_edit': {
          const data = await this.request<{ path: string; backupPath?: string; diffPreview?: string }>(
            '/agent/files/edit',
            {
              method: 'POST',
              body: JSON.stringify({
                path: String(args.path ?? ''),
                search: typeof args.search === 'string' ? args.search : undefined,
                content: String(args.content ?? ''),
                baseDir,
                dryRun: false,
              }),
            },
          );
          return {
            ok: true,
            output: data,
            diffPreview: data.diffPreview,
            durationMs: Math.round(performance.now() - startedAt),
            approvalStatus,
          };
        }

        case 'dev_git_status': {
          const data = await this.request<{ info: LocalProcessInfo; stdout: string; stderr: string }>(
            '/agent/terminal/exec',
            {
              method: 'POST',
              body: JSON.stringify({
                command: 'git',
                args: ['status', '--short', '--branch'],
                cwd: baseDir || '.',
                reason: 'Inspect repository git status',
              }),
            },
          );
          return {
            ok: true,
            output: data,
            stdout: data.stdout,
            stderr: data.stderr,
            command: 'git',
            args: ['status', '--short', '--branch'],
            cwd: data.info.cwd,
            exitCode: data.info.exitCode,
            durationMs: Math.round(performance.now() - startedAt),
            approvalStatus,
          };
        }

        case 'dev_analyze_errors': {
          const data = await this.request<{ info: LocalProcessInfo; stdout: string; stderr: string }>(
            '/agent/terminal/exec',
            {
              method: 'POST',
              body: JSON.stringify({
                command: 'npx',
                args: ['tsc', '--noEmit'],
                cwd: baseDir || '.',
                reason: 'Run TypeScript compiler diagnostics',
                timeoutMs: 30_000,
              }),
            },
          );
          return {
            ok: data.info.exitCode === 0,
            output: data,
            stdout: data.stdout,
            stderr: data.stderr,
            command: 'npx',
            args: ['tsc', '--noEmit'],
            cwd: data.info.cwd,
            exitCode: data.info.exitCode,
            durationMs: Math.round(performance.now() - startedAt),
            approvalStatus,
          };
        }

        case 'dev_run_tests': {
          const runner = args.runner === 'cargo' ? 'cargo' : 'npm';
          const data = await this.request<{ info: LocalProcessInfo; stdout: string; stderr: string }>(
            '/agent/terminal/exec',
            {
              method: 'POST',
              body: JSON.stringify({
                command: runner,
                args: ['test'],
                cwd: baseDir || '.',
                reason: `Run automated tests via ${runner}`,
                timeoutMs: 60_000,
              }),
            },
          );
          return {
            ok: data.info.exitCode === 0,
            output: data,
            stdout: data.stdout,
            stderr: data.stderr,
            command: runner,
            args: ['test'],
            cwd: data.info.cwd,
            exitCode: data.info.exitCode,
            durationMs: Math.round(performance.now() - startedAt),
            approvalStatus,
          };
        }

        default:
          return {
            ok: false,
            error: `Unsupported local agent tool "${req.toolId}".`,
            durationMs: Math.round(performance.now() - startedAt),
            approvalStatus,
          };
      }
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Local Agent execution failed',
        durationMs: Math.round(performance.now() - startedAt),
        approvalStatus,
      };
    }
  }
}

export const localAgentClient = new LocalAgentClient();
