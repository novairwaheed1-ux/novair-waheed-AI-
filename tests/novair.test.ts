import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  applyMultiFileTransaction,
  createProjectFile,
  listFileBackups,
  previewOrEditProjectFile,
  restoreFileBackup,
  rollbackTransaction,
} from '../local-agent/files.js';
import { isOriginAllowed, isSensitiveTarget, resolvePathInsideAllowed } from '../local-agent/security.js';
import { parseSafeCommandLine, validateCommandInput } from '../local-agent/terminal.js';
import { formatTemplate, normalizeLanguage, TRANSLATIONS } from '../src/i18n/translations.js';
import { formatRelativeTime, groupConversationsByDate } from '../src/utils/dateGroups.js';

test('Security: path traversal and sensitive target guardrails', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'novair-sec-'));
  const outsideDir = fs.mkdtempSync(path.join(os.tmpdir(), 'novair-out-'));
  try {
    fs.writeFileSync(path.join(tmpRoot, 'safe.txt'), 'ok', 'utf8');
    fs.writeFileSync(path.join(outsideDir, 'secret.txt'), 'nope', 'utf8');

    const ok = resolvePathInsideAllowed('safe.txt', [tmpRoot]);
    assert.equal(ok.resolved, path.join(tmpRoot, 'safe.txt'));

    assert.throws(() => resolvePathInsideAllowed('../outside.txt', [tmpRoot]), /Access denied/);
    assert.throws(() => resolvePathInsideAllowed(path.join(outsideDir, 'secret.txt'), [tmpRoot]), /Access denied/);

    // Symlink escape protection
    const symlinkPath = path.join(tmpRoot, 'escape-link');
    fs.symlinkSync(path.join(outsideDir, 'secret.txt'), symlinkPath);
    assert.throws(() => resolvePathInsideAllowed('escape-link', [tmpRoot]), /Symlink target escapes/);

    // Sensitive files blocked
    assert.equal(isSensitiveTarget(path.join(tmpRoot, '.env')), true);
    assert.equal(isSensitiveTarget(path.join(tmpRoot, '.env.local')), true);
    assert.equal(isSensitiveTarget(path.join(tmpRoot, '.ssh', 'id_rsa')), true);
    assert.equal(isSensitiveTarget(path.join(tmpRoot, 'novair.db')), true);
    assert.throws(() => resolvePathInsideAllowed('.env', [tmpRoot]), /sensitive credential/);

    // CORS origin allowlist
    assert.equal(isOriginAllowed('http://localhost:3000'), true);
    assert.equal(isOriginAllowed('http://127.0.0.1:5173'), true);
    assert.equal(isOriginAllowed('https://ais-dev-example.europe-west2.run.app'), true);
    assert.equal(isOriginAllowed('https://malicious.example.com'), false);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
    fs.rmSync(outsideDir, { recursive: true, force: true });
  }
});

test('Security: terminal command allowlist and shell injection blocking', () => {
  // Valid allowlisted commands
  const parsed = parseSafeCommandLine('git status --short');
  assert.equal(parsed.command, 'git');
  assert.deepEqual(parsed.args, ['status', '--short']);
  const validated = validateCommandInput(parsed.command, parsed.args);
  assert.equal(validated.cmd, 'git');

  // Shell chaining / pipes / redirects blocked
  assert.throws(() => parseSafeCommandLine('ls && rm -rf /'), /blocked for safety/);
  assert.throws(() => parseSafeCommandLine('git status | cat /etc/passwd'), /blocked for safety/);
  assert.throws(() => parseSafeCommandLine('node -e "process.exit()" > out.txt'), /blocked for safety/);
  assert.throws(() => parseSafeCommandLine('echo `whoami`'), /blocked for safety/);

  // Dangerous commands blocked
  assert.throws(() => validateCommandInput('sudo', ['ls']), /blocks command/);
  assert.throws(() => validateCommandInput('rm', ['-rf', '.']), /blocks command/);
  assert.throws(() => validateCommandInput('bash', ['-c', 'id']), /blocks command/);
  assert.throws(() => validateCommandInput('curl', ['https://example.com']), /blocks command/);
  assert.throws(() => validateCommandInput('git', ['push', '--force']), /Force-pushing/);
  assert.throws(() => validateCommandInput('npm', ['exec', 'rm']), /Destructive subcommand/);
});

