import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  AgentStep,
  AgentTask,
  ApprovalStatus,
  AttachmentItem,
  Conversation,
  MemoryEntry,
  MemoryTier,
  Message,
  ModelConfig,
  ModelMode,
  NovairSettings,
  PermissionLevel,
  Project,
  ProjectFile,
  SearchResults,
  SystemDiagnostics,
  ToolCallRecord,
  ToolExecutionRecord,
} from '../src/types/novair.js';

const DEFAULT_DB_PATH = process.env.NOVAIR_DB_PATH || path.resolve(process.cwd(), 'data', 'novair.db');

export const DEFAULT_SETTINGS: NovairSettings = {
  theme: 'dark',
  language: 'ar',
  compactMode: false,
  launchOpenLastChat: false,
  ollamaBaseUrl: process.env.OLLAMA_BASE_URL || 'http://localhost:11434',
  defaultModelMode: 'auto',
  autoRoutingEnabled: true,
  temperature: 0.4,
  numCtx: 32768,
  keepAlive: '10m',
  memoryEnabled: true,
  autoSummarizeChats: true,
  voiceInputEnabled: true,
  voiceOutputEnabled: false,
  voiceRate: 1.0,
  voiceName: '',
  permissionPosture: 'balanced',
  localOnlyMode: false,
  webSearchEnabled: true,
};

interface Migration {
  version: number;
  name: string;
  sql: string;
}

const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'initial_novair_schema',
    sql: `
      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        instructions TEXT NOT NULL DEFAULT '',
        workspace_path TEXT NOT NULL DEFAULT '.',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS project_files (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        relative_path TEXT NOT NULL,
        file_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL DEFAULT 0,
        extracted_summary TEXT NOT NULL DEFAULT '',
        added_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS conversations (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        project_id TEXT,
        model_mode TEXT NOT NULL DEFAULT 'auto',
        saved INTEGER NOT NULL DEFAULT 0,
        summary TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        model_used TEXT,
        routing_reason TEXT,
        attachments_json TEXT NOT NULL DEFAULT '[]',
        tool_calls_json TEXT NOT NULL DEFAULT '[]',
        status TEXT NOT NULL DEFAULT 'complete',
        error_message TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS memories (
        id TEXT PRIMARY KEY,
        tier TEXT NOT NULL,
        project_id TEXT,
        conversation_id TEXT,
        content TEXT NOT NULL,
        content_hash TEXT NOT NULL,
        source TEXT NOT NULL DEFAULT 'user',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
        FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL,
        project_id TEXT,
        objective TEXT NOT NULL,
        status TEXT NOT NULL,
        model_used TEXT,
        final_result TEXT,
        created_at TEXT NOT NULL,
        completed_at TEXT,
        FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS task_steps (
        id TEXT PRIMARY KEY,
        task_id TEXT NOT NULL,
        step_order INTEGER NOT NULL,
        title TEXT NOT NULL,
        status TEXT NOT NULL,
        tool_id TEXT,
        summary TEXT,
        FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS tool_executions (
        id TEXT PRIMARY KEY,
        task_id TEXT,
        tool_id TEXT NOT NULL,
        input_json TEXT NOT NULL,
        output_json TEXT,
        permission_level TEXT NOT NULL,
        approval_status TEXT NOT NULL,
        duration_ms INTEGER,
        error_message TEXT,
        executed_at TEXT NOT NULL,
        FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS model_configs (
        model_id TEXT PRIMARY KEY,
        display_name TEXT NOT NULL,
        role_tag TEXT NOT NULL,
        temperature REAL NOT NULL DEFAULT 0.4,
        num_ctx INTEGER NOT NULL DEFAULT 32768,
        is_default INTEGER NOT NULL DEFAULT 0,
        last_seen_at TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_conversations_updated ON conversations(updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_conversations_project ON conversations(project_id);
      CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id, created_at ASC);
      CREATE INDEX IF NOT EXISTS idx_project_files_project ON project_files(project_id);
      CREATE INDEX IF NOT EXISTS idx_memories_tier ON memories(tier, updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_memories_hash ON memories(tier, content_hash);
      CREATE INDEX IF NOT EXISTS idx_tasks_conversation ON tasks(conversation_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_task_steps_task ON task_steps(task_id, step_order ASC);
      CREATE INDEX IF NOT EXISTS idx_tool_exec_time ON tool_executions(executed_at DESC);
    `,
  },
  {
    version: 2,
    name: 'default_arabic_language',
    sql: `
      UPDATE settings
      SET value_json = '"ar"'
      WHERE key = 'language' AND value_json = '"en"';
    `,
  },
];

let dbInstance: DatabaseSync | null = null;
let activeDbPath = DEFAULT_DB_PATH;

export function getDbPath(): string {
  return activeDbPath;
}

export function getDb(): DatabaseSync {
  if (dbInstance) {
    return dbInstance;
  }

  const resolved = path.resolve(DEFAULT_DB_PATH);
  activeDbPath = resolved;
  fs.mkdirSync(path.dirname(resolved), { recursive: true });

  const db = new DatabaseSync(resolved);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA synchronous = NORMAL;');

  runMigrations(db);
  seedDefaults(db);

  dbInstance = db;
  return db;
}

