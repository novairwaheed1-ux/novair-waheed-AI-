import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import crypto from 'node:crypto';
import type { LocalProcessInfo } from '../src/types/novair.js';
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
      `Command "${cmd}" is not in the NOVAIR Local Agent allowlist (${Array.from(ALLOWED_COMMANDS).join(', ')}).`,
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

  // Block dangerous subcommands on allowed binaries
  if (cmd === 'git' && safeArgs.includes('--force') && safeArgs.includes('push')) {
    throw new Error('Force-pushing via git is blocked by NOVAIR security policy.');
  }
  if (cmd === 'npm' && safeArgs[0] === 'exec' && safeArgs.includes('rm')) {
    throw new Error('Destructive subcommand blocked.');
  }

  return { cmd, safeArgs };
}

function pathBaseName(input: string): string {
  const parts = input.split(/[\\/]/);
  return parts[parts.length - 1] || '';
}

export type ProcessEventHandler = (event: {
  type: 'process_started' | 'process_output' | 'process_exit';
  processId: string;
  chunk?: string;
  stream?: 'stdout' | 'stderr';
  info: LocalProcessInfo;
}) => void;

export class TerminalProcessManager {
  private readonly processes = new Map<string, ManagedProcess>();
  private readonly onEvent?: ProcessEventHandler;

  constructor(onEvent?: ProcessEventHandler) {
    this.onEvent = onEvent;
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

    // Strictly shell: false (no shell concatenation)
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
      // Wait 1200ms to catch immediate startup crash or port-in-use logs, then return running handle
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

  stopAll(): void {
    for (const proc of this.processes.values()) {
      if (proc.child && proc.info.status === 'running') {
        proc.info.status = 'stopped';
        proc.child.kill('SIGTERM');
      }
    }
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