test('Workspace: atomic batch transaction, backups, and full rollback', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'novair-tx-'));
  try {
    createProjectFile('app.ts', 'export const v = 1;\n', [tmpRoot]);

    // 1. Successful batch transaction followed by manual rollback
    const tx = applyMultiFileTransaction({
      allowedDirs: [tmpRoot],
      reason: 'update version and add helper',
      operations: [
        { action: 'edit', path: 'app.ts', search: 'v = 1', content: 'v = 2' },
        { action: 'create', path: 'helper.ts', content: 'export const ok = true;\n' },
      ],
    });
    assert.equal(tx.ok, true);
    assert.equal(tx.rolledBack, false);
    assert.equal(fs.readFileSync(path.join(tmpRoot, 'app.ts'), 'utf8'), 'export const v = 2;\n');
    assert.equal(fs.existsSync(path.join(tmpRoot, 'helper.ts')), true);

    const rolled = rollbackTransaction(tx.transactionId, [tmpRoot]);
    assert.equal(rolled.ok, true);
    assert.equal(fs.readFileSync(path.join(tmpRoot, 'app.ts'), 'utf8'), 'export const v = 1;\n');
    assert.equal(fs.existsSync(path.join(tmpRoot, 'helper.ts')), false);

    // 2. Failing batch transaction automatically rolls back prior steps
    const failedTx = applyMultiFileTransaction({
      allowedDirs: [tmpRoot],
      reason: 'partial failure test',
      operations: [
        { action: 'edit', path: 'app.ts', search: 'v = 1', content: 'v = 99' },
        { action: 'edit', path: 'missing-file.ts', content: 'boom' },
      ],
    });
    assert.equal(failedTx.ok, false);
    assert.equal(failedTx.rolledBack, true);
    assert.equal(fs.readFileSync(path.join(tmpRoot, 'app.ts'), 'utf8'), 'export const v = 1;\n');

    // 3. Single-file edit creates backup that can be listed and restored
    previewOrEditProjectFile({
      relPath: 'app.ts',
      search: 'v = 1',
      content: 'v = 3',
      allowedDirs: [tmpRoot],
    });
    assert.equal(fs.readFileSync(path.join(tmpRoot, 'app.ts'), 'utf8'), 'export const v = 3;\n');

    const listed = listFileBackups([tmpRoot]);
    const editBackup = listed.backups.find((b) => b.relativePath === 'app.ts' && b.reason === 'file_edit');
    assert.ok(editBackup);

    const restored = restoreFileBackup(editBackup.id, [tmpRoot]);
    assert.equal(restored.ok, true);
    assert.equal(fs.readFileSync(path.join(tmpRoot, 'app.ts'), 'utf8'), 'export const v = 1;\n');
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('i18n: Arabic default, catalog key parity, templates, and date grouping', () => {
  assert.equal(normalizeLanguage(undefined), 'ar');
  assert.equal(normalizeLanguage('fr'), 'ar');
  assert.equal(normalizeLanguage('en'), 'en');

  assert.equal(formatTemplate('مرحباً {name} ({count})', { name: 'NOVAIR', count: 2 }), 'مرحباً NOVAIR (2)');

  const collectLeafKeys = (obj: unknown, prefix = ''): string[] => {
    if (Array.isArray(obj)) {
      return obj.map((_, idx) => `${prefix}[${idx}]`);
    }
    if (obj && typeof obj === 'object') {
      return Object.entries(obj as Record<string, unknown>).flatMap(([k, v]) =>
        collectLeafKeys(v, prefix ? `${prefix}.${k}` : k),
      );
    }
    return [prefix];
  };

  const arKeys = collectLeafKeys(TRANSLATIONS.ar).sort();
  const enKeys = collectLeafKeys(TRANSLATIONS.en).sort();
  assert.deepEqual(arKeys, enKeys);

  const nowIso = new Date().toISOString();
  const groupedAr = groupConversationsByDate(
    [
      {
        id: '1',
        title: 'Test',
        projectId: null,
        modelMode: 'auto',
        saved: false,
        summary: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ],
    'ar',
  );
  assert.equal(groupedAr[0]?.label, 'اليوم');

  const groupedEn = groupConversationsByDate(
    [
      {
        id: '1',
        title: 'Test',
        projectId: null,
        modelMode: 'auto',
        saved: false,
        summary: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ],
    'en',
  );
  assert.equal(groupedEn[0]?.label, 'Today');

  assert.equal(formatRelativeTime(nowIso, 'ar'), 'الآن');
  assert.equal(formatRelativeTime(nowIso, 'en'), 'Just now');
});
