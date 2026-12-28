import 'dotenv/config';
import http from 'node:http';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import express from 'express';
import { WebSocketServer, type WebSocket } from 'ws';
import type { AgentPermissions, BatchEditOperation, LocalAgentStatus } from '../src/types/novair.js';
import { checkMacAppRunning, listInstalledMacApps, openMacApplication } from './apps.js';
import { LocalBrowserController } from './browser.js';
import {
  analyzeProjectStructure,
  applyMultiFileTransaction,
  copyProjectFile,
  createProjectDirectory,
  createProjectFile,
  deleteProjectFile,
  findErrorRelatedFiles,
  listDirectory,
  listFileBackups,
  listWorkspaceTree,
  previewOrEditProjectFile,
  readMultipleProjectFiles,
  readProjectFile,
  renameOrMovePath,
  restoreFileBackup,
  rollbackTransaction,
  searchFilesByName,
  searchInProject,
} from './files.js';
import { AgentPermissionManager } from './permissions.js';
import { PreviewEngineManager, scaffoldProjectTemplate } from './preview.js';
import { AgentAuthManager, applyStrictCors, ensureNonRootProcess, isOriginAllowed } from './security.js';
import { TerminalProcessManager } from './terminal.js';

export interface LocalAgentInstance {
  port: number;
  pairingCode: string;
  stop: () => Promise<void>;
}

