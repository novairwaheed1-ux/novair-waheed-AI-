import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  BatchEditOperation,
  BatchEditResult,
  FileBackupEntry,
  WorkspaceFileEntry,
} from '../src/types/novair.js';
import { isSensitiveTarget, resolvePathInsideAllowed } from './security.js';

const IGNORED_DIRS = new Set(['node_modules', '.git', 'dist', 'target', '.novair-backups']);

interface TransactionSnapshotItem {
  relativePath: string;
  resolvedPath: string;
  existedBefore: boolean;
  wasDirectory: boolean;
  previousContentBase64: string | null;
}

interface TransactionManifest {
  transactionId: string;
  createdAt: string;
  reason?: string;
  snapshots: TransactionSnapshotItem[];
}

export function generateCompactDiff(before: string, after: string, relPath: string): string {
  const beforeLines = before.split('\n');
  const afterLines = after.split('\n');
  const diffLines: string[] = [`--- a/${relPath}`, `+++ b/${relPath}`];
  const max = Math.max(beforeLines.length, afterLines.length);
  let changes = 0;

  for (let i = 0; i < max && changes < 80; i++) {
    const b = beforeLines[i];
    const a = afterLines[i];
    if (b === a) continue;
    if (b !== undefined) {
      diffLines.push(`- ${i + 1}: ${b}`);
      changes += 1;
    }
    if (a !== undefined) {
      diffLines.push(`+ ${i + 1}: ${a}`);
      changes += 1;
    }
  }
  return diffLines.join('\n');
}

function createTimestampedBackup(filePath: string, workspaceRoot?: string, reason?: string): string {
  const root = workspaceRoot || path.dirname(filePath);
  const backupDir = path.join(root, '.novair-backups');
  fs.mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const safeBase = path.basename(filePath);
  const backupFile = path.join(backupDir, `${safeBase}.${stamp}.bak`);
  fs.copyFileSync(filePath, backupFile);

  const relPath = workspaceRoot ? path.relative(workspaceRoot, filePath) : safeBase;
  const meta: FileBackupEntry = {
    id: path.basename(backupFile),
    transactionId: null,
    relativePath: relPath,
    backupFile: path.basename(backupFile),
    createdAt: new Date().toISOString(),
    existedBefore: true,
    byteLength: fs.statSync(filePath).size,
    reason,
  };
  fs.writeFileSync(`${backupFile}.meta.json`, JSON.stringify(meta, null, 2), 'utf8');
  return backupFile;
}

export function listDirectory(relPath: string, allowedDirs: string[], baseDir?: string) {
  const { resolved, root } = resolvePathInsideAllowed(relPath || '.', allowedDirs, baseDir);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Directory not found: ${resolved}`);
  }
  const entries = fs
    .readdirSync(resolved, { withFileTypes: true })
    .filter((d) => !IGNORED_DIRS.has(d.name) && !isSensitiveTarget(path.join(resolved, d.name)))
    .sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name))
    .slice(0, 250)
    .map((d): WorkspaceFileEntry => {
      const full = path.join(resolved, d.name);
      const st = fs.statSync(full);
      return {
        name: d.name,
        relativePath: path.relative(root, full).replace(/\\/g, '/'),
        type: d.isDirectory() ? 'dir' : 'file',
        sizeBytes: d.isDirectory() ? undefined : st.size,
        updatedAt: st.mtime.toISOString(),
      };
    });
  return { path: resolved, root, entries };
}

export function listWorkspaceTree(relPath: string, maxDepth: number, allowedDirs: string[], baseDir?: string) {
  const { resolved, root } = resolvePathInsideAllowed(relPath || '.', allowedDirs, baseDir);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Directory not found: ${resolved}`);
  }
  const cappedDepth = Math.min(Math.max(maxDepth || 4, 1), 6);
  const items: Array<WorkspaceFileEntry & { depth: number }> = [];

  const walk = (dir: string, depth: number) => {
    if (depth > cappedDepth || items.length >= 600) return;
    const dirEntries = fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((d) => !IGNORED_DIRS.has(d.name) && !isSensitiveTarget(path.join(dir, d.name)))
      .sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name));

    for (const d of dirEntries) {
      if (items.length >= 600) break;
      const full = path.join(dir, d.name);
      const st = fs.statSync(full);
      items.push({
        name: d.name,
        relativePath: path.relative(root, full).replace(/\\/g, '/'),
        type: d.isDirectory() ? 'dir' : 'file',
        sizeBytes: d.isDirectory() ? undefined : st.size,
        updatedAt: st.mtime.toISOString(),
        depth,
      });
      if (d.isDirectory()) {
        walk(full, depth + 1);
      }
    }
  };

  walk(resolved, 1);
  return { root, entries: items };
}