function runMigrations(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const appliedRows = db.prepare('SELECT version FROM schema_migrations').all() as Array<{ version: number }>;
  const applied = new Set(appliedRows.map((r) => Number(r.version)));

  for (const migration of MIGRATIONS) {
    if (applied.has(migration.version)) {
      continue;
    }
    db.exec('BEGIN TRANSACTION;');
    try {
      db.exec(migration.sql);
      db.prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)').run(
        migration.version,
        migration.name,
        new Date().toISOString(),
      );
      db.exec('COMMIT;');
    } catch (error) {
      db.exec('ROLLBACK;');
      throw error;
    }
  }
}

function seedDefaults(db: DatabaseSync): void {
  const now = new Date().toISOString();
  const insertModel = db.prepare(`
    INSERT OR IGNORE INTO model_configs (model_id, display_name, role_tag, temperature, num_ctx, is_default, last_seen_at)
    VALUES (?, ?, ?, ?, ?, ?, NULL)
  `);

  insertModel.run('sec-analyst:latest', 'SEC Analyst (30.5B)', 'General Reasoning, Planning & Research', 0.45, 32768, 1);
  insertModel.run('qwen3-coder:30b', 'Qwen3 Coder (30.5B)', 'Programming, Debugging & Architecture', 0.2, 65536, 0);

  const insertSetting = db.prepare(`
    INSERT OR IGNORE INTO settings (key, value_json, updated_at)
    VALUES (?, ?, ?)
  `);

  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    insertSetting.run(key, JSON.stringify(value), now);
  }
}

function parseJsonSafe<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function getSettings(): NovairSettings {
  const db = getDb();
  const rows = db.prepare('SELECT key, value_json FROM settings').all() as Array<{ key: string; value_json: string }>;
  const merged: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const row of rows) {
    merged[row.key] = parseJsonSafe(row.value_json, merged[row.key]);
  }
  return merged as unknown as NovairSettings;
}

export function updateSettings(partial: Partial<NovairSettings>): NovairSettings {
  const db = getDb();
  const now = new Date().toISOString();
  const upsert = db.prepare(`
    INSERT INTO settings (key, value_json, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at
  `);

  db.exec('BEGIN TRANSACTION;');
  try {
    for (const [key, value] of Object.entries(partial)) {
      if (key in DEFAULT_SETTINGS && value !== undefined) {
        upsert.run(key, JSON.stringify(value), now);
      }
    }
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
  return getSettings();
}

export function listModelConfigs(): ModelConfig[] {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM model_configs ORDER BY is_default DESC, model_id ASC').all() as Array<{
    model_id: string;
    display_name: string;
    role_tag: string;
    temperature: number;
    num_ctx: number;
    is_default: number;
    last_seen_at: string | null;
  }>;
  return rows.map((r) => ({
    modelId: r.model_id,
    displayName: r.display_name,
    roleTag: r.role_tag,
    temperature: Number(r.temperature),
    numCtx: Number(r.num_ctx),
    isDefault: Boolean(r.is_default),
    lastSeenAt: r.last_seen_at,
  }));
}

export function updateModelConfig(modelId: string, patch: Partial<ModelConfig>): ModelConfig[] {
  const db = getDb();
  if (patch.isDefault) {
    db.prepare('UPDATE model_configs SET is_default = 0').run();
  }
  const existing = db.prepare('SELECT * FROM model_configs WHERE model_id = ?').get(modelId) as
    | { temperature: number; num_ctx: number; is_default: number; display_name: string; role_tag: string }
    | undefined;
  if (existing) {
    db.prepare(`
      UPDATE model_configs
      SET temperature = ?, num_ctx = ?, is_default = ?, display_name = ?, role_tag = ?
      WHERE model_id = ?
    `).run(
      patch.temperature ?? existing.temperature,
      patch.numCtx ?? existing.num_ctx,
      patch.isDefault !== undefined ? (patch.isDefault ? 1 : 0) : existing.is_default,
      patch.displayName ?? existing.display_name,
      patch.roleTag ?? existing.role_tag,
      modelId,
    );
  }
  return listModelConfigs();
}

export function markModelSeen(modelIds: string[]): void {
  const db = getDb();
  const now = new Date().toISOString();
  const stmt = db.prepare('UPDATE model_configs SET last_seen_at = ? WHERE model_id = ?');
  for (const id of modelIds) {
    stmt.run(now, id);
  }
}

export function listConversations(filter?: { projectId?: string | null; savedOnly?: boolean }): Conversation[] {
  const db = getDb();
  const clauses: string[] = [];
  const params: Array<string | number> = [];

  if (filter?.projectId !== undefined && filter.projectId !== null) {
    clauses.push('c.project_id = ?');
    params.push(filter.projectId);
  }
  if (filter?.savedOnly) {
    clauses.push('c.saved = 1');
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db
    .prepare(`
      SELECT c.*, (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id) AS message_count
      FROM conversations c
      ${where}
      ORDER BY c.updated_at DESC
    `)
    .all(...params) as Array<{
    id: string;
    title: string;
    project_id: string | null;
    model_mode: string;
    saved: number;
    summary: string | null;
    created_at: string;
    updated_at: string;
    message_count: number;
  }>;

  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    projectId: r.project_id,
    modelMode: (r.model_mode as ModelMode) || 'auto',
    saved: Boolean(r.saved),
    summary: r.summary,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    messageCount: Number(r.message_count ?? 0),
  }));
}