export async function startLocalAgent(customPort?: number): Promise<LocalAgentInstance> {
  ensureNonRootProcess();

  const parsedEnvPort = Number(process.env.NOVAIR_AGENT_PORT);
  const envPort =
    Number.isInteger(parsedEnvPort) && parsedEnvPort > 0 && parsedEnvPort <= 65535
      ? parsedEnvPort
      : 47719;
  const port = customPort ?? envPort;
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
  }, 'local_agent');

  const previewManager = new PreviewEngineManager('local_agent', (reloadEvent) => {
    broadcast({ type: 'preview_reload', ...reloadEvent });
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

  // --- Terminal Control & Interactive Multi-Session Routes ---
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

  app.get('/agent/terminal/sessions', (_req, res) => {
    try {
      const perms = permissionManager.getPermissions();
      if (!perms.readOnly && !perms.terminalExecution) {
        res.status(403).json({ error: 'Permission "readOnly" or "terminalExecution" is required.' });
        return;
      }
      res.json({ sessions: terminalManager.listSessions() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to list terminal sessions' });
    }
  });

  app.post('/agent/terminal/sessions', (req, res) => {
    try {
      permissionManager.assertAllowed('terminalExecution', 'creating interactive terminal session');
      const title = typeof req.body?.title === 'string' ? req.body.title : undefined;
      const cwd = typeof req.body?.cwd === 'string' ? req.body.cwd : '.';
      const session = terminalManager.createSession({
        title,
        cwd,
        allowedDirectories: permissionManager.getAllowedDirectories(),
      });
      res.json({ ok: true, session });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create terminal session';
      res.status(msg.startsWith('Permission ') ? 403 : 400).json({ error: msg });
    }
  });

  app.post('/agent/terminal/sessions/:id/exec', async (req, res) => {
    try {
      permissionManager.assertAllowed('terminalExecution', 'running command in terminal session');
      const commandLine = String(req.body?.commandLine ?? '');
      const background = Boolean(req.body?.background);
      const timeoutMs = typeof req.body?.timeoutMs === 'number' ? req.body.timeoutMs : undefined;
      const result = await terminalManager.runInSession({
        sessionId: req.params.id,
        commandLine,
        allowedDirectories: permissionManager.getAllowedDirectories(),
        background,
        timeoutMs,
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Command execution failed';
      res.status(msg.startsWith('Permission ') ? 403 : 400).json({ error: msg });
    }
  });

  app.post('/agent/terminal/sessions/:id/input', (req, res) => {
    try {
      permissionManager.assertAllowed('terminalExecution', 'sending stdin to terminal session');
      const sent = terminalManager.sendSessionStdin(req.params.id, String(req.body?.text ?? ''));
      if (!sent) {
        res.status(400).json({ error: 'No active running process accepting stdin in this session.' });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to send input';
      res.status(msg.startsWith('Permission ') ? 403 : 400).json({ error: msg });
    }
  });

  app.post('/agent/terminal/sessions/:id/stop', (req, res) => {
    try {
      permissionManager.assertAllowed('terminalExecution', 'stopping terminal session process');
      const session = terminalManager.stopSession(req.params.id);
      if (!session) {
        res.status(404).json({ error: 'Terminal session not found.' });
        return;
      }
      res.json({ ok: true, session });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to stop session';
      res.status(msg.startsWith('Permission ') ? 403 : 400).json({ error: msg });
    }
  });

  app.delete('/agent/terminal/sessions/:id', (req, res) => {
    try {
      permissionManager.assertAllowed('terminalExecution', 'closing terminal session');
      const closed = terminalManager.closeSession(req.params.id);
      res.json({ ok: closed });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to close session';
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

  // --- Live Project Preview Engine Routes ---
  app.get('/agent/preview/list', (req, res) => {
    try {
      permissionManager.assertAllowed('readOnly', 'listing live preview servers');
      const baseDir = typeof req.query.baseDir === 'string' ? req.query.baseDir : undefined;
      res.json({
        running: previewManager.listPreviews(),
        folders: previewManager.listAvailableProjectFolders(permissionManager.getAllowedDirectories(), baseDir),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to list previews';
      res.status(msg.startsWith('Permission ') ? 403 : 400).json({ error: msg });
    }
  });

  app.post('/agent/preview/scaffold', (req, res) => {
    try {
      permissionManager.assertAllowed('fileEditing', 'scaffolding starter preview project');
      const name = String(req.body?.name ?? 'novair-app');
      const template = req.body?.template === 'react-vite' ? 'react-vite' : 'html';
      const title = typeof req.body?.title === 'string' ? req.body.title : undefined;
      const baseDir = typeof req.body?.baseDir === 'string' ? req.body.baseDir : undefined;
      res.json({
        ok: true,
        ...scaffoldProjectTemplate({
          name,
          template,
          title,
          allowedDirs: permissionManager.getAllowedDirectories(),
          baseDir,
        }),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Scaffold failed';
      res.status(msg.startsWith('Permission ') ? 403 : 400).json({ error: msg });
    }
  });

  app.post('/agent/preview/start', async (req, res) => {
    try {
      permissionManager.assertAllowed('terminalExecution', 'starting live project preview server');
      const projectPath = String(req.body?.projectPath ?? 'previews/demo');
      const name = typeof req.body?.name === 'string' ? req.body.name : undefined;
      const baseDir = typeof req.body?.baseDir === 'string' ? req.body.baseDir : undefined;
      const preview = await previewManager.startPreview({
        projectPath,
        name,
        allowedDirs: permissionManager.getAllowedDirectories(),
        baseDir,
      });
      res.json({ ok: true, preview });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to start preview server';
      res.status(msg.startsWith('Permission ') ? 403 : 400).json({ error: msg });
    }
  });

  app.post('/agent/preview/stop', async (req, res) => {
    try {
      permissionManager.assertAllowed('terminalExecution', 'stopping live preview server');
      const preview = await previewManager.stopPreview(String(req.body?.id ?? ''));
      if (!preview) {
        res.status(404).json({ error: 'Preview server not found.' });
        return;
      }
      res.json({ ok: true, preview });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to stop preview';
      res.status(msg.startsWith('Permission ') ? 403 : 400).json({ error: msg });
    }
  });

  app.post('/agent/preview/restart', async (req, res) => {
    try {
      permissionManager.assertAllowed('terminalExecution', 'restarting live preview server');
      const baseDir = typeof req.body?.baseDir === 'string' ? req.body.baseDir : undefined;
      const preview = await previewManager.restartPreview(
        String(req.body?.id ?? ''),
        permissionManager.getAllowedDirectories(),
        baseDir,
      );
      res.json({ ok: true, preview });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to restart preview';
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

  app.post('/agent/browser/scroll', async (req, res) => {
    try {
      permissionManager.assertAllowed('browserControl', 'scrolling browser page');
      const direction = (req.body?.direction as 'up' | 'down' | 'top' | 'bottom') || 'down';
      const amount = typeof req.body?.amount === 'number' ? req.body.amount : 600;
      const result = await browserController.scrollPage(direction, amount);
      res.json({ ok: true, ...result });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Scroll failed';
      res.status(msg.startsWith('Permission ') ? 403 : 400).json({ error: msg });
    }
  });

  app.get('/agent/browser/inspect', async (_req, res) => {
    try {
      permissionManager.assertAllowed('browserControl', 'inspecting browser DOM & errors');
      const result = await browserController.inspectDom();
      res.json({ ok: true, ...result });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'DOM inspection failed';
      res.status(msg.startsWith('Permission ') ? 403 : 400).json({ error: msg });
    }
  });

  app.post('/agent/browser/wait', async (req, res) => {
    try {
      permissionManager.assertAllowed('browserControl', 'waiting for element in browser');
      const selector = String(req.body?.selector ?? '');
      const timeoutMs = typeof req.body?.timeoutMs === 'number' ? req.body.timeoutMs : 8000;
      const result = await browserController.waitForElement(selector, timeoutMs);
      res.json({ ok: true, ...result });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Wait failed';
      res.status(msg.startsWith('Permission ') ? 403 : 400).json({ error: msg });
    }
  });

  app.get('/agent/browser/tabs', async (_req, res) => {
    try {
      permissionManager.assertAllowed('browserControl', 'listing browser tabs');
      res.json({ ok: true, tabs: await browserController.listTabs() });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to list tabs';
      res.status(msg.startsWith('Permission ') ? 403 : 400).json({ error: msg });
    }
  });

  app.post('/agent/browser/tabs/new', async (req, res) => {
    try {
      permissionManager.assertAllowed('browserControl', 'opening new browser tab');
      const url = typeof req.body?.url === 'string' ? req.body.url : undefined;
      res.json({ ok: true, tabs: await browserController.newTab(url) });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to open tab';
      res.status(msg.startsWith('Permission ') ? 403 : 400).json({ error: msg });
    }
  });

  app.post('/agent/browser/tabs/switch', async (req, res) => {
    try {
      permissionManager.assertAllowed('browserControl', 'switching browser tab');
      const index = Number(req.body?.index ?? 0);
      res.json({ ok: true, tabs: await browserController.switchTab(index) });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to switch tab';
      res.status(msg.startsWith('Permission ') ? 403 : 400).json({ error: msg });
    }
  });

  app.post('/agent/browser/tabs/close', async (req, res) => {
    try {
      permissionManager.assertAllowed('browserControl', 'closing browser tab');
      const index = Number(req.body?.index ?? 0);
      res.json({ ok: true, tabs: await browserController.closeTab(index) });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to close tab';
      res.status(msg.startsWith('Permission ') ? 403 : 400).json({ error: msg });
    }
  });

  app.post('/agent/browser/back', async (_req, res) => {
    try {
      permissionManager.assertAllowed('browserControl', 'navigating browser back');
      res.json({ ok: true, ...(await browserController.goBack()) });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Back failed';
      res.status(msg.startsWith('Permission ') ? 403 : 400).json({ error: msg });
    }
  });

  app.post('/agent/browser/forward', async (_req, res) => {
    try {
      permissionManager.assertAllowed('browserControl', 'navigating browser forward');
      res.json({ ok: true, ...(await browserController.goForward()) });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Forward failed';
      res.status(msg.startsWith('Permission ') ? 403 : 400).json({ error: msg });
    }
  });

  app.post('/agent/browser/viewport', async (req, res) => {
    try {
      permissionManager.assertAllowed('browserControl', 'changing browser viewport');
      const preset = (req.body?.preset as 'desktop' | 'tablet' | 'mobile') || 'desktop';
      res.json({ ok: true, viewport: await browserController.setViewport(preset) });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Viewport change failed';
      res.status(msg.startsWith('Permission ') ? 403 : 400).json({ error: msg });
    }
  });

  app.get('/agent/browser/errors', (req, res) => {
    try {
      permissionManager.assertAllowed('browserControl', 'reading browser console errors');
      const clear = req.query.clear === 'true';
      res.json({ ok: true, errors: browserController.getErrors(clear) });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to fetch errors';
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

  // --- Local Project File System, Batch Transactions & Backups Routes ---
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

  app.get('/agent/files/tree', (req, res) => {
    try {
      permissionManager.assertAllowed('readOnly', 'listing project workspace tree');
      const relPath = typeof req.query.path === 'string' ? req.query.path : '.';
      const maxDepth = Number(req.query.maxDepth ?? 4);
      const baseDir = typeof req.query.baseDir === 'string' ? req.query.baseDir : undefined;
      res.json(listWorkspaceTree(relPath, maxDepth, permissionManager.getAllowedDirectories(), baseDir));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load tree';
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

  app.post('/agent/files/read-multiple', (req, res) => {
    try {
      permissionManager.assertAllowed('readOnly', 'reading multiple files');
      const paths = Array.isArray(req.body?.paths) ? req.body.paths.map(String) : [];
      const baseDir = typeof req.body?.baseDir === 'string' ? req.body.baseDir : undefined;
      res.json(readMultipleProjectFiles(paths, permissionManager.getAllowedDirectories(), baseDir));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to read files';
      res.status(msg.startsWith('Permission ') ? 403 : 400).json({ error: msg });
    }
  });

  app.get('/agent/files/search-names', (req, res) => {
    try {
      permissionManager.assertAllowed('readOnly', 'searching files by name');
      const pattern = String(req.query.pattern ?? '');
      const baseDir = typeof req.query.baseDir === 'string' ? req.query.baseDir : undefined;
      res.json(searchFilesByName(pattern, permissionManager.getAllowedDirectories(), baseDir));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Filename search failed';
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

  app.post('/agent/files/rename', (req, res) => {
    try {
      permissionManager.assertAllowed('fileEditing', 'renaming or moving files');
      const from = String(req.body?.from ?? '');
      const to = String(req.body?.to ?? '');
      const baseDir = typeof req.body?.baseDir === 'string' ? req.body.baseDir : undefined;
      res.json(renameOrMovePath(from, to, permissionManager.getAllowedDirectories(), baseDir));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Rename failed';
      res.status(msg.startsWith('Permission ') ? 403 : 400).json({ error: msg });
    }
  });

  app.post('/agent/files/copy', (req, res) => {
    try {
      permissionManager.assertAllowed('fileEditing', 'copying files');
      const from = String(req.body?.from ?? '');
      const to = String(req.body?.to ?? '');
      const baseDir = typeof req.body?.baseDir === 'string' ? req.body.baseDir : undefined;
      res.json(copyProjectFile(from, to, permissionManager.getAllowedDirectories(), baseDir));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Copy failed';
      res.status(msg.startsWith('Permission ') ? 403 : 400).json({ error: msg });
    }
  });

  app.post('/agent/files/delete', (req, res) => {
    try {
      permissionManager.assertAllowed('fileEditing', 'deleting files');
      const relPath = String(req.body?.path ?? '');
      const baseDir = typeof req.body?.baseDir === 'string' ? req.body.baseDir : undefined;
      res.json(deleteProjectFile(relPath, permissionManager.getAllowedDirectories(), baseDir));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Delete failed';
      res.status(msg.startsWith('Permission ') ? 403 : 400).json({ error: msg });
    }
  });

  app.post('/agent/files/batch', (req, res) => {
    try {
      permissionManager.assertAllowed('fileEditing', 'applying atomic multi-file changes');
      const operations = (Array.isArray(req.body?.operations) ? req.body.operations : []) as BatchEditOperation[];
      const baseDir = typeof req.body?.baseDir === 'string' ? req.body.baseDir : undefined;
      const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;
      res.json(
        applyMultiFileTransaction({
          operations,
          allowedDirs: permissionManager.getAllowedDirectories(),
          baseDir,
          reason,
        }),
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Batch transaction failed';
      res.status(msg.startsWith('Permission ') ? 403 : 400).json({ error: msg });
    }
  });

  app.post('/agent/files/rollback', (req, res) => {
    try {
      permissionManager.assertAllowed('fileEditing', 'rolling back batch transaction');
      const transactionId = String(req.body?.transactionId ?? '');
      const baseDir = typeof req.body?.baseDir === 'string' ? req.body.baseDir : undefined;
      res.json(rollbackTransaction(transactionId, permissionManager.getAllowedDirectories(), baseDir));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Rollback failed';
      res.status(msg.startsWith('Permission ') ? 403 : 400).json({ error: msg });
    }
  });

  app.get('/agent/files/backups', (req, res) => {
    try {
      permissionManager.assertAllowed('readOnly', 'listing file backups and transactions');
      const baseDir = typeof req.query.baseDir === 'string' ? req.query.baseDir : undefined;
      res.json(listFileBackups(permissionManager.getAllowedDirectories(), baseDir));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to list backups';
      res.status(msg.startsWith('Permission ') ? 403 : 400).json({ error: msg });
    }
  });

  app.post('/agent/files/restore', (req, res) => {
    try {
      permissionManager.assertAllowed('fileEditing', 'restoring file backup');
      const backupId = String(req.body?.backupId ?? '');
      const baseDir = typeof req.body?.baseDir === 'string' ? req.body.baseDir : undefined;
      res.json(restoreFileBackup(backupId, permissionManager.getAllowedDirectories(), baseDir));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Restore failed';
      res.status(msg.startsWith('Permission ') ? 403 : 400).json({ error: msg });
    }
  });

  // --- Graceful Stop Endpoint ---
  let stopping = false;
  const stopServer = async () => {
    if (stopping) return;
    stopping = true;
    terminalManager.stopAll();
    await previewManager.stopAll();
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
