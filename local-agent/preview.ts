import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import type { PreviewProjectInfo } from '../src/types/novair.js';
import { resolvePathInsideAllowed } from './security.js';

const RUNTIME_ERROR_BRIDGE_SCRIPT = `<script>
(function(){
  if (window.__NOVAIR_PREVIEW_BRIDGE__) return;
  window.__NOVAIR_PREVIEW_BRIDGE__ = true;
  function emit(kind, message, source, line) {
    try {
      window.parent && window.parent.postMessage({
        type: 'novair-preview-error',
        payload: {
          kind: kind,
          message: String(message || 'Unknown error'),
          source: source ? String(source) : undefined,
          line: typeof line === 'number' ? line : undefined,
          timestamp: new Date().toISOString()
        }
      }, '*');
    } catch (_) {}
  }
  var origError = console.error;
  console.error = function() {
    var msg = Array.prototype.slice.call(arguments).map(function(a){
      return typeof a === 'object' ? JSON.stringify(a) : String(a);
    }).join(' ');
    emit('console_error', msg);
    return origError.apply(console, arguments);
  };
  window.addEventListener('error', function(e) {
    emit('page_error', e.message || 'Uncaught error', e.filename, e.lineno);
  });
  window.addEventListener('unhandledrejection', function(e) {
    emit('page_error', 'Unhandled promise rejection: ' + (e.reason && e.reason.message ? e.reason.message : String(e.reason)));
  });
})();
</script>`;

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

export function injectPreviewErrorBridge(html: string): string {
  if (html.includes('__NOVAIR_PREVIEW_BRIDGE__')) return html;
  if (html.includes('</body>')) {
    return html.replace('</body>', `${RUNTIME_ERROR_BRIDGE_SCRIPT}\n</body>`);
  }
  return `${html}\n${RUNTIME_ERROR_BRIDGE_SCRIPT}`;
}

export function sanitizeProjectName(rawName: string): string {
  const cleaned = rawName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  if (!cleaned) {
    throw new Error('Project name must contain alphanumeric characters.');
  }
  return cleaned;
}