export function getConversation(id: string): Conversation | null {
  const db = getDb();
  const row = db
    .prepare(`
      SELECT c.*, (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id) AS message_count
      FROM conversations c
      WHERE c.id = ?
    `)
    .get(id) as
    | {
        id: string;
        title: string;
        project_id: string | null;
        model_mode: string;
        saved: number;
        summary: string | null;
        created_at: string;
        updated_at: string;
        message_count: number;
      }
    | undefined;
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    projectId: row.project_id,
    modelMode: (row.model_mode as ModelMode) || 'auto',
    saved: Boolean(row.saved),
    summary: row.summary,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    messageCount: Number(row.message_count ?? 0),
  };
}

export function createConversation(input?: {
  id?: string;
  title?: string;
  projectId?: string | null;
  modelMode?: ModelMode;
}): Conversation {
  const db = getDb();
  const now = new Date().toISOString();
  const id = input?.id || crypto.randomUUID();
  const title = (input?.title || 'محادثة جديدة').trim().slice(0, 140) || 'محادثة جديدة';
  const projectId = input?.projectId ?? null;
  const modelMode = input?.modelMode ?? 'auto';

  db.prepare(`
    INSERT INTO conversations (id, title, project_id, model_mode, saved, summary, created_at, updated_at)
    VALUES (?, ?, ?, ?, 0, NULL, ?, ?)
  `).run(id, title, projectId, modelMode, now, now);

  return getConversation(id)!;
}

export function updateConversation(
  id: string,
  patch: Partial<Pick<Conversation, 'title' | 'saved' | 'modelMode' | 'projectId' | 'summary'>>,
): Conversation | null {
  const db = getDb();
  const existing = getConversation(id);
  if (!existing) return null;

  const now = new Date().toISOString();
  db.prepare(`
    UPDATE conversations
    SET title = ?, saved = ?, model_mode = ?, project_id = ?, summary = ?, updated_at = ?
    WHERE id = ?
  `).run(
    patch.title !== undefined ? patch.title.trim().slice(0, 140) || existing.title : existing.title,
    patch.saved !== undefined ? (patch.saved ? 1 : 0) : existing.saved ? 1 : 0,
    patch.modelMode ?? existing.modelMode,
    patch.projectId !== undefined ? patch.projectId : existing.projectId,
    patch.summary !== undefined ? patch.summary : existing.summary,
    now,
    id,
  );
  return getConversation(id);
}

export function deleteConversation(id: string): boolean {
  const db = getDb();
  const res = db.prepare('DELETE FROM conversations WHERE id = ?').run(id);
  return Number(res.changes) > 0;
}

export function listMessages(conversationId: string): Message[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC, rowid ASC')
    .all(conversationId) as Array<{
    id: string;
    conversation_id: string;
    role: string;
    content: string;
    model_used: string | null;
    routing_reason: string | null;
    attachments_json: string;
    tool_calls_json: string;
    status: string;
    error_message: string | null;
    created_at: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    conversationId: r.conversation_id,
    role: r.role as Message['role'],
    content: r.content,
    modelUsed: r.model_used,
    routingReason: r.routing_reason,
    attachments: parseJsonSafe<AttachmentItem[]>(r.attachments_json, []),
    toolCalls: parseJsonSafe<ToolCallRecord[]>(r.tool_calls_json, []),
    status: (r.status as Message['status']) || 'complete',
    errorMessage: r.error_message,
    createdAt: r.created_at,
  }));
}

export function upsertMessage(msg: Message): Message {
  const db = getDb();
  const now = new Date().toISOString();
  db.exec('BEGIN TRANSACTION;');
  try {
    db.prepare(`
      INSERT INTO messages (
        id, conversation_id, role, content, model_used, routing_reason,
        attachments_json, tool_calls_json, status, error_message, created_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        content = excluded.content,
        model_used = excluded.model_used,
        routing_reason = excluded.routing_reason,
        attachments_json = excluded.attachments_json,
        tool_calls_json = excluded.tool_calls_json,
        status = excluded.status,
        error_message = excluded.error_message
    `).run(
      msg.id,
      msg.conversationId,
      msg.role,
      msg.content,
      msg.modelUsed,
      msg.routingReason ?? null,
      JSON.stringify(msg.attachments ?? []),
      JSON.stringify(msg.toolCalls ?? []),
      msg.status,
      msg.errorMessage ?? null,
      msg.createdAt || now,
    );

    db.prepare('UPDATE conversations SET updated_at = ? WHERE id = ?').run(now, msg.conversationId);
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
  return msg;
}

export function deleteMessagesAfter(conversationId: string, messageId: string, includeTarget = false): void {
  const db = getDb();
  const target = db
    .prepare('SELECT rowid, created_at FROM messages WHERE id = ? AND conversation_id = ?')
    .get(messageId, conversationId) as { rowid: number; created_at: string } | undefined;
  if (!target) return;

  if (includeTarget) {
    db.prepare('DELETE FROM messages WHERE conversation_id = ? AND rowid >= ?').run(conversationId, target.rowid);
  } else {
    db.prepare('DELETE FROM messages WHERE conversation_id = ? AND rowid > ?').run(conversationId, target.rowid);
  }
}

export function getMessage(messageId: string): Message | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM messages WHERE id = ?').get(messageId) as
    | {
        id: string;
        conversation_id: string;
        role: string;
        content: string;
        model_used: string | null;
        routing_reason: string | null;
        attachments_json: string;
        tool_calls_json: string;
        status: string;
        error_message: string | null;
        created_at: string;
      }
    | undefined;
  if (!row) return null;
  return {
    id: row.id,
    conversationId: row.conversation_id,
    role: row.role as Message['role'],
    content: row.content,
    modelUsed: row.model_used,
    routingReason: row.routing_reason,
    attachments: parseJsonSafe<AttachmentItem[]>(row.attachments_json, []),
    toolCalls: parseJsonSafe<ToolCallRecord[]>(row.tool_calls_json, []),
    status: (row.status as Message['status']) || 'complete',
    errorMessage: row.error_message,
    createdAt: row.created_at,
  };
}

