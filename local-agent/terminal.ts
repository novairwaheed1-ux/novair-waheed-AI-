import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import type { LocalProcessInfo, TerminalSessionInfo } from '../src/types/novair.js';
import { resolvePathInsideAllowed } from './security.js';

const ALLOWED_COMMANDS = new Set([
  'npm',
  'npx',
  'node',
  'git',
  'tsx',
  'tsc',
  'vite',
  'cargo',
  'rustc',
  'python3',
  'pytest',
  'ls',
  'pwd',
  'head',
  'tail',
  'grep',
  'rg',
  'which',
]);

const BLOCKED_COMMANDS = new Set([
  'sudo',
  'su',
  'doas',
  'rm',
  'rmdir',
  'chmod',
  'chown',
  'kill',
  'killall',
  'pkill',
  'mkfs',
  'dd',
  'shutdown',
  'reboot',
  'sh',
  'bash',
  'zsh',
  'fish',
  'csh',
  'eval',
  'curl',
  'wget',
]);

const SENSITIVE_ENV_KEY = /(key|secret|token|password|passwd|credential|auth|private|aws_|openai|anthropic|gemini)/i;
const SHELL_META_PATTERN = /[;&|`$<>]/;
const MAX_BUFFER_CHARS = 80_000;

interface ManagedProcess {
  info: LocalProcessInfo;
  child: ChildProcessWithoutNullStreams | null;
  buffer: string;
}

interface ManagedTerminalSession {
  info: TerminalSessionInfo;
  child: ChildProcessWithoutNullStreams | null;
  buffer: string;
  history: string[];
  source: 'local_agent' | 'local_server';
}

function buildSanitizedEnv(): NodeJS.ProcessEnv {
  const clean: NodeJS.ProcessEnv = {};
  for (const [key, val] of Object.entries(process.env)) {
    if (val === undefined) continue;
    if (SENSITIVE_ENV_KEY.test(key)) continue;
    clean[key] = val;
  }
  clean.NOVAIR_LOCAL_AGENT_CHILD = '1';
  return clean;
}

function pathBaseName(input: string): string {
  const parts = input.split(/[\\/]/);
  return parts[parts.length - 1] || '';
}

export function validateCommandInput(command: string, args: string[]): { cmd: string; safeArgs: string[] } {
  const cmd = pathBaseName(command.trim());
  if (!cmd) {
    throw new Error('Command name is required.');
  }
  if (BLOCKED_COMMANDS.has(cmd)) {
    throw new Error(`Security policy blocks command "${cmd}".`);
  }
  if (!ALLOWED_COMMANDS.has(cmd)) {
    throw new Error(
      `Command "${cmd}" is not in the NOVAIR allowlist (${Array.from(ALLOWED_COMMANDS).join(', ')}).`,
    );
  }
  if (!Array.isArray(args)) {
    throw new Error('Command arguments must be an array of strings.');
  }

  const safeArgs = args.map((a) => String(a));
  for (const arg of safeArgs) {
    if (arg.includes('\0') || SHELL_META_PATTERN.test(arg)) {
      throw new Error(`Blocked unsafe shell characters in argument: "${arg}"`);
    }
  }

  if (cmd === 'git' && safeArgs.includes('--force') && safeArgs.includes('push')) {
    throw new Error('Force-pushing via git is blocked by NOVAIR security policy.');
  }
  if (cmd === 'npm' && safeArgs[0] === 'exec' && safeArgs.includes('rm')) {
    throw new Error('Destructive subcommand blocked.');
  }

  return { cmd, safeArgs };
}

/**
 * Safely tokenizes a single command line without shell evaluation.
 * Rejects any shell control metacharacters outside quotes and before execution.
 */
export function parseSafeCommandLine(commandLine: string): { command: string; args: string[] } {
  const trimmed = commandLine.trim();
  if (!trimmed) {
    throw new Error('Empty command line.');
  }
  if (SHELL_META_PATTERN.test(trimmed)) {
    throw new Error('Shell chaining, pipes, and redirections (;, &, |, `, $, <, >) are blocked for safety.');
  }

  const tokens: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;

  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (quote) {
      if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (/\s/.test(ch)) {
      if (current) {
        tokens.push(current);
        current = '';
      }
      continue;
    }
    current += ch;
  }
  if (quote) {
    throw new Error('Unterminated quote in command line.');
  }
  if (current) tokens.push(current);
  if (tokens.length === 0) {
    throw new Error('Command is required.');
  }
  return { command: tokens[0], args: tokens.slice(1) };
}