export function readProjectFile(relPath: string, allowedDirs: string[], baseDir?: string) {
  const { resolved, root } = resolvePathInsideAllowed(relPath, allowedDirs, baseDir);
  if (!fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
    throw new Error(`File not found: ${relPath}`);
  }
  const content = fs.readFileSync(resolved, 'utf8');
  return {
    path: resolved,
    relativePath: path.relative(root, resolved).replace(/\\/g, '/'),
    truncated: content.length > 128_000,
    sizeBytes: Buffer.byteLength(content, 'utf8'),
    content: content.slice(0, 128_000),
  };
}

export function readMultipleProjectFiles(paths: string[], allowedDirs: string[], baseDir?: string) {
  const capped = paths.slice(0, 20);
  const results: Array<{
    relativePath: string;
    ok: boolean;
    content?: string;
    truncated?: boolean;
    error?: string;
  }> = [];

  for (const p of capped) {
    try {
      const file = readProjectFile(p, allowedDirs, baseDir);
      results.push({
        relativePath: file.relativePath,
        ok: true,
        content: file.content.slice(0, 32_000),
        truncated: file.content.length > 32_000 || file.truncated,
      });
    } catch (err) {
      results.push({
        relativePath: p,
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to read file',
      });
    }
  }
  return { files: results };
}

export function createProjectDirectory(relPath: string, allowedDirs: string[], baseDir?: string) {
  const { resolved, root } = resolvePathInsideAllowed(relPath, allowedDirs, baseDir);
  fs.mkdirSync(resolved, { recursive: true });
  return {
    createdDirectory: resolved,
    relativePath: path.relative(root, resolved).replace(/\\/g, '/'),
  };
}

export function createProjectFile(relPath: string, content: string, allowedDirs: string[], baseDir?: string) {
  const { resolved, root } = resolvePathInsideAllowed(relPath, allowedDirs, baseDir);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  let backupPath: string | null = null;
  const previous = fs.existsSync(resolved) ? fs.readFileSync(resolved, 'utf8') : '';
  if (fs.existsSync(resolved)) {
    backupPath = createTimestampedBackup(resolved, root, 'create_overwrite');
  }
  fs.writeFileSync(resolved, content, 'utf8');
  const relativePath = path.relative(root, resolved).replace(/\\/g, '/');
  return {
    path: resolved,
    relativePath,
    bytes: Buffer.byteLength(content, 'utf8'),
    backupPath,
    diffPreview: generateCompactDiff(previous, content, relativePath),
  };
}

export function previewOrEditProjectFile(opts: {
  relPath: string;
  search?: string;
  content: string;
  allowedDirs: string[];
  baseDir?: string;
  dryRun?: boolean;
}) {
  const { resolved, root } = resolvePathInsideAllowed(opts.relPath, opts.allowedDirs, opts.baseDir);
  if (!fs.existsSync(resolved)) {
    throw new Error(`File not found: ${opts.relPath}`);
  }
  const existing = fs.readFileSync(resolved, 'utf8');
  let nextContent = opts.content;
  if (opts.search) {
    if (!existing.includes(opts.search)) {
      throw new Error(`Target snippet not found in "${opts.relPath}".`);
    }
    nextContent = existing.replace(opts.search, opts.content);
  }

  const relDisplay = path.relative(root, resolved).replace(/\\/g, '/');
  const diffPreview = generateCompactDiff(existing, nextContent, relDisplay);

  if (opts.dryRun) {
    return { path: resolved, relativePath: relDisplay, dryRun: true, diffPreview };
  }

  const backupPath = createTimestampedBackup(resolved, root, 'file_edit');
  fs.writeFileSync(resolved, nextContent, 'utf8');
  return { path: resolved, relativePath: relDisplay, dryRun: false, backupPath, diffPreview };
}