export function findRecentDuplicateUserMessage(
  conversationId: string,
  content: string,
  windowMs = 4000,
): Message | null {
  const normalized = content.trim();
  if (!normalized) return null;
  const messages = listMessages(conversationId);
  const last = messages[messages.length - 1];
  if (!last || last.role !== 'user') return null;
  if (last.content.trim() !== normalized) return null;
  const ageMs = Date.now() - Date.parse(last.createdAt);
  if (!Number.isFinite(ageMs) || ageMs > windowMs) return null;
  return last;
}

export function updateMessageToolCall(messageId: string, updatedRecord: ToolCallRecord): Message | null {
  const existing = getMessage(messageId);
  if (!existing) return null;
  const nextToolCalls = existing.toolCalls.some((t) => t.id === updatedRecord.id)
    ? existing.toolCalls.map((t) => (t.id === updatedRecord.id ? updatedRecord : t))
    : [...existing.toolCalls, updatedRecord];
  return upsertMessage({
    ...existing,
    toolCalls: nextToolCalls,
  });
}

export function listProjects(): Project[] {
  const db = getDb();
  const rows = db
    .prepare(`
      SELECT p.*,
        (SELECT COUNT(*) FROM project_files pf WHERE pf.project_id = p.id) AS file_count,
        (SELECT COUNT(*) FROM conversations c WHERE c.project_id = p.id) AS conversation_count
      FROM projects p
      ORDER BY p.updated_at DESC
    `)
    .all() as Array<{
    id: string;
    name: string;
    description: string;
    instructions: string;
    workspace_path: string;
    created_at: string;
    updated_at: string;
    file_count: number;
    conversation_count: number;
  }>;

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    description: r.description,
    instructions: r.instructions,
    workspacePath: r.workspace_path,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    fileCount: Number(r.file_count ?? 0),
    conversationCount: Number(r.conversation_count ?? 0),
  }));
}

export function getProject(id: string): Project | null {
  const db = getDb();
  const row = db
    .prepare(`
      SELECT p.*,
        (SELECT COUNT(*) FROM project_files pf WHERE pf.project_id = p.id) AS file_count,
        (SELECT COUNT(*) FROM conversations c WHERE c.project_id = p.id) AS conversation_count
      FROM projects p
      WHERE p.id = ?
    `)
    .get(id) as
    | {
        id: string;
        name: string;
        description: string;
        instructions: string;
        workspace_path: string;
        created_at: string;
        updated_at: string;
        file_count: number;
        conversation_count: number;
      }
    | undefined;
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    instructions: row.instructions,
    workspacePath: row.workspace_path,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    fileCount: Number(row.file_count ?? 0),
    conversationCount: Number(row.conversation_count ?? 0),
  };
}