export function scaffoldProjectTemplate(opts: {
  name: string;
  template: 'html' | 'react-vite';
  title?: string;
  allowedDirs: string[];
  baseDir?: string;
}): {
  projectName: string;
  template: 'html' | 'react-vite';
  relativePath: string;
  fullPath: string;
  filesCreated: string[];
} {
  const projectName = sanitizeProjectName(opts.name);
  const relDir = path.join('previews', projectName);
  const { resolved, root } = resolvePathInsideAllowed(relDir, opts.allowedDirs, opts.baseDir);
  const pageTitle = (opts.title || projectName).trim();

  fs.mkdirSync(resolved, { recursive: true });
  const filesCreated: string[] = [];

  const writeFile = (rel: string, content: string) => {
    const dest = path.join(resolved, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, content, 'utf8');
    filesCreated.push(path.relative(root, dest).replace(/\\/g, '/'));
  };

  if (opts.template === 'react-vite') {
    writeFile(
      'package.json',
      JSON.stringify(
        {
          name: projectName,
          private: true,
          version: '0.1.0',
          type: 'module',
          scripts: {
            dev: 'vite',
            build: 'vite build',
          },
          dependencies: {
            react: '^19.0.0',
            'react-dom': '^19.0.0',
          },
          devDependencies: {
            '@vitejs/plugin-react': '^4.3.4',
            vite: '^6.0.0',
          },
        },
        null,
        2,
      ),
    );
    writeFile(
      'vite.config.ts',
      `import { defineConfig } from 'vite';\nimport react from '@vitejs/plugin-react';\n\nexport default defineConfig({\n  plugins: [react()],\n});\n`,
    );
    writeFile(
      'index.html',
      `<!doctype html>
<html lang="ar" dir="rtl">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${pageTitle}</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
    ${RUNTIME_ERROR_BRIDGE_SCRIPT}
  </body>
</html>
`,
    );
    writeFile(
      'src/index.css',
      `:root { font-family: system-ui, -apple-system, sans-serif; color-scheme: dark; }
body { margin: 0; background: #070709; color: #f4f4f6; min-height: 100vh; display: grid; place-items: center; }
.card { background: #111216; border: 1px solid #262932; border-radius: 20px; padding: 32px; max-width: 520px; box-shadow: 0 24px 60px rgba(0,0,0,0.45); }
.badge { display: inline-block; padding: 4px 12px; border-radius: 999px; background: rgba(200,255,46,0.14); color: #C8FF2E; font-size: 12px; font-weight: 700; }
button { background: #C8FF2E; color: #070709; border: 0; border-radius: 12px; padding: 10px 18px; font-weight: 700; cursor: pointer; }
`,
    );
    writeFile(
      'src/main.tsx',
      `import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
`,
    );
    writeFile(
      'src/App.tsx',
      `import { useState } from 'react';

export default function App() {
  const [count, setCount] = useState(0);
  return (
    <main className="card">
      <span className="badge">NOVAIR Live Workspace</span>
      <h1>${pageTitle}</h1>
      <p>مشروع React + Vite جاهز للتطوير والمعاينة المباشرة.</p>
      <button onClick={() => setCount((c) => c + 1)}>تم النقر: {count}</button>
    </main>
  );
}
`,
    );
  } else {
    writeFile(
      'index.html',
      `<!doctype html>
<html lang="ar" dir="rtl">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${pageTitle}</title>
    <link rel="stylesheet" href="./styles.css" />
  </head>
  <body>
    <main class="hero">
      <div class="pill">مشروع معاينة حي — NOVAIR AI</div>
      <h1>${pageTitle}</h1>
      <p>يمكنك تعديل ملفات <code>index.html</code> و <code>styles.css</code> و <code>app.js</code> من المحرر وستظهر التغييرات فوراً.</p>
      <div class="actions">
        <button id="demoBtn" type="button">تجربة التفاعل</button>
        <span id="counterLabel">0 نقرة</span>
      </div>
    </main>
    <script src="./app.js"></script>
    ${RUNTIME_ERROR_BRIDGE_SCRIPT}
  </body>
</html>
`,
    );
    writeFile(
      'styles.css',
      `* { box-sizing: border-box; }
body {
  margin: 0;
  min-height: 100vh;
  display: grid;
  place-items: center;
  padding: 24px;
  font-family: system-ui, -apple-system, 'Segoe UI', sans-serif;
  background: radial-gradient(circle at top right, rgba(200,255,46,0.12), transparent 45%), #070709;
  color: #f4f4f6;
}
.hero {
  max-width: 560px;
  width: 100%;
  background: #101116;
  border: 1px solid #262934;
  border-radius: 24px;
  padding: 36px;
  box-shadow: 0 25px 60px rgba(0, 0, 0, 0.55);
}
.pill {
  display: inline-block;
  padding: 5px 12px;
  border-radius: 999px;
  background: rgba(200,255,46,0.14);
  color: #C8FF2E;
  font-size: 12px;
  font-weight: 700;
  margin-bottom: 14px;
}
h1 { margin: 0 0 12px; font-size: 28px; }
p { margin: 0 0 24px; line-height: 1.7; color: #b5b7c2; }
.actions { display: flex; align-items: center; gap: 14px; }
button {
  background: #C8FF2E;
  color: #070709;
  border: 0;
  border-radius: 12px;
  padding: 10px 18px;
  font-weight: 700;
  cursor: pointer;
}
button:hover { filter: brightness(1.06); }
#counterLabel { color: #FF4D9D; font-weight: 700; }
`,
    );
    writeFile(
      'app.js',
      `let clicks = 0;
const btn = document.getElementById('demoBtn');
const label = document.getElementById('counterLabel');
if (btn && label) {
  btn.addEventListener('click', () => {
    clicks += 1;
    label.textContent = clicks + ' نقرة';
  });
}
`,
    );
  }

  return {
    projectName,
    template: opts.template,
    relativePath: relDir.replace(/\\/g, '/'),
    fullPath: resolved,
    filesCreated,
  };
}