export function deleteProjectFile(relPath: string, allowedDirs: string[], baseDir?: string) {
  const { resolved, root } = resolvePathInsideAllowed(relPath, allowedDirs, baseDir);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Path not found: ${relPath}`);
  }
  const stat = fs.statSync(resolved);
  const relativePath = path.relative(root, resolved).replace(/\\/g, '/');
  if (stat.isDirectory()) {
    fs.rmSync(resolved, { recursive: true, force: false });
    return { deleted: relativePath, type: 'dir', backupPath: null };
  }
  const backupPath = createTimestampedBackup(resolved, root, 'file_delete');
  fs.unlinkSync(resolved);
  return { deleted: relativePath, type: 'file', backupPath };
}

export function renameOrMovePath(fromPath: string, toPath: string, allowedDirs: string[], baseDir?: string) {
  const src = resolvePathInsideAllowed(fromPath, allowedDirs, baseDir);
  const dst = resolvePathInsideAllowed(toPath, allowedDirs, baseDir);
  if (!fs.existsSync(src.resolved)) {
    throw new Error(`Source path not found: ${fromPath}`);
  }
  fs.mkdirSync(path.dirname(dst.resolved), { recursive: true });
  let backupPath: string | null = null;
  if (fs.existsSync(dst.resolved) && fs.statSync(dst.resolved).isFile()) {
    backupPath = createTimestampedBackup(dst.resolved, dst.root, 'rename_overwrite');
  }
  fs.renameSync(src.resolved, dst.resolved);
  return {
    movedFrom: path.relative(src.root, src.resolved).replace(/\\/g, '/'),
    movedTo: path.relative(dst.root, dst.resolved).replace(/\\/g, '/'),
    backupPath,
  };
}

export function copyProjectFile(fromPath: string, toPath: string, allowedDirs: string[], baseDir?: string) {
  const src = resolvePathInsideAllowed(fromPath, allowedDirs, baseDir);
  const dst = resolvePathInsideAllowed(toPath, allowedDirs, baseDir);
  if (!fs.existsSync(src.resolved)) {
    throw new Error(`Source path not found: ${fromPath}`);
  }
  const stat = fs.statSync(src.resolved);
  if (stat.isDirectory()) {
    throw new Error('Copying entire directories is disabled for safety; specify a file path.');
  }
  fs.mkdirSync(path.dirname(dst.resolved), { recursive: true });
  let backupPath: string | null = null;
  if (fs.existsSync(dst.resolved)) {
    backupPath = createTimestampedBackup(dst.resolved, dst.root, 'copy_overwrite');
  }
  fs.copyFileSync(src.resolved, dst.resolved);
  return {
    copiedFrom: path.relative(src.root, src.resolved).replace(/\\/g, '/'),
    copiedTo: path.relative(dst.root, dst.resolved).replace(/\\/g, '/'),
    backupPath,
  };
}

function captureSnapshot(resolvedPath: string, root: string): TransactionSnapshotItem {
  const rel = path.relative(root, resolvedPath).replace(/\\/g, '/');
  if (!fs.existsSync(resolvedPath)) {
    return {
      relativePath: rel,
      resolvedPath,
      existedBefore: false,
      wasDirectory: false,
      previousContentBase64: null,
    };
  }
  const st = fs.statSync(resolvedPath);
  if (st.isDirectory()) {
    return {
      relativePath: rel,
      resolvedPath,
      existedBefore: true,
      wasDirectory: true,
      previousContentBase64: null,
    };
  }
  return {
    relativePath: rel,
    resolvedPath,
    existedBefore: true,
    wasDirectory: false,
    previousContentBase64: fs.readFileSync(resolvedPath).toString('base64'),
  };
}

function restoreSnapshots(snapshots: TransactionSnapshotItem[]): string[] {
  const restored: string[] = [];
  for (let i = snapshots.length - 1; i >= 0; i--) {
    const snap = snapshots[i];
    if (!snap.existedBefore) {
      if (fs.existsSync(snap.resolvedPath)) {
        const st = fs.statSync(snap.resolvedPath);
        if (st.isDirectory()) {
          fs.rmSync(snap.resolvedPath, { recursive: true, force: true });
        } else {
          fs.unlinkSync(snap.resolvedPath);
        }
      }
      restored.push(snap.relativePath);
    } else if (!snap.wasDirectory && snap.previousContentBase64 !== null) {
      fs.mkdirSync(path.dirname(snap.resolvedPath), { recursive: true });
      fs.writeFileSync(snap.resolvedPath, Buffer.from(snap.previousContentBase64, 'base64'));
      restored.push(snap.relativePath);
    } else if (snap.wasDirectory) {
      fs.mkdirSync(snap.resolvedPath, { recursive: true });
      restored.push(snap.relativePath);
    }
  }
  return restored;
}

/**
 * Atomic multi-file transaction:
 * 1. Validates every path against allowed directories & security rules.
 * 2. Captures pre-transaction snapshots into `.novair-backups/tx-<id>.json`.
 * 3. Applies all edits sequentially with compact diffs.
 * 4. Automatically rolls back ALL files if any single step fails.
 */
export function applyMultiFileTransaction(opts: {
  operations: BatchEditOperation[];
  allowedDirs: string[];
  baseDir?: string;
  reason?: string;
}): BatchEditResult {
  if (!Array.isArray(opts.operations) || opts.operations.length === 0) {
    throw new Error('Batch transaction requires at least one operation.');
  }
  if (opts.operations.length > 40) {
    throw new Error('Batch transaction exceeds maximum of 40 operations.');
  }

  const transactionId = crypto.randomUUID();
  const rootCheck = resolvePathInsideAllowed('.', opts.allowedDirs, opts.baseDir);
  const backupDir = path.join(rootCheck.root, '.novair-backups');
  fs.mkdirSync(backupDir, { recursive: true });

  // Pre-validate and snapshot every touched path before mutating disk
  const snapshotsMap = new Map<string, TransactionSnapshotItem>();
  const addSnapTarget = (relPath: string) => {
    const resolvedInfo = resolvePathInsideAllowed(relPath, opts.allowedDirs, opts.baseDir);
    if (!snapshotsMap.has(resolvedInfo.resolved)) {
      snapshotsMap.set(resolvedInfo.resolved, captureSnapshot(resolvedInfo.resolved, resolvedInfo.root));
    }
    return resolvedInfo;
  };

  for (const op of opts.operations) {
    addSnapTarget(op.path);
    if (op.toPath) {
      addSnapTarget(op.toPath);
    }
  }

  const snapshots = Array.from(snapshotsMap.values());
  const manifest: TransactionManifest = {
    transactionId,
    createdAt: new Date().toISOString(),
    reason: opts.reason,
    snapshots,
  };
  fs.writeFileSync(path.join(backupDir, `tx-${transactionId}.json`), JSON.stringify(manifest, null, 2), 'utf8');

  const appliedFiles: string[] = [];
  const diffs: Array<{ path: string; diffPreview: string }> = [];

  try {
    for (const op of opts.operations) {
      switch (op.action) {
        case 'mkdir': {
          const info = createProjectDirectory(op.path, opts.allowedDirs, opts.baseDir);
          appliedFiles.push(info.relativePath);
          break;
        }
        case 'create': {
          const info = createProjectFile(op.path, op.content ?? '', opts.allowedDirs, opts.baseDir);
          appliedFiles.push(info.relativePath);
          diffs.push({ path: info.relativePath, diffPreview: info.diffPreview });
          break;
        }
        case 'edit': {
          const info = previewOrEditProjectFile({
            relPath: op.path,
            search: op.search,
            content: op.content ?? '',
            allowedDirs: opts.allowedDirs,
            baseDir: opts.baseDir,
            dryRun: false,
          });
          appliedFiles.push(info.relativePath);
          diffs.push({ path: info.relativePath, diffPreview: info.diffPreview });
          break;
        }
        case 'delete': {
          const info = deleteProjectFile(op.path, opts.allowedDirs, opts.baseDir);
          appliedFiles.push(info.deleted);
          break;
        }
        case 'rename': {
          if (!op.toPath) throw new Error('Rename operation requires toPath.');
          const info = renameOrMovePath(op.path, op.toPath, opts.allowedDirs, opts.baseDir);
          appliedFiles.push(`${info.movedFrom} -> ${info.movedTo}`);
          break;
        }
        case 'copy': {
          if (!op.toPath) throw new Error('Copy operation requires toPath.');
          const info = copyProjectFile(op.path, op.toPath, opts.allowedDirs, opts.baseDir);
          appliedFiles.push(`${info.copiedFrom} -> ${info.copiedTo}`);
          break;
        }
        default:
          throw new Error(`Unsupported batch operation: ${String((op as { action?: unknown }).action)}`);
      }
    }

    return {
      ok: true,
      transactionId,
      appliedFiles,
      diffs,
      rolledBack: false,
      source: 'local_agent',
    };
  } catch (err) {
    restoreSnapshots(snapshots);
    return {
      ok: false,
      transactionId,
      appliedFiles,
      diffs,
      rolledBack: true,
      error: err instanceof Error ? err.message : 'Batch transaction failed and rolled back.',
      source: 'local_agent',
    };
  }
}

export function rollbackTransaction(transactionId: string, allowedDirs: string[], baseDir?: string) {
  if (!/^[A-Za-z0-9-]+$/.test(transactionId)) {
    throw new Error('Invalid transactionId format.');
  }
  const { root } = resolvePathInsideAllowed('.', allowedDirs, baseDir);
  const manifestPath = path.join(root, '.novair-backups', `tx-${transactionId}.json`);
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Transaction backup not found: ${transactionId}`);
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as TransactionManifest;
  const restoredFiles = restoreSnapshots(manifest.snapshots);
  return { ok: true, transactionId, restoredFiles };
}