export function createProject(input: {
  name: string;
  description?: string;
  instructions?: string;
  workspacePath?: string;
}): Project {
  const db = getDb();
  const now = new Date().toISOString();
  const id = crypto.randomUUID();

  db.prepare(`
    INSERT INTO projects (id, name, description, instructions, workspace_path, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    input.name.trim().slice(0, 100) || 'Untitled Project',
    input.description?.trim() || '',
    input.instructions?.trim() || '',
    input.workspacePath?.trim() || '.',
    now,
    now,
  );

  return getProject(id)!;
}

export function updateProject(
  id: string,
  patch: Partial<Pick<Project, 'name' | 'description' | 'instructions' | 'workspacePath'>>,
): Project | null {
  const db = getDb();
  const existing = getProject(id);
  if (!existing) return null;
  const now = new Date().toISOString();

  db.prepare(`
    UPDATE projects
    SET name = ?, description = ?, instructions = ?, workspace_path = ?, updated_at = ?
    WHERE id = ?
  `).run(
    patch.name !== undefined ? patch.name.trim() || existing.name : existing.name,
    patch.description !== undefined ? patch.description : existing.description,
    patch.instructions !== undefined ? patch.instructions : existing.instructions,
    patch.workspacePath !== undefined ? patch.workspacePath : existing.workspacePath,
    now,
    id,
  );

  return getProject(id);
}

export function deleteProject(id: string): boolean {
  const db = getDb();
  const res = db.prepare('DELETE FROM projects WHERE id = ?').run(id);
  return Number(res.changes) > 0;
}

export function listProjectFiles(projectId: string): ProjectFile[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM project_files WHERE project_id = ? ORDER BY added_at DESC')
    .all(projectId) as Array<{
    id: string;
    project_id: string;
    relative_path: string;
    file_type: string;
    size_bytes: number;
    extracted_summary: string;
    added_at: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    projectId: r.project_id,
    relativePath: r.relative_path,
    fileType: r.file_type,
    sizeBytes: Number(r.size_bytes),
    extractedSummary: r.extracted_summary,
    addedAt: r.added_at,
  }));
}

export function addProjectFile(input: Omit<ProjectFile, 'id' | 'addedAt'>): ProjectFile {
  const db = getDb();
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  db.prepare(`
    INSERT INTO project_files (id, project_id, relative_path, file_type, size_bytes, extracted_summary, added_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(id, input.projectId, input.relativePath, input.fileType, input.sizeBytes, input.extractedSummary, now);
  db.prepare('UPDATE projects SET updated_at = ? WHERE id = ?').run(now, input.projectId);
  return {
    id,
    ...input,
    addedAt: now,
  };
}

export function removeProjectFile(fileId: string): boolean {
  const db = getDb();
  const res = db.prepare('DELETE FROM project_files WHERE id = ?').run(fileId);
  return Number(res.changes) > 0;
}

function hashMemory(content: string): string {
  return crypto.createHash('sha256').update(content.trim().toLowerCase()).digest('hex');
}

export function containsSensitivePattern(text: string): boolean {
  const patterns = [
    /\bsk-[A-Za-z0-9]{20,}\b/,
    /\bAIza[0-9A-Za-z\-_]{30,}\b/,
    /\bghp_[A-Za-z0-9]{20,}\b/,
    /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/,
    /\bpassword\s*[:=]\s*['"][^'"]{4,}['"]/i,
  ];
  return patterns.some((re) => re.test(text));
}

export function listMemories(filter?: { tier?: MemoryTier; projectId?: string | null; query?: string }): MemoryEntry[] {
  const db = getDb();
  const clauses: string[] = [];
  const params: string[] = [];

  if (filter?.tier) {
    clauses.push('tier = ?');
    params.push(filter.tier);
  }
  if (filter?.projectId) {
    clauses.push('project_id = ?');
    params.push(filter.projectId);
  }
  if (filter?.query?.trim()) {
    clauses.push('LOWER(content) LIKE ?');
    params.push(`%${filter.query.trim().toLowerCase()}%`);
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db
    .prepare(`SELECT * FROM memories ${where} ORDER BY updated_at DESC LIMIT 200`)
    .all(...params) as Array<{
    id: string;
    tier: MemoryTier;
    project_id: string | null;
    conversation_id: string | null;
    content: string;
    source: string;
    created_at: string;
    updated_at: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    tier: r.tier,
    projectId: r.project_id,
    conversationId: r.conversation_id,
    content: r.content,
    source: r.source,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

export function createMemory(input: {
  tier: MemoryTier;
  content: string;
  projectId?: string | null;
  conversationId?: string | null;
  source?: string;
}): { entry: MemoryEntry; deduplicated: boolean; blockedSensitive?: boolean } {
  const clean = input.content.trim();
  if (containsSensitivePattern(clean)) {
    throw new Error('Refused to store memory: content appears to contain an API key, private key, or credential.');
  }

  const db = getDb();
  const hash = hashMemory(clean);
  const existing = db
    .prepare("SELECT * FROM memories WHERE tier = ? AND content_hash = ? AND COALESCE(project_id, '') = COALESCE(?, '')")
    .get(input.tier, hash, input.projectId ?? null) as
    | {
        id: string;
        tier: MemoryTier;
        project_id: string | null;
        conversation_id: string | null;
        content: string;
        source: string;
        created_at: string;
        updated_at: string;
      }
    | undefined;

  if (existing) {
    return {
      deduplicated: true,
      entry: {
        id: existing.id,
        tier: existing.tier,
        projectId: existing.project_id,
        conversationId: existing.conversation_id,
        content: existing.content,
        source: existing.source,
        createdAt: existing.created_at,
        updatedAt: existing.updated_at,
      },
    };
  }

  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  db.prepare(`
    INSERT INTO memories (id, tier, project_id, conversation_id, content, content_hash, source, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, input.tier, input.projectId ?? null, input.conversationId ?? null, clean, hash, input.source ?? 'user', now, now);

  return {
    deduplicated: false,
    entry: {
      id,
      tier: input.tier,
      projectId: input.projectId ?? null,
      conversationId: input.conversationId ?? null,
      content: clean,
      source: input.source ?? 'user',
      createdAt: now,
      updatedAt: now,
    },
  };
}

export function updateMemory(id: string, content: string): MemoryEntry | null {
  const clean = content.trim();
  if (!clean) return null;
  if (containsSensitivePattern(clean)) {
    throw new Error('Refused to store memory: content appears to contain an API key, private key, or credential.');
  }

  const db = getDb();
  const now = new Date().toISOString();
  const res = db
    .prepare('UPDATE memories SET content = ?, content_hash = ?, updated_at = ? WHERE id = ?')
    .run(clean, hashMemory(clean), now, id);
  if (Number(res.changes) === 0) return null;

  const row = db.prepare('SELECT * FROM memories WHERE id = ?').get(id) as {
    id: string;
    tier: MemoryTier;
    project_id: string | null;
    conversation_id: string | null;
    content: string;
    source: string;
    created_at: string;
    updated_at: string;
  };
  return {
    id: row.id,
    tier: row.tier,
    projectId: row.project_id,
    conversationId: row.conversation_id,
    content: row.content,
    source: row.source,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function deleteMemory(id: string): boolean {
  const db = getDb();
  const res = db.prepare('DELETE FROM memories WHERE id = ?').run(id);
  return Number(res.changes) > 0;
}

export function createAgentTask(input: {
  id?: string;
  conversationId: string;
  projectId?: string | null;
  objective: string;
  modelUsed?: string | null;
  steps?: Array<{ id?: string; title: string; status?: AgentStep['status']; toolId?: string | null; summary?: string | null }>;
}): AgentTask {
  const db = getDb();
  const now = new Date().toISOString();
  const taskId = input.id || crypto.randomUUID();

  db.exec('BEGIN TRANSACTION;');
  try {
    db.prepare(`
      INSERT INTO tasks (id, conversation_id, project_id, objective, status, model_used, final_result, created_at, completed_at)
      VALUES (?, ?, ?, ?, 'running', ?, NULL, ?, NULL)
    `).run(taskId, input.conversationId, input.projectId ?? null, input.objective, input.modelUsed ?? null, now);

    const stepInsert = db.prepare(`
      INSERT INTO task_steps (id, task_id, step_order, title, status, tool_id, summary)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    (input.steps ?? []).forEach((s, idx) => {
      stepInsert.run(
        s.id || crypto.randomUUID(),
        taskId,
        idx + 1,
        s.title,
        s.status ?? 'pending',
        s.toolId ?? null,
        s.summary ?? null,
      );
    });
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
  return getAgentTask(taskId)!;
}

export function getAgentTask(taskId: string): AgentTask | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM tasks WHERE id = ?').get(taskId) as
    | {
        id: string;
        conversation_id: string;
        project_id: string | null;
        objective: string;
        status: AgentTask['status'];
        model_used: string | null;
        final_result: string | null;
        created_at: string;
        completed_at: string | null;
      }
    | undefined;
  if (!row) return null;

  const steps = db
    .prepare('SELECT * FROM task_steps WHERE task_id = ? ORDER BY step_order ASC')
    .all(taskId) as Array<{
    id: string;
    task_id: string;
    step_order: number;
    title: string;
    status: AgentStep['status'];
    tool_id: string | null;
    summary: string | null;
  }>;

  return {
    id: row.id,
    conversationId: row.conversation_id,
    projectId: row.project_id,
    objective: row.objective,
    status: row.status,
    modelUsed: row.model_used,
    finalResult: row.final_result,
    createdAt: row.created_at,
    completedAt: row.completed_at,
    steps: steps.map((s) => ({
      id: s.id,
      taskId: s.task_id,
      stepOrder: s.step_order,
      title: s.title,
      status: s.status,
      toolId: s.tool_id,
      summary: s.summary,
    })),
  };
}

export function listTasks(conversationId?: string): AgentTask[] {
  const db = getDb();
  const rows = conversationId
    ? (db.prepare('SELECT id FROM tasks WHERE conversation_id = ? ORDER BY created_at DESC LIMIT 30').all(conversationId) as Array<{
        id: string;
      }>)
    : (db.prepare('SELECT id FROM tasks ORDER BY created_at DESC LIMIT 30').all() as Array<{ id: string }>);

  return rows.map((r) => getAgentTask(r.id)).filter((t): t is AgentTask => t !== null);
}

export function updateAgentTask(
  taskId: string,
  patch: { status?: AgentTask['status']; finalResult?: string | null; completedAt?: string | null },
): void {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM tasks WHERE id = ?').get(taskId) as
    | { status: string; final_result: string | null; completed_at: string | null }
    | undefined;
  if (!existing) return;

  db.prepare('UPDATE tasks SET status = ?, final_result = ?, completed_at = ? WHERE id = ?').run(
    patch.status ?? existing.status,
    patch.finalResult !== undefined ? patch.finalResult : existing.final_result,
    patch.completedAt !== undefined ? patch.completedAt : existing.completed_at,
    taskId,
  );
}

export function upsertTaskStep(step: AgentStep): void {
  const db = getDb();
  db.prepare(`
    INSERT INTO task_steps (id, task_id, step_order, title, status, tool_id, summary)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      title = excluded.title,
      status = excluded.status,
      tool_id = excluded.tool_id,
      summary = excluded.summary
  `).run(step.id, step.taskId, step.stepOrder, step.title, step.status, step.toolId, step.summary);
}

export function logToolExecution(input: {
  taskId?: string | null;
  toolId: string;
  inputJson: string;
  outputJson: string | null;
  permissionLevel: PermissionLevel;
  approvalStatus: ApprovalStatus;
  durationMs: number | null;
  errorMessage: string | null;
}): ToolExecutionRecord {
  const db = getDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO tool_executions (
      id, task_id, tool_id, input_json, output_json, permission_level,
      approval_status, duration_ms, error_message, executed_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    input.taskId ?? null,
    input.toolId,
    input.inputJson,
    input.outputJson,
    input.permissionLevel,
    input.approvalStatus,
    input.durationMs,
    input.errorMessage,
    now,
  );

  return {
    id,
    taskId: input.taskId ?? null,
    toolId: input.toolId,
    inputJson: input.inputJson,
    outputJson: input.outputJson,
    permissionLevel: input.permissionLevel,
    approvalStatus: input.approvalStatus,
    durationMs: input.durationMs,
    errorMessage: input.errorMessage,
    executedAt: now,
  };
}

export function listToolExecutions(limit = 50): ToolExecutionRecord[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM tool_executions ORDER BY executed_at DESC LIMIT ?')
    .all(limit) as Array<{
    id: string;
    task_id: string | null;
    tool_id: string;
    input_json: string;
    output_json: string | null;
    permission_level: PermissionLevel;
    approval_status: ApprovalStatus;
    duration_ms: number | null;
    error_message: string | null;
    executed_at: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    taskId: r.task_id,
    toolId: r.tool_id,
    inputJson: r.input_json,
    outputJson: r.output_json,
    permissionLevel: r.permission_level,
    approvalStatus: r.approval_status,
    durationMs: r.duration_ms,
    errorMessage: r.error_message,
    executedAt: r.executed_at,
  }));
}

export function searchLocalKnowledge(query: string): SearchResults {
  const clean = query.trim().toLowerCase();
  if (!clean) {
    return { conversations: [], memories: [], projectFiles: [] };
  }
  const like = `%${clean}%`;
  const db = getDb();

  const convRows = db
    .prepare(`
      SELECT DISTINCT c.id, c.title, c.updated_at,
        COALESCE(
          (SELECT substr(m.content, 1, 140) FROM messages m WHERE m.conversation_id = c.id AND LOWER(m.content) LIKE ? LIMIT 1),
          c.summary,
          ''
        ) AS snippet
      FROM conversations c
      LEFT JOIN messages m ON m.conversation_id = c.id
      WHERE LOWER(c.title) LIKE ? OR LOWER(m.content) LIKE ?
      ORDER BY c.updated_at DESC
      LIMIT 25
    `)
    .all(like, like, like) as Array<{ id: string; title: string; updated_at: string; snippet: string }>;

  const memories = listMemories({ query: clean });

  const fileRows = db
    .prepare(`
      SELECT pf.*, p.name AS project_name
      FROM project_files pf
      JOIN projects p ON p.id = pf.project_id
      WHERE LOWER(pf.relative_path) LIKE ? OR LOWER(pf.extracted_summary) LIKE ?
      ORDER BY pf.added_at DESC
      LIMIT 25
    `)
    .all(like, like) as Array<{
    id: string;
    project_id: string;
    relative_path: string;
    file_type: string;
    size_bytes: number;
    extracted_summary: string;
    added_at: string;
    project_name: string;
  }>;

  return {
    conversations: convRows.map((c) => ({
      id: c.id,
      title: c.title,
      updatedAt: c.updated_at,
      snippet: c.snippet,
    })),
    memories,
    projectFiles: fileRows.map((f) => ({
      id: f.id,
      projectId: f.project_id,
      relativePath: f.relative_path,
      fileType: f.file_type,
      sizeBytes: Number(f.size_bytes),
      extractedSummary: f.extracted_summary,
      addedAt: f.added_at,
      projectName: f.project_name,
    })),
  };
}

export function getDiagnostics(environment: 'cloud_preview' | 'local_dev' | 'tauri_desktop' = 'local_dev'): SystemDiagnostics {
  const db = getDb();
  const settings = getSettings();
  const count = (table: string): number => {
    const row = db.prepare(`SELECT COUNT(*) AS cnt FROM ${table}`).get() as { cnt: number };
    return Number(row.cnt);
  };

  let sqliteSizeBytes = 0;
  try {
    sqliteSizeBytes = fs.statSync(activeDbPath).size;
  } catch {
    sqliteSizeBytes = 0;
  }

  const workspaceRoot = path.resolve(process.env.NOVAIR_WORKSPACE_ROOT || process.cwd());
  const configuredAllowedDirs = Array.from(
    new Set(
      (process.env.NOVAIR_ALLOWED_DIRS || '.')
        .split(',')
        .map((d) => d.trim())
        .filter(Boolean)
        .map((d) => path.resolve(d)),
    ),
  );
  const parsedAgentPort = Number(process.env.NOVAIR_AGENT_PORT);
  const localAgentPort =
    Number.isInteger(parsedAgentPort) && parsedAgentPort > 0 && parsedAgentPort <= 65535
      ? parsedAgentPort
      : 47719;

  return {
    runtime: 'browser-express',
    environment,
    platform: process.platform,
    arch: process.arch,
    nodeVersion: process.version,
    sqlitePath: activeDbPath,
    sqliteSizeBytes,
    ollamaBaseUrl: settings.ollamaBaseUrl,
    localOnlyMode: settings.localOnlyMode,
    counts: {
      conversations: count('conversations'),
      messages: count('messages'),
      projects: count('projects'),
      memories: count('memories'),
      tasks: count('tasks'),
      toolExecutions: count('tool_executions'),
    },
    securityPolicy: {
      workspaceRoot,
      allowedDirectories: configuredAllowedDirs,
      localAgentUrl: `http://127.0.0.1:${localAgentPort}`,
      toolCount: 32,
      allowedTerminalCommands: [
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
      ],
      blockedTerminalCommands: [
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
      ],
      blockedSegments: ['node_modules', '.git', '.ssh', '.aws', '.gnupg', 'keychains', 'cookies', 'dist', 'target'],
      blockedFiles: ['.env*', '*.pem', '*.key', '*.p12', 'id_rsa*', 'id_ed25519*', 'novair.db*', 'credentials.json', '.netrc'],
      guardrails: [
        'Local Agent binds strictly to 127.0.0.1:47719 with Origin/PNA filtering and in-memory one-time Bearer pairing.',
        'Non-root process enforcement: Local Agent refuses to start as root (UID 0).',
        'Shell-free command spawning (shell: false) with an 18-command allowlist and shell metacharacter rejection.',
        'Workspace path confinement with symlink traversal checks and automatic secret-file exclusion.',
        'Diff previews and timestamped .novair-backups/ snapshots before file modifications.',
        'Playwright browser automation halts immediately on CAPTCHA or password walls.',
      ],
    },
  };
}

export function exportBackup(): Record<string, unknown> {
  const db = getDb();
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    projects: db.prepare('SELECT * FROM projects').all(),
    project_files: db.prepare('SELECT * FROM project_files').all(),
    conversations: db.prepare('SELECT * FROM conversations').all(),
    messages: db.prepare('SELECT * FROM messages').all(),
    memories: db.prepare('SELECT * FROM memories').all(),
    settings: db.prepare('SELECT * FROM settings').all(),
    model_configs: db.prepare('SELECT * FROM model_configs').all(),
  };
}

export function restoreBackup(payload: Record<string, unknown>): { restoredConversations: number; restoredProjects: number; restoredMemories: number } {
  const db = getDb();
  const projects = Array.isArray(payload.projects) ? payload.projects : [];
  const conversations = Array.isArray(payload.conversations) ? payload.conversations : [];
  const messages = Array.isArray(payload.messages) ? payload.messages : [];
  const memories = Array.isArray(payload.memories) ? payload.memories : [];

  db.exec('BEGIN TRANSACTION;');
  try {
    const insProject = db.prepare(`
      INSERT OR REPLACE INTO projects (id, name, description, instructions, workspace_path, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    for (const p of projects as Array<Record<string, unknown>>) {
      insProject.run(
        String(p.id),
        String(p.name ?? 'Restored Project'),
        String(p.description ?? ''),
        String(p.instructions ?? ''),
        String(p.workspace_path ?? '.'),
        String(p.created_at ?? new Date().toISOString()),
        String(p.updated_at ?? new Date().toISOString()),
      );
    }

    const insConv = db.prepare(`
      INSERT OR REPLACE INTO conversations (id, title, project_id, model_mode, saved, summary, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const c of conversations as Array<Record<string, unknown>>) {
      insConv.run(
        String(c.id),
        String(c.title ?? 'Restored Chat'),
        c.project_id ? String(c.project_id) : null,
        String(c.model_mode ?? 'auto'),
        Number(c.saved ?? 0),
        c.summary ? String(c.summary) : null,
        String(c.created_at ?? new Date().toISOString()),
        String(c.updated_at ?? new Date().toISOString()),
      );
    }

    const insMsg = db.prepare(`
      INSERT OR REPLACE INTO messages (
        id, conversation_id, role, content, model_used, routing_reason,
        attachments_json, tool_calls_json, status, error_message, created_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const m of messages as Array<Record<string, unknown>>) {
      insMsg.run(
        String(m.id),
        String(m.conversation_id),
        String(m.role ?? 'user'),
        String(m.content ?? ''),
        m.model_used ? String(m.model_used) : null,
        m.routing_reason ? String(m.routing_reason) : null,
        String(m.attachments_json ?? '[]'),
        String(m.tool_calls_json ?? '[]'),
        String(m.status ?? 'complete'),
        m.error_message ? String(m.error_message) : null,
        String(m.created_at ?? new Date().toISOString()),
      );
    }

    const insMem = db.prepare(`
      INSERT OR REPLACE INTO memories (id, tier, project_id, conversation_id, content, content_hash, source, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const mem of memories as Array<Record<string, unknown>>) {
      const content = String(mem.content ?? '');
      if (containsSensitivePattern(content)) continue;
      insMem.run(
        String(mem.id),
        String(mem.tier ?? 'long_term'),
        mem.project_id ? String(mem.project_id) : null,
        mem.conversation_id ? String(mem.conversation_id) : null,
        content,
        String(mem.content_hash ?? hashMemory(content)),
        String(mem.source ?? 'restore'),
        String(mem.created_at ?? new Date().toISOString()),
        String(mem.updated_at ?? new Date().toISOString()),
      );
    }

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  return {
    restoredProjects: projects.length,
    restoredConversations: conversations.length,
    restoredMemories: memories.length,
  };
}