async function isPortFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const tester = net.createServer();
    tester.once('error', () => resolve(false));
    tester.once('listening', () => {
      tester.close(() => resolve(true));
    });
    tester.listen(port, '127.0.0.1');
  });
}

async function findFreePreviewPort(start = 4173, end = 4299): Promise<number> {
  for (let p = start; p <= end; p++) {
    if (await isPortFree(p)) return p;
  }
  throw new Error('No free preview port available in range 4173-4299.');
}

interface ManagedPreview {
  info: PreviewProjectInfo;
  httpServer?: http.Server;
  childProcess?: ChildProcess;
  watcher?: fs.FSWatcher;
}

export class PreviewEngineManager {
  private readonly previews = new Map<string, ManagedPreview>();
  private readonly source: 'server_sandbox' | 'local_agent';
  private readonly onReload?: (event: { id: string; changedFile: string; timestamp: string }) => void;

  constructor(
    source: 'server_sandbox' | 'local_agent',
    onReload?: (event: { id: string; changedFile: string; timestamp: string }) => void,
  ) {
    this.source = source;
    this.onReload = onReload;
  }

  listPreviews(): PreviewProjectInfo[] {
    return Array.from(this.previews.values()).map((p) => ({ ...p.info }));
  }

  listAvailableProjectFolders(allowedDirs: string[], baseDir?: string): Array<{ name: string; relativePath: string; template: 'html' | 'react-vite' }> {
    try {
      const { resolved } = resolvePathInsideAllowed('previews', allowedDirs, baseDir);
      if (!fs.existsSync(resolved)) return [];
      return fs
        .readdirSync(resolved, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => {
          const full = path.join(resolved, d.name);
          const hasPkg = fs.existsSync(path.join(full, 'package.json'));
          return {
            name: d.name,
            relativePath: `previews/${d.name}`,
            template: hasPkg ? ('react-vite' as const) : ('html' as const),
          };
        });
    } catch {
      return [];
    }
  }

  async startPreview(opts: {
    projectPath: string;
    name?: string;
    allowedDirs: string[];
    baseDir?: string;
    preferredPort?: number;
  }): Promise<PreviewProjectInfo> {
    const { resolved } = resolvePathInsideAllowed(opts.projectPath || 'previews/demo', opts.allowedDirs, opts.baseDir);
    if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
      throw new Error(`Preview project folder not found: ${opts.projectPath}`);
    }

    // Reuse or replace existing preview for the same folder
    for (const existing of this.previews.values()) {
      if (existing.info.projectPath === resolved && existing.info.status === 'running') {
        return { ...existing.info };
      }
      if (existing.info.projectPath === resolved) {
        await this.stopPreview(existing.info.id);
      }
    }

    const id = crypto.randomUUID();
    const projectName = opts.name || path.basename(resolved);
    const hasPackageJson = fs.existsSync(path.join(resolved, 'package.json'));
    const hasNodeModules = fs.existsSync(path.join(resolved, 'node_modules'));
    const template: 'html' | 'react-vite' = hasPackageJson ? 'react-vite' : 'html';
    const port = opts.preferredPort && (await isPortFree(opts.preferredPort))
      ? opts.preferredPort
      : await findFreePreviewPort();

    const managed: ManagedPreview = {
      info: {
        id,
        name: projectName,
        template,
        projectPath: resolved,
        port,
        url: `http://127.0.0.1:${port}`,
        status: 'starting',
        lastReloadAt: null,
        error: null,
        source: this.source,
      },
    };
    this.previews.set(id, managed);

    // Watch project files for live reload notifications
    try {
      managed.watcher = fs.watch(resolved, { recursive: true }, (_evt, filename) => {
        if (!filename || filename.includes('node_modules') || filename.includes('.novair-backups')) return;
        const ts = new Date().toISOString();
        managed.info.lastReloadAt = ts;
        this.onReload?.({ id, changedFile: String(filename), timestamp: ts });
      });
    } catch {
      // Recursive fs.watch may not be available on all Linux filesystems; non-fatal
    }