export function listFileBackups(allowedDirs: string[], baseDir?: string): {
  backups: FileBackupEntry[];
  transactions: Array<{ transactionId: string; createdAt: string; reason?: string; files: string[] }>;
} {
  const { root } = resolvePathInsideAllowed('.', allowedDirs, baseDir);
  const backupDir = path.join(root, '.novair-backups');
  if (!fs.existsSync(backupDir)) {
    return { backups: [], transactions: [] };
  }

  const files = fs.readdirSync(backupDir);
  const backups: FileBackupEntry[] = [];
  const transactions: Array<{ transactionId: string; createdAt: string; reason?: string; files: string[] }> = [];

  for (const name of files) {
    const full = path.join(backupDir, name);
    if (name.endsWith('.meta.json')) {
      try {
        backups.push(JSON.parse(fs.readFileSync(full, 'utf8')) as FileBackupEntry);
      } catch {
        // Ignore malformed metadata
      }
    } else if (name.startsWith('tx-') && name.endsWith('.json')) {
      try {
        const tx = JSON.parse(fs.readFileSync(full, 'utf8')) as TransactionManifest;
        transactions.push({
          transactionId: tx.transactionId,
          createdAt: tx.createdAt,
          reason: tx.reason,
          files: tx.snapshots.map((s) => s.relativePath),
        });
      } catch {
        // Ignore malformed manifest
      }
    }
  }

  backups.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  transactions.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return {
    backups: backups.slice(0, 60),
    transactions: transactions.slice(0, 30),
  };
}