export type ProcessEventHandler = (event: {
  type: 'process_started' | 'process_output' | 'process_exit' | 'terminal_session_event';
  processId: string;
  sessionId?: string;
  chunk?: string;
  stream?: 'stdout' | 'stderr';
  info?: LocalProcessInfo;
  session?: TerminalSessionInfo;
}) => void;

export class TerminalProcessManager {
  private readonly processes = new Map<string, ManagedProcess>();
  private readonly sessions = new Map<string, ManagedTerminalSession>();
  private readonly onEvent?: ProcessEventHandler;
  private readonly source: 'local_agent' | 'local_server';

  constructor(onEvent?: ProcessEventHandler, source: 'local_agent' | 'local_server' = 'local_agent') {
    this.onEvent = onEvent;
    this.source = source;
  }

  listProcesses(): LocalProcessInfo[] {
    return Array.from(this.processes.values())
      .map((p) => ({
        ...p.info,
        outputTail: p.buffer.slice(-4000),
      }))
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  }

  getProcessLogs(processId: string): { info: LocalProcessInfo; logs: string } | null {
    const proc = this.processes.get(processId);
    if (!proc) return null;
    return {
      info: { ...proc.info, outputTail: proc.buffer.slice(-4000) },
      logs: proc.buffer,
    };
  }

