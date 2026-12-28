import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type express from 'express';

const BLOCKED_SEGMENTS = new Set(['.ssh', '.aws', '.gnupg', 'keychains', 'cookies']);
const BLOCKED_FILE_PATTERNS: RegExp[] = [
  /^\.env(\..+)?$/i,
  /\.pem$/i,
  /\.key$/i,
  /\.p12$/i,
  /^id_rsa/i,
  /^id_ed25519/i,
  /^novair\.db(-wal|-shm)?$/i,
  /credentials\.json$/i,
  /\.netrc$/i,
];

export function ensureNonRootProcess(): void {
  if (typeof process.getuid === 'function' && process.getuid() === 0) {
    throw new Error(
      'NOVAIR Local Agent refuses to run as root/Administrator. Launch it under your standard macOS user account.',
    );
  }
}

export function isOriginAllowed(origin: string | undefined): boolean {
  if (!origin) return true; // Direct local CLI / health probe without browser Origin header
  try {
    const parsed = new URL(origin);
    const hostname = parsed.hostname.toLowerCase();
    if (
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '[::1]' ||
      hostname === '::1' ||
      origin === 'tauri://localhost' ||
      origin === 'http://tauri.localhost' ||
      origin === 'https://tauri.localhost'
    ) {
      return true;
    }
    if (
      parsed.protocol === 'https:' &&
      (hostname.endsWith('.run.app') || hostname.endsWith('.googleusercontent.com'))
    ) {
      return true;
    }
    const extraOrigins = (process.env.NOVAIR_ALLOWED_ORIGINS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    return extraOrigins.includes(origin);
  } catch {
    return false;
  }
}

export function applyStrictCors(req: express.Request, res: express.Response, next: express.NextFunction): void {
  const origin = req.headers.origin;
  if (origin && !isOriginAllowed(origin)) {
    res.status(403).json({ error: 'Origin rejected by NOVAIR Local Agent security policy.' });
    return;
  }
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Accept');
    res.setHeader('Access-Control-Allow-Private-Network', 'true');
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
}

export class AgentAuthManager {
  private readonly sessionToken: string;
  private pairingCode: string;
  private pairAttempts: number[] = [];

  constructor() {
    const envToken = (process.env.NOVAIR_AGENT_TOKEN || '').trim();
    this.sessionToken = envToken.length >= 24 ? envToken : crypto.randomBytes(32).toString('hex');
    this.pairingCode = this.generatePairingCode();
  }

  private generatePairingCode(): string {
    const raw = crypto.randomBytes(4).toString('hex').toUpperCase();
    return `NV-${raw.slice(0, 4)}-${raw.slice(4, 8)}`;
  }

  getPairingCode(): string {
    return this.pairingCode;
  }

  rotatePairingCode(): string {
    this.pairingCode = this.generatePairingCode();
    return this.pairingCode;
  }

  verifyBearer(authHeader: string | undefined): boolean {
    if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
    const provided = authHeader.slice(7).trim();
    return this.safeEqual(provided, this.sessionToken);
  }

  verifyTokenString(token: string | undefined | null): boolean {
    if (!token) return false;
    return this.safeEqual(token.trim(), this.sessionToken);
  }

  exchangePairingCode(code: string): { ok: true; token: string } | { ok: false; error: string; status: number } {
    const now = Date.now();
    this.pairAttempts = this.pairAttempts.filter((ts) => now - ts < 5 * 60_000);
    if (this.pairAttempts.length >= 10) {
      return { ok: false, status: 429, error: 'Too many pairing attempts. Wait a few minutes and try again.' };
    }
    this.pairAttempts.push(now);

    const normalized = code.trim().toUpperCase();
    if (!this.safeEqual(normalized, this.pairingCode)) {
      return { ok: false, status: 401, error: 'Invalid pairing code.' };
    }
    // Rotate pairing code after successful pairing so the 1-time code cannot be reused
    this.rotatePairingCode();
    return { ok: true, token: this.sessionToken };
  }

  private safeEqual(a: string, b: string): boolean {
    const bufA = Buffer.from(a);
    const bufB = Buffer.from(b);
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  }
}

export function isSensitiveTarget(targetPath: string): boolean {
  const normalized = path.resolve(targetPath);
  const segments = normalized.split(path.sep).map((s) => s.toLowerCase());
  for (const seg of segments) {
    if (BLOCKED_SEGMENTS.has(seg)) return true;
  }
  const base = path.basename(normalized);
  return BLOCKED_FILE_PATTERNS.some((pat) => pat.test(base));
}

export function resolvePathInsideAllowed(
  inputPath: string,
  allowedDirectories: string[],
  baseDirOverride?: string,
): { resolved: string; root: string } {
  if (allowedDirectories.length === 0) {
    throw new Error('No permitted project directories are configured in NOVAIR Local Agent.');
  }

  const trimmed = (inputPath || '.').trim() || '.';
  const base = baseDirOverride ? path.resolve(baseDirOverride) : path.resolve(allowedDirectories[0]);
  const candidate = path.isAbsolute(trimmed) ? path.resolve(trimmed) : path.resolve(base, trimmed);

  const matchedRoot = allowedDirectories
    .map((d) => path.resolve(d))
    .find((root) => candidate === root || candidate.startsWith(root + path.sep));

  if (!matchedRoot) {
    throw new Error(
      `Access denied: "${trimmed}" is outside permitted project directories (${allowedDirectories.join(', ')}).`,
    );
  }

  // Symlink traversal check on existing ancestor/target
  if (fs.existsSync(candidate)) {
    const realTarget = fs.realpathSync(candidate);
    const realRoot = fs.existsSync(matchedRoot) ? fs.realpathSync(matchedRoot) : matchedRoot;
    if (realTarget !== realRoot && !realTarget.startsWith(realRoot + path.sep)) {
      throw new Error('Access denied: Symlink target escapes permitted project directory.');
    }
  }

  if (isSensitiveTarget(candidate)) {
    throw new Error(`Access denied: "${path.basename(candidate)}" is protected as a sensitive credential or DB file.`);
  }

  return { resolved: candidate, root: matchedRoot };
}