export function restoreFileBackup(backupId: string, allowedDirs: string[], baseDir?: string) {
  if (!/^[A-Za-z0-9._-]+$/.test(backupId)) {
    throw new Error('Invalid backupId format.');
  }
  const { root } = resolvePathInsideAllowed('.', allowedDirs, baseDir);
  const backupDir = path.join(root, '.novair-backups');
  const metaPath = path.join(backupDir, `${backupId}.meta.json`);
  const bakPath = path.join(backupDir, backupId);
  if (!fs.existsSync(metaPath) || !fs.existsSync(bakPath)) {
    throw new Error(`Backup not found: ${backupId}`);
  }
  const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as FileBackupEntry;
  const target = resolvePathInsideAllowed(meta.relativePath, allowedDirs, baseDir);
  fs.mkdirSync(path.dirname(target.resolved), { recursive: true });
  fs.copyFileSync(bakPath, target.resolved);
  return { ok: true, restoredPath: meta.relativePath, backupId };
}

export function searchFilesByName(pattern: string, allowedDirs: string[], baseDir?: string) {
  const cleanPattern = pattern.trim().toLowerCase();
  if (!cleanPattern) throw new Error('Filename search pattern cannot be empty.');
  const { resolved, root } = resolvePathInsideAllowed('.', allowedDirs, baseDir);
  const matches: WorkspaceFileEntry[] = [];

  const walk = (dir: string) => {
    if (matches.length >= 80) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (isSensitiveTarget(full)) continue;
      const rel = path.relative(root, full).replace(/\\/g, '/');
      if (rel.toLowerCase().includes(cleanPattern)) {
        const st = fs.statSync(full);
        matches.push({
          name: entry.name,
          relativePath: rel,
          type: entry.isDirectory() ? 'dir' : 'file',
          sizeBytes: entry.isDirectory() ? undefined : st.size,
          updatedAt: st.mtime.toISOString(),
        });
      }
      if (entry.isDirectory()) walk(full);
    }
  };

  walk(resolved);
  return { pattern, matches };
}