    // If react-vite has installed dependencies, launch Vite isolated server
    if (template === 'react-vite' && hasNodeModules) {
      const npxBin = process.platform === 'win32' ? 'npx.cmd' : 'npx';
      const child = spawn(npxBin, ['vite', '--port', String(port), '--host', '127.0.0.1', '--strictPort'], {
        cwd: resolved,
        shell: false,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      managed.childProcess = child;
      child.on('error', (err) => {
        managed.info.status = 'error';
        managed.info.error = err.message;
      });
      child.on('exit', (code) => {
        if (managed.info.status === 'running' || managed.info.status === 'starting') {
          managed.info.status = code === 0 ? 'stopped' : 'error';
        }
      });

      await new Promise((r) => setTimeout(r, 1100));
      if (managed.info.status === 'starting') {
        managed.info.status = 'running';
      }
      return { ...managed.info };
    }

    // Otherwise run clean isolated static HTTP server locked to project folder & 127.0.0.1
    const server = http.createServer((req, res) => {
      const reqUrl = new URL(req.url || '/', `http://127.0.0.1:${port}`);
      let rel = decodeURIComponent(reqUrl.pathname).replace(/^\/+/, '');
      if (!rel || rel.endsWith('/')) rel = path.join(rel, 'index.html');
      const target = path.resolve(resolved, rel);

      if (target !== resolved && !target.startsWith(resolved + path.sep)) {
        res.statusCode = 403;
        res.end('Forbidden');
        return;
      }

      let fileToServe = target;
      if (!fs.existsSync(fileToServe) || fs.statSync(fileToServe).isDirectory()) {
        const indexFallback = path.join(resolved, 'index.html');
        if (fs.existsSync(indexFallback)) {
          fileToServe = indexFallback;
        } else {
          res.statusCode = 404;
          res.end('Not found');
          return;
        }
      }

      const ext = path.extname(fileToServe).toLowerCase();
      res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
      res.setHeader('Cache-Control', 'no-store');
      if (ext === '.html') {
        const html = injectPreviewErrorBridge(fs.readFileSync(fileToServe, 'utf8'));
        res.end(html);
      } else {
        fs.createReadStream(fileToServe).pipe(res);
      }
    });

    managed.httpServer = server;
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, '127.0.0.1', () => {
        server.off('error', reject);
        resolve();
      });
    });

    managed.info.status = 'running';
    if (template === 'react-vite' && !hasNodeModules) {
      managed.info.error = 'Vite dependencies not installed yet; serving static index preview.';
    }
    return { ...managed.info };
  }

  async stopPreview(id: string): Promise<PreviewProjectInfo | null> {
    const managed = this.previews.get(id);
    if (!managed) return null;
    managed.watcher?.close();
    if (managed.childProcess && !managed.childProcess.killed) {
      managed.childProcess.kill('SIGTERM');
    }
    if (managed.httpServer) {
      await new Promise<void>((resolve) => {
        managed.httpServer!.close(() => resolve());
      });
    }
    managed.info.status = 'stopped';
    managed.info.port = null;
    managed.info.url = null;
    return { ...managed.info };
  }

  async restartPreview(id: string, allowedDirs: string[], baseDir?: string): Promise<PreviewProjectInfo> {
    const managed = this.previews.get(id);
    if (!managed) {
      throw new Error(`Preview session not found: ${id}`);
    }
    const projectPath = managed.info.projectPath;
    const name = managed.info.name;
    await this.stopPreview(id);
    this.previews.delete(id);
    return this.startPreview({ projectPath, name, allowedDirs, baseDir });
  }

  async stopAll(): Promise<void> {
    for (const id of Array.from(this.previews.keys())) {
      await this.stopPreview(id);
    }
  }
}
