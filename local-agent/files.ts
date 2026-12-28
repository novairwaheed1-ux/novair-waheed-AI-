import fs from 'node:fs';
import path from 'node:path';
import { isSensitiveTarget, resolvePathInsideAllowed } from './security.js';

const IGNORED_DIRS = new Set(['node_modules', '.git', 'dist', 'target', '.novair-backups']);

function generateCompactDiff(before: string, after: string, relPath: string): string {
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

export function listDirectory(relPath: string, allowedDirs: string[], baseDir?: string) {
  const { resolved } = resolvePathInsideAllowed(relPath || '.', allowedDirs, baseDir);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Directory not found: ${resolved}`);
  }
  const entries = fs
    .readdirSync(resolved, { withFileTypes: true })
    .filter((d) => !IGNORED_DIRS.has(d.name) && !isSensitiveTarget(path.join(resolved, d.name)))
    .slice(0, 200)
    .map((d) => ({
      name: d.name,
      type: d.isDirectory() ? 'dir' : 'file',
    }));
  return { path: resolved, entries };
}

export function readProjectFile(relPath: string, allowedDirs: string[], baseDir?: string) {
  const { resolved } = resolvePathInsideAllowed(relPath, allowedDirs, baseDir);
  if (!fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
    throw new Error(`File not found: ${relPath}`);
  }
  const content = fs.readFileSync(resolved, 'utf8');
  return {
    path: resolved,
    truncated: content.length > 64_000,
    content: content.slice(0, 64_000),
  };
}

export function createProjectDirectory(relPath: string, allowedDirs: string[], baseDir?: string) {
  const { resolved } = resolvePathInsideAllowed(relPath, allowedDirs, baseDir);
  fs.mkdirSync(resolved, { recursive: true });
  return { createdDirectory: resolved };
}

export function createProjectFile(relPath: string, content: string, allowedDirs: string[], baseDir?: string) {
  const { resolved } = resolvePathInsideAllowed(relPath, allowedDirs, baseDir);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  let backupPath: string | null = null;
  if (fs.existsSync(resolved)) {
    backupPath = createTimestampedBackup(resolved);
  }
  fs.writeFileSync(resolved, content, 'utf8');
  return { path: resolved, bytes: Buffer.byteLength(content, 'utf8'), backupPath };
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

  const relDisplay = path.relative(root, resolved);
  const diffPreview = generateCompactDiff(existing, nextContent, relDisplay);

  if (opts.dryRun) {
    return { path: resolved, dryRun: true, diffPreview };
  }

  const backupPath = createTimestampedBackup(resolved, root);
  fs.writeFileSync(resolved, nextContent, 'utf8');
  return { path: resolved, dryRun: false, backupPath, diffPreview };
}

function createTimestampedBackup(filePath: string, workspaceRoot?: string): string {
  const root = workspaceRoot || path.dirname(filePath);
  const backupDir = path.join(root, '.novair-backups');
  fs.mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const safeBase = path.basename(filePath);
  const backupFile = path.join(backupDir, `${safeBase}.${stamp}.bak`);
  fs.copyFileSync(filePath, backupFile);
  return backupFile;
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
                file: path.relative(root, full),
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
        pathMatches.add(path.relative(root, resolved));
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
