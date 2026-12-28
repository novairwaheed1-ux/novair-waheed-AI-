import 'dotenv/config';
import http from 'node:http';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import express from 'express';
import { WebSocketServer, type WebSocket } from 'ws';
import type { AgentPermissions, LocalAgentStatus } from '../src/types/novair.js';
import { checkMacAppRunning, listInstalledMacApps, openMacApplication } from './apps.js';
import { LocalBrowserController } from './browser.js';
import {
  analyzeProjectStructure,
  createProjectDirectory,
  createProjectFile,
  findErrorRelatedFiles,
  listDirectory,
  previewOrEditProjectFile,
  readProjectFile,
  searchInProject,
} from './files.js';
import { AgentPermissionManager } from './permissions.js';
import { AgentAuthManager, applyStrictCors, ensureNonRootProcess, isOriginAllowed } from './security.js';
import { TerminalProcessManager } from './terminal.js';

export interface LocalAgentInstance {
  port: number;
  pairingCode: string;
  stop: () => Promise<void>;
}

export async function startLocalAgent(customPort?: number): Promise<LocalAgentInstance> {
  ensureNonRootProcess();

  const port = customPort ?? Number(process.env.NOVAIR_AGENT_PORT || 47719);
  const startedAt = Date.now();
  const authManager = new AgentAuthManager();
  const permissionManager = new AgentPermissionManager();
  const browserController = new LocalBrowserController();
  const authenticatedSockets = new Set<WebSocket>();

  const broadcast = (payload: unknown) => {
    const encoded = JSON.stringify(payload);
    for (const ws of authenticatedSockets) {
      if (ws.readyState === ws.OPEN) {
        ws.send(encoded);
      }
    }
  };

  const terminalManager = new TerminalProcessManager((evt) => {
    broadcast(evt);
  });

  const buildStatus = (): LocalAgentStatus => ({
    connected: true,
    authenticated: true,
    url: `http://127.0.0.1:${port}`,
    platform: process.platform,
    arch: process.arch,
    hostname: os.hostname(),
    isRootBlocked: typeof process.getuid === 'function' ? process.getuid() === 0 : false,
    pid: process.pid,
    uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
    permissions: permissionManager.getPermissions(),
    allowedDirectories: permissionManager.getAllowedDirectories(),
    runningProcesses: terminalManager.listProcesses(),
    browserActive: browserController.isActive(),
    error: null,
  });

  const app = express();
  app.use(express.json({ limit: '10mb' }));
  app.use(applyStrictCors);

  // Public local health probe (no tokens, secrets, or sensitive details exposed)
  app.get('/agent/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'novair-local-agent',
      platform: process.platform,
      arch: process.arch,
      hostname: os.hostname(),
      port,
      uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
    });
  });

  // One-time pairing exchange -> returns session Bearer token kept in browser memory
  app.post('/agent/pair', (req, res) => {
    const code = String(req.body?.pairingCode ?? '');
    if (!code.trim()) {
      res.status(400).json({ error: 'Pairing code is required.' });
      return;
    }
    const result = authManager.exchangePairingCode(code);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({
      ok: true,
      token: result.token,
      status: buildStatus(),
    });
  });

  // Strict Bearer Authentication middleware for all operational endpoints
  const requireAuth: express.RequestHandler = (req, res, next) => {
    if (!authManager.verifyBearer(req.headers.authorization)) {
      res.status(401).json({ error: 'Unauthorized. Pair NOVAIR Local Agent first.' });
      return;
    }
    next();
  };

  app.use('/agent', requireAuth);

  // --- Agent Status, Permissions & Workspace Controls ---
  app.get('/agent/status', (_req, res) => {
    res.json(buildStatus());
  });

  app.post('/agent/permissions', (req, res) => {
    const patch = (req.body ?? {}) as Partial<AgentPermissions>;
    const updated = permissionManager.updatePermissions(patch);
    const status = buildStatus();
    broadcast({ type: 'status_update', status });
    res.json({ ok: true, permissions: updated, status });
  });

  app.post('/agent/workspaces', (req, res) => {
    try {
      const dirPath = String(req.body?.path ?? '');
      const allowedDirectories = permissionManager.addAllowedDirectory(dirPath);
      const status = buildStatus();
      broadcast({ type: 'status_update', status });
      res.json({ ok: true, allowedDirectories, status });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to add workspace directory' });
    }
  });

  app.delete('/agent/workspaces', (req, res) => {
    try {
      const dirPath = String(req.body?.path ?? req.query.path ?? '');
      const allowedDirectories = permissionManager.removeAllowedDirectory(dirPath);
      const status = buildStatus();
      broadcast({ type: 'status_update', status });
      res.json({ ok: true, allowedDirectories, status });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to remove workspace directory' });
    }
  });

  // --- Terminal Control Routes ---
  app.post('/agent/terminal/exec', async (req, res) => {
    try {
      permissionManager.assertAllowed('terminalExecution', 'executing local terminal commands');
      const command = String(req.body?.command ?? '');
      const args = Array.isArray(req.body?.args) ? req.body.args.map((a: unknown) => String(a)) : [];
      const cwd = String(req.body?.cwd ?? '.');
      const reason = String(req.body?.reason ?? 'Requested by NOVAIR Agent');
      const background = Boolean(req.body?.background);
      const timeoutMs = typeof req.body?.timeoutMs === 'number' ? req.body.timeoutMs : undefined;

      const result = await terminalManager.runCommand({
        command,
        args,
        cwd,
        reason,
        allowedDirectories: permissionManager.getAllowedDirectories(),
        background,
        timeoutMs,
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Terminal execution failed';
      res.status(msg.startsWith('Permission ') ? 403 : 400).json({ error: msg });
    }
  });

  app.get('/agent/terminal/processes', (_req, res) => {
    try {
      const perms = permissionManager.getPermissions();
      if (!perms.readOnly && !perms.terminalExecution) {
        res.status(403).json({ error: 'Permission "readOnly" or "terminalExecution" is required.' });
        return;
      }
      res.json({ processes: terminalManager.listProcesses() });
    } catch (err) {
      res.status(403).json({ error: err instanceof Error ? err.message : 'Forbidden' });
    }
  });

  app.get('/agent/terminal/:id/logs', (req, res) => {
    try {
      const perms = permissionManager.getPermissions();
      if (!perms.readOnly && !perms.terminalExecution) {
        res.status(403).json({ error: 'Permission "readOnly" or "terminalExecution" is required.' });
        return;
      }
      const data = terminalManager.getProcessLogs(req.params.id);
      if (!data) {
        res.status(404).json({ error: 'Process not found.' });
        return;
      }
      res.json(data);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to fetch logs' });
    }
  });

  app.post('/agent/terminal/:id/stop', (req, res) => {
    try {
      permissionManager.assertAllowed('terminalExecution', 'stopping local terminal processes');
      const stopped = terminalManager.stopProcess(req.params.id);
      if (!stopped) {
        res.status(404).json({ error: 'Process not found.' });
        return;
      }
      res.json({ ok: true, process: stopped });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to stop process';
      res.status(msg.startsWith('Permission ') ? 403 : 400).json({ error: msg });
    }
  });

  // --- macOS Application Control Routes ---
  app.get('/agent/apps', (_req, res) => {
    try {
      permissionManager.assertAllowed('readOnly', 'listing installed macOS applications');
      res.json(listInstalledMacApps());
    } catch (err) {
      res.status(403).json({ error: err instanceof Error ? err.message : 'Forbidden' });
    }
  });

  app.get('/agent/apps/status', async (req, res) => {
    try {
      permissionManager.assertAllowed('readOnly', 'checking application running status');
      const name = String(req.query.name ?? '');
      if (!name.trim()) {
        res.status(400).json({ error: 'Application name query parameter (?name=) is required.' });
        return;
      }
      const result = await checkMacAppRunning(name);
      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to check app status';
      res.status(msg.startsWith('Permission ') ? 403 : 400).json({ error: msg });
    }
  });

  app.post('/agent/apps/open', async (req, res) => {
    try {
      permissionManager.assertAllowed('applicationControl', 'opening macOS applications');
      const appName = String(req.body?.appName ?? '');
      const targetPath = typeof req.body?.targetPath === 'string' ? req.body.targetPath : undefined;
      const result = await openMacApplication({
        appName,
        targetPath,
        allowedDirectories: permissionManager.getAllowedDirectories(),
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to open application';
      res.status(msg.startsWith('Permission ') ? 403 : 400).json({ error: msg });
    }
  });

  // --- Playwright Browser Automation Routes ---
  app.post('/agent/browser/open', async (req, res) => {
    try {
      permissionManager.assertAllowed('browserControl', 'opening URLs in local browser automation');
      const url = String(req.body?.url ?? '');
      const result = await browserController.openPage(url);
      broadcast({ type: 'status_update', status: buildStatus() });
      res.json({ ok: true, ...result });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Browser open failed';
      res.status(msg.startsWith('Permission ') ? 403 : 400).json({ error: msg });
    }
  });

  app.get('/agent/browser/content', async (_req, res) => {
    try {
      permissionManager.assertAllowed('browserControl', 'reading browser page content');
      const result = await browserController.readPageContent();
      res.json({ ok: true, ...result });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to read page content';
      res.status(msg.startsWith('Permission ') ? 403 : 400).json({ error: msg });
    }
  });

  app.post('/agent/browser/click', async (req, res) => {
    try {
      permissionManager.assertAllowed('browserControl', 'clicking browser elements');
      const selector = String(req.body?.selector ?? '');
      if (!selector.trim()) throw new Error('Selector is required.');
      const result = await browserController.clickElement(selector);
      res.json({ ok: true, ...result });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Click action failed';
      res.status(msg.startsWith('Permission ') ? 403 : 400).json({ error: msg });
    }
  });

  app.post('/agent/browser/type', async (req, res) => {
    try {
      permissionManager.assertAllowed('browserControl', 'typing into browser elements');
      const selector = String(req.body?.selector ?? '');
      const text = String(req.body?.text ?? '');
      const pressEnter = Boolean(req.body?.pressEnter);
      if (!selector.trim()) throw new Error('Selector is required.');
      const result = await browserController.typeText(selector, text, pressEnter);
      res.json({ ok: true, ...result });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Type action failed';
      res.status(msg.startsWith('Permission ') ? 403 : 400).json({ error: msg });
    }
  });

  app.post('/agent/browser/fill', async (req, res) => {
    try {
      permissionManager.assertAllowed('browserControl', 'filling browser forms');
      const fields = Array.isArray(req.body?.fields) ? req.body.fields : [];
      const submitSelector = typeof req.body?.submitSelector === 'string' ? req.body.submitSelector : undefined;
      const result = await browserController.fillForm(fields, submitSelector);
      res.json({ ok: true, ...result });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Form fill failed';
      res.status(msg.startsWith('Permission ') ? 403 : 400).json({ error: msg });
    }
  });

  app.post('/agent/browser/screenshot', async (_req, res) => {
    try {
      permissionManager.assertAllowed('browserControl', 'capturing browser screenshots');
      const result = await browserController.takeScreenshot();
      res.json({ ok: true, ...result });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Screenshot failed';
      res.status(msg.startsWith('Permission ') ? 403 : 400).json({ error: msg });
    }
  });

  app.post('/agent/browser/close', async (_req, res) => {
    try {
      permissionManager.assertAllowed('browserControl', 'closing browser session');
      await browserController.close();
      broadcast({ type: 'status_update', status: buildStatus() });
      res.json({ ok: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Close browser failed';
      res.status(msg.startsWith('Permission ') ? 403 : 400).json({ error: msg });
    }
  });

  // --- Local Project File System Routes ---
  app.get('/agent/files/list', (req, res) => {
    try {
      permissionManager.assertAllowed('readOnly', 'listing project directory');
      const relPath = typeof req.query.path === 'string' ? req.query.path : '.';
      const baseDir = typeof req.query.baseDir === 'string' ? req.query.baseDir : undefined;
      res.json(listDirectory(relPath, permissionManager.getAllowedDirectories(), baseDir));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to list directory';
      res.status(msg.startsWith('Permission ') ? 403 : 400).json({ error: msg });
    }
  });

  app.get('/agent/files/read', (req, res) => {
    try {
      permissionManager.assertAllowed('readOnly', 'reading project files');
      const relPath = String(req.query.path ?? '');
      const baseDir = typeof req.query.baseDir === 'string' ? req.query.baseDir : undefined;
      if (!relPath.trim()) throw new Error('File path is required.');
      res.json(readProjectFile(relPath, permissionManager.getAllowedDirectories(), baseDir));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to read file';
      res.status(msg.startsWith('Permission ') ? 403 : 400).json({ error: msg });
    }
  });

  app.post('/agent/files/search', (req, res) => {
    try {
      permissionManager.assertAllowed('readOnly', 'searching project files');
      const query = String(req.body?.query ?? '');
      const relPath = typeof req.body?.path === 'string' ? req.body.path : '.';
      const baseDir = typeof req.body?.baseDir === 'string' ? req.body.baseDir : undefined;
      res.json(searchInProject(query, relPath, permissionManager.getAllowedDirectories(), baseDir));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Search failed';
      res.status(msg.startsWith('Permission ') ? 403 : 400).json({ error: msg });
    }
  });

  app.get('/agent/files/structure', (req, res) => {
    try {
      permissionManager.assertAllowed('readOnly', 'inspecting project structure');
      const maxDepth = Number(req.query.maxDepth ?? 3);
      const baseDir = typeof req.query.baseDir === 'string' ? req.query.baseDir : undefined;
      res.json(analyzeProjectStructure(maxDepth, permissionManager.getAllowedDirectories(), baseDir));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to analyze structure';
      res.status(msg.startsWith('Permission ') ? 403 : 400).json({ error: msg });
    }
  });

  app.post('/agent/files/error-files', (req, res) => {
    try {
      permissionManager.assertAllowed('readOnly', 'detecting files referenced in error logs');
      const errorText = String(req.body?.errorText ?? '');
      const baseDir = typeof req.body?.baseDir === 'string' ? req.body.baseDir : undefined;
      res.json(findErrorRelatedFiles(errorText, permissionManager.getAllowedDirectories(), baseDir));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error detection failed';
      res.status(msg.startsWith('Permission ') ? 403 : 400).json({ error: msg });
    }
  });

  app.post('/agent/files/mkdir', (req, res) => {
    try {
      permissionManager.assertAllowed('fileEditing', 'creating directories');
      const relPath = String(req.body?.path ?? '');
      const baseDir = typeof req.body?.baseDir === 'string' ? req.body.baseDir : undefined;
      if (!relPath.trim()) throw new Error('Directory path is required.');
      res.json(createProjectDirectory(relPath, permissionManager.getAllowedDirectories(), baseDir));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create directory';
      res.status(msg.startsWith('Permission ') ? 403 : 400).json({ error: msg });
    }
  });

  app.post('/agent/files/create', (req, res) => {
    try {
      permissionManager.assertAllowed('fileEditing', 'creating files');
      const relPath = String(req.body?.path ?? '');
      const content = String(req.body?.content ?? '');
      const baseDir = typeof req.body?.baseDir === 'string' ? req.body.baseDir : undefined;
      if (!relPath.trim()) throw new Error('File path is required.');
      res.json(createProjectFile(relPath, content, permissionManager.getAllowedDirectories(), baseDir));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create file';
      res.status(msg.startsWith('Permission ') ? 403 : 400).json({ error: msg });
    }
  });

  app.post('/agent/files/edit', (req, res) => {
    try {
      permissionManager.assertAllowed('fileEditing', 'editing files');
      const relPath = String(req.body?.path ?? '');
      const content = String(req.body?.content ?? '');
      const search = typeof req.body?.search === 'string' ? req.body.search : undefined;
      const baseDir = typeof req.body?.baseDir === 'string' ? req.body.baseDir : undefined;
      const dryRun = Boolean(req.body?.dryRun);
      if (!relPath.trim()) throw new Error('File path is required.');
      res.json(
        previewOrEditProjectFile({
          relPath,
          search,
          content,
          allowedDirs: permissionManager.getAllowedDirectories(),
          baseDir,
          dryRun,
        }),
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to edit file';
      res.status(msg.startsWith('Permission ') ? 403 : 400).json({ error: msg });
    }
  });

  // --- Graceful Stop Endpoint ---
  let stopping = false;
  const stopServer = async () => {
    if (stopping) return;
    stopping = true;
    terminalManager.stopAll();
    await browserController.close();
    for (const ws of authenticatedSockets) {
      ws.close();
    }
    authenticatedSockets.clear();
    await new Promise<void>((resolve) => {
      wss.close(() => {
        server.close(() => resolve());
      });
    });
  };

  app.post('/agent/stop', (_req, res) => {
    res.json({ ok: true, stopping: true });
    setTimeout(() => {
      void stopServer();
    }, 80);
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    const reqUrl = new URL(req.url || '/', `http://127.0.0.1:${port}`);
    if (reqUrl.pathname !== '/ws') {
      socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
      socket.destroy();
      return;
    }
    const origin = req.headers.origin;
    if (origin && !isOriginAllowed(origin)) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  wss.on('connection', (ws) => {
    let authed = false;
    const authTimer = setTimeout(() => {
      if (!authed) {
        ws.close(4001, 'Authentication timeout');
      }
    }, 5000);

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as { type?: string; token?: string };
        if (!authed) {
          if (msg.type === 'auth' && authManager.verifyTokenString(msg.token)) {
            authed = true;
            clearTimeout(authTimer);
            authenticatedSockets.add(ws);
            ws.send(JSON.stringify({ type: 'auth_ok', status: buildStatus() }));
          } else {
            ws.close(4003, 'Unauthorized');
          }
          return;
        }
        if (msg.type === 'ping') {
          ws.send(JSON.stringify({ type: 'pong', status: buildStatus() }));
        }
      } catch {
        if (!authed) {
          ws.close(4003, 'Invalid auth payload');
        }
      }
    });

    ws.on('close', () => {
      clearTimeout(authTimer);
      authenticatedSockets.delete(ws);
    });
  });

  // Strictly bind to loopback 127.0.0.1 only (never 0.0.0.0)
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      server.off('error', reject);
      resolve();
    });
  });

  const pairingCode = authManager.getPairingCode();
  return {
    port,
    pairingCode,
    stop: stopServer,
  };
}

const isDirectEntry =
  typeof process.argv[1] === 'string' && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectEntry) {
  startLocalAgent()
    .then((agent) => {
      const dirs = (process.env.NOVAIR_ALLOWED_DIRS || '.').split(',').map((s) => s.trim()).filter(Boolean);
      console.log('');
      console.log('┌──────────────────────────────────────────────────────────┐');
      console.log('│                NOVAIR Local Agent Ready                  │');
      console.log('├──────────────────────────────────────────────────────────┤');
      console.log(`│  Bind URL     : http://127.0.0.1:${agent.port}                   │`);
      console.log(`│  Pairing Code : ${agent.pairingCode}                              │`);
      console.log(`│  Workspaces   : ${dirs.join(', ').slice(0, 40).padEnd(40)} │`);
      console.log('└──────────────────────────────────────────────────────────┘');
      console.log('Enter this Pairing Code in NOVAIR AI -> Activity -> Local Agent to link your session.');
      console.log('');

      const shutdown = () => {
        void agent.stop().then(() => process.exit(0));
      };
      process.on('SIGINT', shutdown);
      process.on('SIGTERM', shutdown);
    })
    .catch((err) => {
      console.error('NOVAIR Local Agent startup error:', err instanceof Error ? err.message : err);
      process.exit(1);
    });
}