export function searchInProject(query: string, relDir: string, allowedDirs: string[], baseDir?: string) {
  const cleanQuery = query.trim().toLowerCase();
  if (!cleanQuery) throw new Error('Search query cannot be empty.');
  const { resolved, root } = resolvePathInsideAllowed(relDir || '.', allowedDirs, baseDir);
  const matches: Array<{ file: string; line: number; text: string }> = [];

  const walk = (dir: string) => {
    if (matches.length >= 60) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (isSensitiveTarget(full)) continue;
      if (entry.isDirectory()) {
        walk(full);
      } else {
        const stat = fs.statSync(full);
        if (stat.size > 350_000) continue;
        try {
          const lines = fs.readFileSync(full, 'utf8').split('\n');
          for (let i = 0; i < lines.length; i++) {
            if (lines[i].toLowerCase().includes(cleanQuery)) {
              matches.push({
                file: path.relative(root, full).replace(/\\/g, '/'),
                line: i + 1,
                text: lines[i].trim().slice(0, 180),
              });
              if (matches.length >= 60) return;
            }
          }
        } catch {
          // Ignore binary/unreadable files
        }
      }
    }
  };

  walk(resolved);
  return { query, matches };
}

export function analyzeProjectStructure(maxDepth: number, allowedDirs: string[], baseDir?: string) {
  const { resolved } = resolvePathInsideAllowed('.', allowedDirs, baseDir);
  const cappedDepth = Math.min(Math.max(maxDepth || 3, 1), 4);
  const tree: string[] = [];

  const walk = (dir: string, depth: number, prefix: string) => {
    if (depth > cappedDepth || tree.length >= 160) return;
    const entries = fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((d) => !IGNORED_DIRS.has(d.name) && !isSensitiveTarget(path.join(dir, d.name)))
      .slice(0, 50);

    for (const e of entries) {
      tree.push(`${prefix}${e.isDirectory() ? '📁' : '📄'} ${e.name}`);
      if (e.isDirectory()) {
        walk(path.join(dir, e.name), depth + 1, `${prefix}  `);
      }
    }
  };

  walk(resolved, 1, '');
  return { root: resolved, tree };
}

export function findErrorRelatedFiles(errorLogText: string, allowedDirs: string[], baseDir?: string) {
  const { root } = resolvePathInsideAllowed('.', allowedDirs, baseDir);
  const pathMatches = new Set<string>();
  const regex = /(?:^|[\s("'])([A-Za-z0-9_./-]+\.(?:ts|tsx|js|jsx|rs|py|json|css|html|toml|yaml|yml))(?::(\d+))?/g;
  for (const match of errorLogText.matchAll(regex)) {
    const candidate = match[1];
    try {
      const { resolved } = resolvePathInsideAllowed(candidate, allowedDirs, root);
      if (fs.existsSync(resolved)) {
        pathMatches.add(path.relative(root, resolved).replace(/\\/g, '/'));
      }
    } catch {
      // Skip paths outside permitted root
    }
  }
  return {
    root,
    errorFiles: Array.from(pathMatches),
  };
}