  async runCommand(opts: {
    command: string;
    args: string[];
    cwd: string;
    reason: string;
    allowedDirectories: string[];
    background?: boolean;
    timeoutMs?: number;
  }): Promise<{ info: LocalProcessInfo; stdout: string; stderr: string }> {
    const { cmd, safeArgs } = validateCommandInput(opts.command, opts.args);
    const { resolved: safeCwd } = resolvePathInsideAllowed(opts.cwd || '.', opts.allowedDirectories);

    const processId = crypto.randomUUID();
    const startedAt = new Date().toISOString();
    const managed: ManagedProcess = {
      info: {
        processId,
        pid: null,
        command: cmd,
        args: safeArgs,
        cwd: safeCwd,
        reason: opts.reason || 'Requested by NOVAIR Agent',
        status: 'running',
        exitCode: null,
        startedAt,
        endedAt: null,
        outputTail: '',
      },
      child: null,
      buffer: '',
    };

    this.pruneOldFinished();
    this.processes.set(processId, managed);

    const child = spawn(cmd, safeArgs, {
      cwd: safeCwd,
      shell: false,
      env: buildSanitizedEnv(),
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    managed.child = child;
    managed.info.pid = child.pid ?? null;

    this.onEvent?.({
      type: 'process_started',
      processId,
      info: { ...managed.info },
    });

    let stdoutAccum = '';
    let stderrAccum = '';

    const appendOutput = (chunkText: string, stream: 'stdout' | 'stderr') => {
      if (stream === 'stdout') stdoutAccum += chunkText;
      else stderrAccum += chunkText;

      managed.buffer = (managed.buffer + chunkText).slice(-MAX_BUFFER_CHARS);
      managed.info.outputTail = managed.buffer.slice(-4000);

      this.onEvent?.({
        type: 'process_output',
        processId,
        chunk: chunkText,
        stream,
        info: { ...managed.info },
      });
    };

    child.stdout.on('data', (buf: Buffer) => appendOutput(buf.toString('utf8'), 'stdout'));
    child.stderr.on('data', (buf: Buffer) => appendOutput(buf.toString('utf8'), 'stderr'));

    const completionPromise = new Promise<{ info: LocalProcessInfo; stdout: string; stderr: string }>(
      (resolve, reject) => {
        child.on('error', (err) => {
          managed.info.status = 'error';
          managed.info.endedAt = new Date().toISOString();
          managed.child = null;
          appendOutput(`\n[Process spawn error]: ${err.message}\n`, 'stderr');
          this.onEvent?.({ type: 'process_exit', processId, info: { ...managed.info } });
          reject(err);
        });

        child.on('close', (code) => {
          if (managed.info.status === 'running') {
            managed.info.status = 'exited';
          }
          managed.info.exitCode = code ?? 0;
          managed.info.endedAt = new Date().toISOString();
          managed.child = null;
          this.onEvent?.({ type: 'process_exit', processId, info: { ...managed.info } });
          resolve({
            info: { ...managed.info },
            stdout: stdoutAccum.slice(-32000),
            stderr: stderrAccum.slice(-16000),
          });
        });
      },
    );

    if (opts.background) {
      await new Promise((r) => setTimeout(r, 1200));
      return {
        info: { ...managed.info },
        stdout: stdoutAccum.slice(-16000),
        stderr: stderrAccum.slice(-8000),
      };
    }

    const timeoutMs = Math.min(Math.max(opts.timeoutMs ?? 30_000, 1000), 180_000);
    const timeoutHandle = setTimeout(() => {
      if (managed.child && managed.info.status === 'running') {
        managed.info.status = 'stopped';
        managed.child.kill('SIGTERM');
      }
    }, timeoutMs);

    try {
      return await completionPromise;
    } finally {
      clearTimeout(timeoutHandle);
    }
  }

  stopProcess(processId: string): LocalProcessInfo | null {
    const proc = this.processes.get(processId);
    if (!proc) return null;
    if (proc.child && proc.info.status === 'running') {
      proc.info.status = 'stopped';
      proc.child.kill('SIGTERM');
      setTimeout(() => {
        if (proc.child && !proc.child.killed) {
          proc.child.kill('SIGKILL');
        }
      }, 2500);
    }
    return { ...proc.info };
  }

  // --- Interactive Multi-Session Terminal Management ---
  createSession(opts: { title?: string; cwd?: string; allowedDirectories: string[] }): TerminalSessionInfo {
    const { resolved: safeCwd } = resolvePathInsideAllowed(opts.cwd || '.', opts.allowedDirectories);
    const sessionId = crypto.randomUUID();
    const index = this.sessions.size + 1;
    const session: ManagedTerminalSession = {
      info: {
        sessionId,
        title: opts.title?.trim() || `طرفية ${index}`,
        cwd: safeCwd,
        status: 'idle',
        pid: null,
        lastCommand: null,
        exitCode: null,
        startedAt: new Date().toISOString(),
        outputTail: `NOVAIR Terminal Session Ready (${safeCwd})\n`,
        source: this.source,
      },
      child: null,
      buffer: `NOVAIR Terminal Session Ready (${safeCwd})\n`,
      history: [],
      source: this.source,
    };
    this.sessions.set(sessionId, session);
    this.emitSession(session);
    return { ...session.info };
  }

  listSessions(): Array<TerminalSessionInfo & { history: string[] }> {
    return Array.from(this.sessions.values()).map((s) => ({
      ...s.info,
      outputTail: s.buffer.slice(-16_000),
      history: [...s.history.slice(-50)],
    }));
  }

  getSession(sessionId: string): (TerminalSessionInfo & { history: string[] }) | null {
    const s = this.sessions.get(sessionId);
    if (!s) return null;
    return {
      ...s.info,
      outputTail: s.buffer.slice(-24_000),
      history: [...s.history],
    };
  }

  async runInSession(opts: {
    sessionId: string;
    commandLine: string;
    allowedDirectories: string[];
    background?: boolean;
    timeoutMs?: number;
  }): Promise<{ session: TerminalSessionInfo; stdout: string; stderr: string }> {
    const session = this.sessions.get(opts.sessionId);
    if (!session) {
      throw new Error(`Terminal session not found: ${opts.sessionId}`);
    }
    if (session.child && session.info.status === 'running') {
      throw new Error('A process is already running in this terminal session. Stop it first or open a new tab.');
    }

    const { command, args } = parseSafeCommandLine(opts.commandLine);
    session.history.push(opts.commandLine.trim());
    session.info.lastCommand = opts.commandLine.trim();

    const appendSessionOutput = (text: string, stream: 'stdout' | 'stderr' = 'stdout') => {
      session.buffer = (session.buffer + text).slice(-MAX_BUFFER_CHARS);
      session.info.outputTail = session.buffer.slice(-16_000);
      this.emitSession(session, text, stream);
    };

    appendSessionOutput(`\n$ ${opts.commandLine.trim()}\n`, 'stdout');

    // Built-in safe `clear`
    if (command === 'clear') {
      session.buffer = '';
      session.info.outputTail = '';
      this.emitSession(session);
      return { session: { ...session.info }, stdout: '', stderr: '' };
    }

    // Built-in safe `cd <dir>` confined strictly inside allowedDirectories
    if (command === 'cd') {
      const targetDir = args[0] || '.';
      const { resolved: nextCwd } = resolvePathInsideAllowed(targetDir, opts.allowedDirectories, session.info.cwd);
      if (!fs.existsSync(nextCwd) || !fs.statSync(nextCwd).isDirectory()) {
        const err = `cd: no such directory: ${targetDir}\n`;
        appendSessionOutput(err, 'stderr');
        throw new Error(err.trim());
      }
      session.info.cwd = nextCwd;
      session.info.status = 'idle';
      session.info.exitCode = 0;
      appendSessionOutput(`cwd -> ${nextCwd}\n`, 'stdout');
      return { session: { ...session.info }, stdout: nextCwd, stderr: '' };
    }

    const { cmd, safeArgs } = validateCommandInput(command, args);
    session.info.status = 'running';
    session.info.exitCode = null;
    this.emitSession(session);

    const child = spawn(cmd, safeArgs, {
      cwd: session.info.cwd,
      shell: false,
      env: buildSanitizedEnv(),
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    session.child = child;
    session.info.pid = child.pid ?? null;

    let stdoutAccum = '';
    let stderrAccum = '';

    child.stdout.on('data', (buf: Buffer) => {
      const txt = buf.toString('utf8');
      stdoutAccum += txt;
      appendSessionOutput(txt, 'stdout');
    });

    child.stderr.on('data', (buf: Buffer) => {
      const txt = buf.toString('utf8');
      stderrAccum += txt;
      appendSessionOutput(txt, 'stderr');
    });

    const completionPromise = new Promise<{ session: TerminalSessionInfo; stdout: string; stderr: string }>(
      (resolve, reject) => {
        child.on('error', (err) => {
          session.info.status = 'error';
          session.info.pid = null;
          session.child = null;
          appendSessionOutput(`[error]: ${err.message}\n`, 'stderr');
          reject(err);
        });

        child.on('close', (code) => {
          session.info.exitCode = code ?? 0;
          if (session.info.status === 'running') {
            session.info.status = 'exited';
          }
          session.info.pid = null;
          session.child = null;
          appendSessionOutput(`[exit code: ${session.info.exitCode}]\n`, 'stdout');
          resolve({
            session: { ...session.info },
            stdout: stdoutAccum.slice(-32000),
            stderr: stderrAccum.slice(-16000),
          });
        });
      },
    );

    if (opts.background) {
      await new Promise((r) => setTimeout(r, 900));
      return {
        session: { ...session.info },
        stdout: stdoutAccum.slice(-16000),
        stderr: stderrAccum.slice(-8000),
      };
    }

    const timeoutMs = Math.min(Math.max(opts.timeoutMs ?? 45_000, 1000), 180_000);
    const timer = setTimeout(() => {
      if (session.child && session.info.status === 'running') {
        session.info.status = 'stopped';
        session.child.kill('SIGTERM');
      }
    }, timeoutMs);

    try {
      return await completionPromise;
    } finally {
      clearTimeout(timer);
    }
  }

  sendSessionStdin(sessionId: string, text: string): boolean {
    const session = this.sessions.get(sessionId);
    if (!session?.child || session.child.killed || !session.child.stdin.writable) {
      return false;
    }
    session.child.stdin.write(text.endsWith('\n') ? text : `${text}\n`);
    return true;
  }

  stopSession(sessionId: string): TerminalSessionInfo | null {
    const session = this.sessions.get(sessionId);
    if (!session) return null;
    if (session.child && session.info.status === 'running') {
      session.info.status = 'stopped';
      session.child.kill('SIGTERM');
      setTimeout(() => {
        if (session.child && !session.child.killed) {
          session.child.kill('SIGKILL');
        }
      }, 2000);
    }
    this.emitSession(session);
    return { ...session.info };
  }

  closeSession(sessionId: string): boolean {
    const session = this.sessions.get(sessionId);
    if (!session) return false;
    this.stopSession(sessionId);
    return this.sessions.delete(sessionId);
  }

  stopAll(): void {
    for (const proc of this.processes.values()) {
      if (proc.child && proc.info.status === 'running') {
        proc.info.status = 'stopped';
        proc.child.kill('SIGTERM');
      }
    }
    for (const sess of this.sessions.values()) {
      if (sess.child && sess.info.status === 'running') {
        sess.info.status = 'stopped';
        sess.child.kill('SIGTERM');
      }
    }
  }

  private emitSession(session: ManagedTerminalSession, chunk?: string, stream?: 'stdout' | 'stderr') {
    this.onEvent?.({
      type: 'terminal_session_event',
      processId: session.info.sessionId,
      sessionId: session.info.sessionId,
      chunk,
      stream,
      session: { ...session.info, outputTail: session.buffer.slice(-16_000) },
    });
  }

  private pruneOldFinished(): void {
    if (this.processes.size < 40) return;
    for (const [id, proc] of this.processes.entries()) {
      if (proc.info.status !== 'running') {
        this.processes.delete(id);
      }
      if (this.processes.size < 35) break;
    }
  }
}
