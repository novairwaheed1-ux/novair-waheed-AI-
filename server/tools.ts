import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type {
  AgentPermissionKey,
  BatchEditOperation,
  NovairSettings,
  PermissionLevel,
  ToolDefinition,
} from '../src/types/novair.js';
import {
  applyMultiFileTransaction,
  copyProjectFile,
  deleteProjectFile,
  listFileBackups,
  readMultipleProjectFiles,
  renameOrMovePath,
  rollbackTransaction,
  searchFilesByName,
} from '../local-agent/files.js';
import { scaffoldProjectTemplate } from '../local-agent/preview.js';
import { getSettings, logToolExecution } from './db.js';
import type { OllamaToolSchema } from './ollama.js';

const execFileAsync = promisify(execFile);

const BLOCKED_SEGMENTS = new Set(['node_modules', '.git', '.ssh', '.aws', 'dist', 'target']);
const BLOCKED_FILES = [/^\.env(\..+)?$/i, /\.pem$/i, /\.key$/i, /^id_rsa/i, /^id_ed25519/i, /^novair\.db(-wal|-shm)?$/i];

export const TOOL_DEFINITIONS: ToolDefinition[] = [
  // FILE TOOLS
  {
    id: 'file_list_dir',
    name: 'List Directory',
    category: 'file',
    description: 'List files and subdirectories inside an approved workspace directory.',
    permissionLevel: 'read',
    requiresApprovalByDefault: false,
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Relative path inside workspace (default ".")' },
      },
    },
  },
  {
    id: 'file_read',
    name: 'Read File',
    category: 'file',
    description: 'Read text contents of a workspace file (up to 64 KB).',
    permissionLevel: 'read',
    requiresApprovalByDefault: false,
    inputSchema: {
      type: 'object',
      required: ['path'],
      properties: {
        path: { type: 'string', description: 'Relative path to the file' },
      },
    },
  },
  {
    id: 'file_search',
    name: 'Search Project Files',
    category: 'file',
    description: 'Search text or symbol occurrences across workspace files.',
    permissionLevel: 'read',
    requiresApprovalByDefault: false,
    inputSchema: {
      type: 'object',
      required: ['query'],
      properties: {
        query: { type: 'string', description: 'Case-insensitive substring to search' },
        path: { type: 'string', description: 'Optional relative subdirectory' },
      },
    },
  },
  {
    id: 'file_inspect_structure',
    name: 'Inspect Project Structure',
    category: 'file',
    description: 'Generate a bounded directory tree of the active workspace.',
    permissionLevel: 'read',
    requiresApprovalByDefault: false,
    inputSchema: {
      type: 'object',
      properties: {
        maxDepth: { type: 'number', description: 'Max tree depth (1-4, default 3)' },
      },
    },
  },
  {
    id: 'file_create',
    name: 'Create File',
    category: 'file',
    description: 'Create a new file inside the workspace with specified contents.',
    permissionLevel: 'write',
    requiresApprovalByDefault: true,
    inputSchema: {
      type: 'object',
      required: ['path', 'content'],
      properties: {
        path: { type: 'string', description: 'Relative file path to create' },
        content: { type: 'string', description: 'File contents' },
      },
    },
  },
  {
    id: 'file_edit',
    name: 'Edit File',
    category: 'file',
    description: 'Replace exact target text or update contents of an existing workspace file.',
    permissionLevel: 'write',
    requiresApprovalByDefault: true,
    inputSchema: {
      type: 'object',
      required: ['path', 'content'],
      properties: {
        path: { type: 'string', description: 'Relative file path' },
        search: { type: 'string', description: 'Optional exact string to replace' },
        content: { type: 'string', description: 'Replacement text or full updated content' },
      },
    },
  },
  {
    id: 'file_rename',
    name: 'Rename / Move File',
    category: 'file',
    description: 'Rename or move a file within the workspace.',
    permissionLevel: 'write',
    requiresApprovalByDefault: true,
    inputSchema: {
      type: 'object',
      required: ['from', 'to'],
      properties: {
        from: { type: 'string', description: 'Current relative path' },
        to: { type: 'string', description: 'Destination relative path' },
      },
    },
  },
  {
    id: 'file_delete',
    name: 'Delete File',
    category: 'file',
    description: 'Permanently delete a workspace file (always requires explicit approval).',
    permissionLevel: 'delete',
    requiresApprovalByDefault: true,
    inputSchema: {
      type: 'object',
      required: ['path'],
      properties: {
        path: { type: 'string', description: 'Relative path of file to delete' },
      },
    },
  },

  // DEVELOPMENT TOOLS
  {
    id: 'dev_review_dependencies',
    name: 'Review Dependencies',
    category: 'development',
    description: 'Inspect package.json or Cargo.toml dependencies in the workspace.',
    permissionLevel: 'read',
    requiresApprovalByDefault: false,
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    id: 'dev_git_status',
    name: 'Inspect Git Status',
    category: 'development',
    description: 'Read current Git branch, working tree status, and recent commits.',
    permissionLevel: 'read',
    requiresApprovalByDefault: false,
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    id: 'dev_analyze_errors',
    name: 'Run TypeScript Diagnostics',
    category: 'development',
    description: 'Run read-only TypeScript check (tsc --noEmit) to inspect compile errors.',
    permissionLevel: 'execute',
    requiresApprovalByDefault: true,
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    id: 'dev_run_tests',
    name: 'Run Project Tests',
    category: 'development',
    description: 'Execute the project test runner (npm test or cargo test).',
    permissionLevel: 'execute',
    requiresApprovalByDefault: true,
    inputSchema: {
      type: 'object',
      properties: {
        runner: { type: 'string', enum: ['npm', 'cargo'], description: 'Test runner to invoke' },
      },
    },
  },

  // SYSTEM TOOLS
  {
    id: 'sys_detect_info',
    name: 'Detect System Info',
    category: 'system',
    description: 'Read non-sensitive OS, CPU architecture, memory, and runtime versions.',
    permissionLevel: 'read',
    requiresApprovalByDefault: false,
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    id: 'sys_list_apps',
    name: 'List Installed Applications',
    category: 'system',
    description: 'List installed desktop applications in /Applications (macOS) or local environment.',
    permissionLevel: 'read',
    requiresApprovalByDefault: false,
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    id: 'sys_open_app',
    name: 'Open Application',
    category: 'system',
    description: 'Launch an approved macOS application by exact app name.',
    permissionLevel: 'system',
    requiresApprovalByDefault: true,
    inputSchema: {
      type: 'object',
      required: ['appName'],
      properties: {
        appName: { type: 'string', description: 'Exact macOS application name (e.g. Visual Studio Code)' },
      },
    },
  },

  // BROWSER TOOLS
  {
    id: 'browser_web_search',
    name: 'Web Search',
    category: 'browser',
    description: 'Search public web sources for documentation or technical answers (disabled in Local-Only mode).',
    permissionLevel: 'network',
    requiresApprovalByDefault: true,
    inputSchema: {
      type: 'object',
      required: ['query'],
      properties: {
        query: { type: 'string', description: 'Search query' },
      },
    },
  },
  {
    id: 'browser_fetch_page',
    name: 'Read Webpage',
    category: 'browser',
    description: 'Fetch and extract readable text from an approved public HTTPS/HTTP webpage.',
    permissionLevel: 'network',
    requiresApprovalByDefault: true,
    inputSchema: {
      type: 'object',
      required: ['url'],
      properties: {
        url: { type: 'string', description: 'Public https:// or http:// URL' },
      },
    },
  },

  // NOVAIR LOCAL AGENT (macOS DEVICE & DEVELOPMENT CONTROL)
  {
    id: 'file_create_dir',
    name: 'Create Project Directory',
    category: 'file',
    description: 'Create a directory inside a permitted local project folder via NOVAIR Local Agent.',
    permissionLevel: 'write',
    requiresApprovalByDefault: true,
    inputSchema: {
      type: 'object',
      required: ['path'],
      properties: {
        path: { type: 'string', description: 'Relative directory path to create' },
      },
    },
  },
  {
    id: 'file_find_error_files',
    name: 'Detect Error-Related Files',
    category: 'file',
    description: 'Extract and verify project file paths referenced inside compiler, runtime, or server error logs.',
    permissionLevel: 'read',
    requiresApprovalByDefault: false,
    inputSchema: {
      type: 'object',
      required: ['errorText'],
      properties: {
        errorText: { type: 'string', description: 'Terminal/build error log snippet' },
      },
    },
  },
  {
    id: 'terminal_exec',
    name: 'Run Terminal Command',
    category: 'development',
    description:
      'Execute an allowlisted local CLI command (npm, npx, node, git, tsc, vite, cargo, rustc, python3, pytest) safely via NOVAIR Local Agent without shell interpolation.',
    permissionLevel: 'execute',
    requiresApprovalByDefault: true,
    inputSchema: {
      type: 'object',
      required: ['command', 'reason'],
      properties: {
        command: { type: 'string', description: 'Executable name (e.g. npm, git, npx, node, cargo, tsc)' },
        args: { type: 'array', items: { type: 'string' }, description: 'Explicit argument array' },
        cwd: { type: 'string', description: 'Working directory inside permitted workspace (default ".")' },
        reason: { type: 'string', description: 'Clear human explanation of why this command is needed' },
        timeoutMs: { type: 'number', description: 'Timeout in ms (default 30000)' },
      },
    },
  },
  {
    id: 'terminal_start_server',
    name: 'Start Local Dev Server',
    category: 'development',
    description: 'Start a tracked background dev server process (e.g. npm run dev) via NOVAIR Local Agent.',
    permissionLevel: 'execute',
    requiresApprovalByDefault: true,
    inputSchema: {
      type: 'object',
      required: ['command', 'reason'],
      properties: {
        command: { type: 'string', description: 'Executable name (e.g. npm, vite, node)' },
        args: { type: 'array', items: { type: 'string' }, description: 'Explicit arguments (e.g. ["run", "dev"])' },
        cwd: { type: 'string', description: 'Working directory inside permitted workspace' },
        reason: { type: 'string', description: 'Reason for launching this background process' },
      },
    },
  },
  {
    id: 'terminal_read_logs',
    name: 'Read Process Logs',
    category: 'development',
    description: 'Read buffered stdout/stderr logs and exit status of a running or completed Local Agent process.',
    permissionLevel: 'read',
    requiresApprovalByDefault: false,
    inputSchema: {
      type: 'object',
      required: ['processId'],
      properties: {
        processId: { type: 'string', description: 'Process ID returned by terminal_start_server or terminal_exec' },
      },
    },
  },
  {
    id: 'terminal_stop_process',
    name: 'Stop Running Process',
    category: 'development',
    description: 'Terminate a tracked background process cleanly (SIGTERM then SIGKILL fallback).',
    permissionLevel: 'execute',
    requiresApprovalByDefault: true,
    inputSchema: {
      type: 'object',
      required: ['processId'],
      properties: {
        processId: { type: 'string', description: 'Process ID to stop' },
      },
    },
  },
  {
    id: 'app_list',
    name: 'List Installed Mac Apps',
    category: 'system',
    description: 'List installed .app bundles in /Applications via NOVAIR Local Agent.',
    permissionLevel: 'read',
    requiresApprovalByDefault: false,
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    id: 'app_status',
    name: 'Check App Running Status',
    category: 'system',
    description: 'Verify whether a specific macOS application is currently running.',
    permissionLevel: 'read',
    requiresApprovalByDefault: false,
    inputSchema: {
      type: 'object',
      required: ['appName'],
      properties: {
        appName: { type: 'string', description: 'Application name (e.g. Visual Studio Code, Terminal, Safari)' },
      },
    },
  },
  {
    id: 'app_open',
    name: 'Open macOS Application',
    category: 'system',
    description: 'Open a macOS application (e.g. Visual Studio Code, Terminal, Safari, Google Chrome, Finder) and optionally open a permitted project path inside it.',
    permissionLevel: 'system',
    requiresApprovalByDefault: true,
    inputSchema: {
      type: 'object',
      required: ['appName'],
      properties: {
        appName: { type: 'string', description: 'Exact macOS application name' },
        targetPath: { type: 'string', description: 'Optional permitted project folder or file path to open in the app' },
      },
    },
  },
  {
    id: 'browser_auto_open',
    name: 'Open URL in Automated Browser',
    category: 'browser',
    description: 'Open an http/https URL in a controlled local Chrome/Chromium instance via Playwright.',
    permissionLevel: 'execute',
    requiresApprovalByDefault: true,
    inputSchema: {
      type: 'object',
      required: ['url'],
      properties: {
        url: { type: 'string', description: 'Target http:// or https:// URL (e.g. http://localhost:3000)' },
      },
    },
  },
  {
    id: 'browser_auto_content',
    name: 'Inspect Automated Browser Page',
    category: 'browser',
    description: 'Read current page URL, title, visible text, links, and form inputs from the active Playwright tab.',
    permissionLevel: 'read',
    requiresApprovalByDefault: false,
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    id: 'browser_auto_click',
    name: 'Click Element in Browser',
    category: 'browser',
    description: 'Click an element matching a CSS selector in the controlled browser tab.',
    permissionLevel: 'execute',
    requiresApprovalByDefault: true,
    inputSchema: {
      type: 'object',
      required: ['selector'],
      properties: {
        selector: { type: 'string', description: 'CSS selector of element to click' },
      },
    },
  },
  {
    id: 'browser_auto_type',
    name: 'Type Text in Browser',
    category: 'browser',
    description: 'Type text into an input element in the controlled browser tab.',
    permissionLevel: 'execute',
    requiresApprovalByDefault: true,
    inputSchema: {
      type: 'object',
      required: ['selector', 'text'],
      properties: {
        selector: { type: 'string', description: 'CSS selector of input/textarea' },
        text: { type: 'string', description: 'Text to type' },
        pressEnter: { type: 'boolean', description: 'Whether to press Enter after typing' },
      },
    },
  },
  {
    id: 'browser_auto_fill',
    name: 'Fill Form in Browser',
    category: 'browser',
    description: 'Fill form fields in the controlled browser tab. Requires explicit user approval before submission.',
    permissionLevel: 'execute',
    requiresApprovalByDefault: true,
    inputSchema: {
      type: 'object',
      required: ['fields'],
      properties: {
        fields: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              selector: { type: 'string' },
              value: { type: 'string' },
            },
          },
          description: 'List of selector/value pairs',
        },
        submitSelector: { type: 'string', description: 'Optional submit button selector' },
      },
    },
  },
  {
    id: 'browser_auto_screenshot',
    name: 'Capture Browser Screenshot',
    category: 'browser',
    description: 'Take a PNG screenshot of the currently active automated browser tab.',
    permissionLevel: 'read',
    requiresApprovalByDefault: false,
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    id: 'file_copy',
    name: 'Copy File',
    category: 'file',
    description: 'Copy an existing file inside the approved workspace.',
    permissionLevel: 'write',
    requiresApprovalByDefault: true,
    inputSchema: {
      type: 'object',
      required: ['from', 'to'],
      properties: {
        from: { type: 'string', description: 'Source relative file path' },
        to: { type: 'string', description: 'Destination relative file path' },
      },
    },
  },
  {
    id: 'file_search_names',
    name: 'Search Files by Name',
    category: 'file',
    description: 'Find workspace files matching a filename or path pattern.',
    permissionLevel: 'read',
    requiresApprovalByDefault: false,
    inputSchema: {
      type: 'object',
      required: ['pattern'],
      properties: {
        pattern: { type: 'string', description: 'Filename or path substring' },
      },
    },
  },
  {
    id: 'file_read_multiple',
    name: 'Read Multiple Files',
    category: 'file',
    description: 'Read up to 20 workspace files in one batch call.',
    permissionLevel: 'read',
    requiresApprovalByDefault: false,
    inputSchema: {
      type: 'object',
      required: ['paths'],
      properties: {
        paths: { type: 'array', items: { type: 'string' }, description: 'List of relative file paths' },
      },
    },
  },
  {
    id: 'file_batch_edit',
    name: 'Atomic Multi-File Edit',
    category: 'file',
    description: 'Apply multiple file create/edit/delete/rename/mkdir operations atomically with automatic rollback on failure.',
    permissionLevel: 'write',
    requiresApprovalByDefault: true,
    inputSchema: {
      type: 'object',
      required: ['operations'],
      properties: {
        reason: { type: 'string', description: 'Reason for batch edit' },
        operations: {
          type: 'array',
          description: 'List of file operations',
          items: {
            type: 'object',
            required: ['action', 'path'],
            properties: {
              action: { type: 'string', enum: ['create', 'edit', 'delete', 'mkdir', 'rename', 'copy'] },
              path: { type: 'string' },
              toPath: { type: 'string' },
              search: { type: 'string' },
              content: { type: 'string' },
            },
          },
        },
      },
    },
  },
  {
    id: 'file_rollback',
    name: 'Rollback Batch Transaction',
    category: 'file',
    description: 'Restore workspace files back to their pre-transaction state using a transactionId.',
    permissionLevel: 'write',
    requiresApprovalByDefault: true,
    inputSchema: {
      type: 'object',
      required: ['transactionId'],
      properties: {
        transactionId: { type: 'string', description: 'Transaction ID returned by file_batch_edit' },
      },
    },
  },
  {
    id: 'file_list_backups',
    name: 'List File Backups',
    category: 'file',
    description: 'List saved file backups and atomic transaction manifests in .novair-backups/.',
    permissionLevel: 'read',
    requiresApprovalByDefault: false,
    inputSchema: { type: 'object', properties: {} },
  },
  {
    id: 'preview_scaffold',
    name: 'Create Starter Web Project',
    category: 'development',
    description: 'Create a ready-to-preview HTML/CSS/JS or React+Vite project inside previews/<name>.',
    permissionLevel: 'write',
    requiresApprovalByDefault: true,
    inputSchema: {
      type: 'object',
      required: ['name'],
      properties: {
        name: { type: 'string', description: 'Alphanumeric project folder name' },
        template: { type: 'string', enum: ['html', 'react-vite'], description: 'Starter template' },
        title: { type: 'string', description: 'Page or app title' },
      },
    },
  },
  {
    id: 'browser_auto_scroll',
    name: 'Scroll Browser Page',
    category: 'browser',
    description: 'Scroll the automated Playwright browser page (up, down, top, bottom).',
    permissionLevel: 'execute',
    requiresApprovalByDefault: false,
    inputSchema: {
      type: 'object',
      properties: {
        direction: { type: 'string', enum: ['up', 'down', 'top', 'bottom'] },
        amount: { type: 'number' },
      },
    },
  },
  {
    id: 'browser_auto_inspect',
    name: 'Inspect Browser DOM & Errors',
    category: 'browser',
    description: 'Inspect headings, interactive buttons, form selectors, viewport, and collected console/network errors.',
    permissionLevel: 'read',
    requiresApprovalByDefault: false,
    inputSchema: { type: 'object', properties: {} },
  },
  {
    id: 'browser_auto_wait',
    name: 'Wait For Browser Element',
    category: 'browser',
    description: 'Wait for a CSS selector to become visible in the automated browser.',
    permissionLevel: 'read',
    requiresApprovalByDefault: false,
    inputSchema: {
      type: 'object',
      required: ['selector'],
      properties: {
        selector: { type: 'string' },
        timeoutMs: { type: 'number' },
      },
    },
  },
  {
    id: 'browser_auto_viewport',
    name: 'Set Browser Viewport',
    category: 'browser',
    description: 'Switch automated browser viewport preset between desktop, tablet, and mobile.',
    permissionLevel: 'execute',
    requiresApprovalByDefault: false,
    inputSchema: {
      type: 'object',
      required: ['preset'],
      properties: {
        preset: { type: 'string', enum: ['desktop', 'tablet', 'mobile'] },
      },
    },
  },
];

const LOCAL_ONLY_AGENT_TOOLS = new Set([
  'file_create_dir',
  'file_find_error_files',
  'terminal_exec',
  'terminal_start_server',
  'terminal_read_logs',
  'terminal_stop_process',
  'app_list',
  'app_status',
  'app_open',
  'browser_auto_open',
  'browser_auto_content',
  'browser_auto_click',
  'browser_auto_type',
  'browser_auto_fill',
  'browser_auto_screenshot',
  'browser_auto_scroll',
  'browser_auto_inspect',
  'browser_auto_wait',
  'browser_auto_viewport',
]);

export function isLocalOnlyAgentTool(toolId: string): boolean {
  return LOCAL_ONLY_AGENT_TOOLS.has(toolId);
}

export function shouldBridgeViaLocalAgent(opts: { toolId: string; localAgentConnected: boolean }): boolean {
  if (LOCAL_ONLY_AGENT_TOOLS.has(opts.toolId)) return true;
  if (!opts.localAgentConnected) return false;
  return (
    opts.toolId.startsWith('file_') ||
    opts.toolId.startsWith('dev_') ||
    opts.toolId === 'preview_scaffold' ||
    opts.toolId === 'sys_list_apps' ||
    opts.toolId === 'sys_open_app'
  );
}

export function getToolPermissionKey(toolId: string): AgentPermissionKey {
  if (toolId.startsWith('terminal_') || toolId === 'dev_analyze_errors' || toolId === 'dev_run_tests' || toolId === 'dev_git_status') {
    return toolId === 'terminal_read_logs' || toolId === 'dev_git_status' ? 'readOnly' : 'terminalExecution';
  }
  if (toolId.startsWith('browser_auto_')) {
    return 'browserControl';
  }
  if (toolId === 'app_open' || toolId === 'sys_open_app') {
    return 'applicationControl';
  }
  if (
    toolId === 'file_create' ||
    toolId === 'file_edit' ||
    toolId === 'file_create_dir' ||
    toolId === 'file_rename' ||
    toolId === 'file_copy' ||
    toolId === 'file_delete' ||
    toolId === 'file_batch_edit' ||
    toolId === 'file_rollback' ||
    toolId === 'preview_scaffold'
  ) {
    return 'fileEditing';
  }
  return 'readOnly';
}

export function getOllamaToolSchemas(settings: NovairSettings): OllamaToolSchema[] {
  return TOOL_DEFINITIONS.filter((tool) => {
    if (settings.localOnlyMode && (tool.id === 'browser_web_search' || tool.id === 'browser_fetch_page')) {
      return false;
    }
    if (!settings.webSearchEnabled && tool.id === 'browser_web_search') return false;
    return true;
  }).map((t) => ({
    type: 'function',
    function: {
      name: t.id,
      description: t.description,
      parameters: t.inputSchema,
    },
  }));
}

export function requiresUserApproval(tool: ToolDefinition, settings: NovairSettings): boolean {
  if (tool.permissionLevel === 'delete' || tool.permissionLevel === 'execute' || tool.permissionLevel === 'network' || tool.permissionLevel === 'system') {
    return true;
  }
  if (settings.permissionPosture === 'strict') {
    return true;
  }
  if (settings.permissionPosture === 'workspace_trusted') {
    return false;
  }
  // balanced posture: auto-run read, confirm write
  return tool.permissionLevel === 'write';
}

export function describeToolRisk(tool: ToolDefinition, args: Record<string, unknown>): string {
  switch (tool.id) {
    case 'file_create':
      return `Will create file "${String(args.path ?? '')}" inside the active workspace.`;
    case 'file_create_dir':
      return `Will create directory "${String(args.path ?? '')}" inside the active workspace.`;
    case 'file_edit':
      return `Will modify file "${String(args.path ?? '')}" (automatic backup saved to .novair-backups/).`;
    case 'file_rename':
      return `Will rename/move "${String(args.from ?? '')}" to "${String(args.to ?? '')}".`;
    case 'file_copy':
      return `Will copy "${String(args.from ?? '')}" to "${String(args.to ?? '')}".`;
    case 'file_batch_edit':
      return `Will atomically apply ${Array.isArray(args.operations) ? args.operations.length : 0} file operation(s) with automatic backup & rollback protection.`;
    case 'file_rollback':
      return `Will rollback files to snapshot transaction "${String(args.transactionId ?? '')}".`;
    case 'preview_scaffold':
      return `Will create starter ${String(args.template ?? 'html')} project in "previews/${String(args.name ?? '')}".`;
    case 'file_delete':
      return `Will delete "${String(args.path ?? '')}" (automatic backup saved to .novair-backups/).`;
    case 'terminal_exec': {
      const argStr = Array.isArray(args.args) ? args.args.map(String).join(' ') : '';
      return `Will run terminal command "${String(args.command ?? '')} ${argStr}". Reason: ${String(args.reason ?? 'Not specified')}`;
    }
    case 'terminal_start_server': {
      const argStr = Array.isArray(args.args) ? args.args.map(String).join(' ') : '';
      return `Will start background server "${String(args.command ?? '')} ${argStr}". Reason: ${String(args.reason ?? 'Start server')}`;
    }
    case 'terminal_stop_process':
      return `Will terminate running process "${String(args.processId ?? '')}".`;
    case 'dev_analyze_errors':
      return 'Will execute TypeScript compiler diagnostics (tsc --noEmit) in the workspace.';
    case 'dev_run_tests':
      return `Will run automated project tests via ${String(args.runner ?? 'npm')}.`;
    case 'app_open':
    case 'sys_open_app':
      return `Will launch macOS application "${String(args.appName ?? '')}"${args.targetPath ? ` with "${String(args.targetPath)}"` : ''}.`;
    case 'browser_auto_open':
      return `Will open "${String(args.url ?? '')}" in local Playwright browser.`;
    case 'browser_auto_click':
      return `Will click element "${String(args.selector ?? '')}" in automated browser.`;
    case 'browser_auto_type':
      return `Will type text into "${String(args.selector ?? '')}" in automated browser.`;
    case 'browser_auto_fill':
      return `Will fill form fields${args.submitSelector ? ` and submit "${String(args.submitSelector)}"` : ''} in automated browser.`;
    case 'browser_web_search':
      return `Will send an external search query "${String(args.query ?? '')}" over the network.`;
    case 'browser_fetch_page':
      return `Will fetch content from external URL "${String(args.url ?? '')}".`;
    default:
      return `Will execute ${tool.name} (${tool.permissionLevel}).`;
  }
}

export function getWorkspaceRoot(workspacePath?: string): string {
  const baseEnv = path.resolve(process.env.NOVAIR_WORKSPACE_ROOT || process.cwd());
  if (!workspacePath || workspacePath === '.') {
    return baseEnv;
  }
  const candidate = path.resolve(baseEnv, workspacePath);
  if (candidate === baseEnv || candidate.startsWith(baseEnv + path.sep)) {
    return candidate;
  }
  return baseEnv;
}

function resolveSafePath(workspaceRoot: string, relPath = '.'): string {
  const cleaned = relPath.trim() || '.';
  const resolved = path.resolve(workspaceRoot, cleaned);
  if (resolved !== workspaceRoot && !resolved.startsWith(workspaceRoot + path.sep)) {
    throw new Error(`Access denied: "${relPath}" resolves outside the approved workspace.`);
  }

  const relative = path.relative(workspaceRoot, resolved);
  const parts = relative.split(path.sep).filter(Boolean);
  for (const part of parts) {
    if (BLOCKED_SEGMENTS.has(part) && parts[0] === part) {
      throw new Error(`Access denied: protected directory "${part}" is excluded.`);
    }
    if (BLOCKED_FILES.some((re) => re.test(part))) {
      throw new Error(`Access denied: sensitive file "${part}" cannot be accessed by tools.`);
    }
  }
  return resolved;
}

function validatePublicUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only http:// and https:// URLs are allowed.');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.startsWith('127.') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    host.startsWith('169.254.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  ) {
    throw new Error('Access denied: local, loopback, and private network addresses are blocked.');
  }
  return parsed;
}

function stripHtmlTags(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function validateToolArguments(tool: ToolDefinition, args: Record<string, unknown>): string | null {
  if (!args || typeof args !== 'object' || Array.isArray(args)) {
    return `Arguments for tool "${tool.id}" must be a JSON object.`;
  }
  const schema = tool.inputSchema as {
    required?: string[];
    properties?: Record<string, { type?: string; enum?: string[] }>;
  };
  if (Array.isArray(schema.required)) {
    for (const key of schema.required) {
      const val = args[key];
      if (val === undefined || val === null || (typeof val === 'string' && !val.trim())) {
        return `Missing required argument "${key}" for tool "${tool.id}".`;
      }
    }
  }
  if (schema.properties) {
    for (const [key, propSchema] of Object.entries(schema.properties)) {
      const val = args[key];
      if (val === undefined || val === null) continue;
      if (propSchema.type === 'array' && !Array.isArray(val)) {
        return `Argument "${key}" for tool "${tool.id}" must be an array.`;
      }
      if (propSchema.type === 'number' && typeof val !== 'number') {
        return `Argument "${key}" for tool "${tool.id}" must be a number.`;
      }
      if (Array.isArray(propSchema.enum) && typeof val === 'string' && !propSchema.enum.includes(val)) {
        return `Argument "${key}" for tool "${tool.id}" must be one of: ${propSchema.enum.join(', ')}.`;
      }
    }
  }
  return null;
}

async function withToolTimeout<T>(promise: Promise<T>, timeoutMs: number, toolId: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_resolve, reject) => {
      setTimeout(() => reject(new Error(`Tool "${toolId}" timed out after ${timeoutMs}ms.`)), timeoutMs);
    }),
  ]);
}

export async function executeTool(opts: {
  toolId: string;
  args: Record<string, unknown>;
  workspacePath?: string;
  taskId?: string | null;
  approvalStatus: 'auto_approved' | 'approved' | 'denied';
  timeoutMs?: number;
}): Promise<{ ok: boolean; output?: unknown; error?: string; durationMs: number; permissionLevel: PermissionLevel }> {
  const tool = TOOL_DEFINITIONS.find((t) => t.id === opts.toolId);
  if (!tool) {
    return {
      ok: false,
      error: `Unknown tool "${opts.toolId}"`,
      durationMs: 0,
      permissionLevel: 'read',
    };
  }

  const validationError = validateToolArguments(tool, opts.args);
  if (validationError) {
    return {
      ok: false,
      error: validationError,
      durationMs: 0,
      permissionLevel: tool.permissionLevel,
    };
  }

  if (opts.approvalStatus === 'denied') {
    logToolExecution({
      taskId: opts.taskId,
      toolId: tool.id,
      inputJson: JSON.stringify(opts.args),
      outputJson: null,
      permissionLevel: tool.permissionLevel,
      approvalStatus: 'denied',
      durationMs: 0,
      errorMessage: 'User denied tool execution.',
    });
    return {
      ok: false,
      error: 'Execution denied by user.',
      durationMs: 0,
      permissionLevel: tool.permissionLevel,
    };
  }

  const startedAt = Date.now();
  const root = getWorkspaceRoot(opts.workspacePath);
  const settings = getSettings();
  const effectiveTimeout = Math.min(Math.max(opts.timeoutMs ?? 25_000, 100), 90_000);

  const runInternal = async (): Promise<unknown> => {
    let output: unknown;

    switch (tool.id) {
      case 'file_list_dir': {
        const target = resolveSafePath(root, typeof opts.args.path === 'string' ? opts.args.path : '.');
        const entries = fs.readdirSync(target, { withFileTypes: true });
        output = entries
          .filter((e) => !BLOCKED_SEGMENTS.has(e.name) && !BLOCKED_FILES.some((re) => re.test(e.name)))
          .slice(0, 150)
          .map((e) => ({
            name: e.name,
            type: e.isDirectory() ? 'directory' : 'file',
          }));
        break;
      }

      case 'file_read': {
        const rel = String(opts.args.path ?? '');
        const target = resolveSafePath(root, rel);
        const stat = fs.statSync(target);
        if (!stat.isFile()) throw new Error('Target is not a file.');
        const raw = fs.readFileSync(target, 'utf8');
        const truncated = raw.length > 32000;
        output = {
          path: rel,
          sizeBytes: stat.size,
          truncated,
          content: truncated ? `${raw.slice(0, 32000)}\n...[truncated]` : raw,
        };
        break;
      }

      case 'file_search': {
        const query = String(opts.args.query ?? '').trim().toLowerCase();
        if (!query) throw new Error('Search query cannot be empty.');
        const base = resolveSafePath(root, typeof opts.args.path === 'string' ? opts.args.path : '.');
        const matches: Array<{ file: string; line: number; preview: string }> = [];

        const walk = (dir: string, depth: number) => {
          if (depth > 4 || matches.length >= 40) return;
          for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            if (BLOCKED_SEGMENTS.has(entry.name) || BLOCKED_FILES.some((re) => re.test(entry.name))) continue;
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) {
              walk(full, depth + 1);
            } else if (entry.isFile()) {
              const stat = fs.statSync(full);
              if (stat.size > 250_000) continue;
              const text = fs.readFileSync(full, 'utf8');
              const lines = text.split('\n');
              for (let i = 0; i < lines.length; i++) {
                if (lines[i].toLowerCase().includes(query)) {
                  matches.push({
                    file: path.relative(root, full),
                    line: i + 1,
                    preview: lines[i].trim().slice(0, 140),
                  });
                  if (matches.length >= 40) break;
                }
              }
            }
          }
        };
        walk(base, 0);
        output = { query, matchCount: matches.length, matches };
        break;
      }

      case 'file_inspect_structure': {
        const maxDepth = Math.min(Math.max(Number(opts.args.maxDepth ?? 3), 1), 4);
        const tree: string[] = [];
        const walk = (dir: string, depth: number, prefix: string) => {
          if (depth > maxDepth || tree.length >= 160) return;
          const entries = fs
            .readdirSync(dir, { withFileTypes: true })
            .filter((e) => !BLOCKED_SEGMENTS.has(e.name) && !BLOCKED_FILES.some((re) => re.test(e.name)))
            .sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name));
          for (const entry of entries) {
            if (tree.length >= 160) break;
            tree.push(`${prefix}${entry.isDirectory() ? '📁 ' : '📄 '}${entry.name}`);
            if (entry.isDirectory()) {
              walk(path.join(dir, entry.name), depth + 1, `${prefix}  `);
            }
          }
        };
        walk(root, 1, '');
        output = { root: path.basename(root), entries: tree };
        break;
      }

      case 'file_create': {
        const rel = String(opts.args.path ?? '');
        const content = String(opts.args.content ?? '');
        const target = resolveSafePath(root, rel);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, content, 'utf8');
        output = { created: rel, bytes: Buffer.byteLength(content, 'utf8') };
        break;
      }

      case 'file_edit': {
        const rel = String(opts.args.path ?? '');
        const content = String(opts.args.content ?? '');
        const search = typeof opts.args.search === 'string' ? opts.args.search : null;
        const target = resolveSafePath(root, rel);
        if (!fs.existsSync(target)) throw new Error(`File "${rel}" does not exist.`);
        const existing = fs.readFileSync(target, 'utf8');
        if (search) {
          if (!existing.includes(search)) {
            throw new Error(`Target snippet not found in "${rel}".`);
          }
          const updated = existing.replace(search, content);
          fs.writeFileSync(target, updated, 'utf8');
        } else {
          fs.writeFileSync(target, content, 'utf8');
        }
        output = { updated: rel };
        break;
      }

      case 'file_rename': {
        const from = String(opts.args.from ?? '');
        const to = String(opts.args.to ?? '');
        output = renameOrMovePath(from, to, [root]);
        break;
      }

      case 'file_copy': {
        const from = String(opts.args.from ?? '');
        const to = String(opts.args.to ?? '');
        output = copyProjectFile(from, to, [root]);
        break;
      }

      case 'file_delete': {
        const rel = String(opts.args.path ?? '');
        output = deleteProjectFile(rel, [root]);
        break;
      }

      case 'file_search_names': {
        const pattern = String(opts.args.pattern ?? '');
        output = searchFilesByName(pattern, [root]);
        break;
      }

      case 'file_read_multiple': {
        const paths = Array.isArray(opts.args.paths) ? opts.args.paths.map(String) : [];
        output = readMultipleProjectFiles(paths, [root]);
        break;
      }

      case 'file_batch_edit': {
        const operations = (Array.isArray(opts.args.operations) ? opts.args.operations : []) as BatchEditOperation[];
        const reason = typeof opts.args.reason === 'string' ? opts.args.reason : 'Agent atomic edit';
        output = {
          ...applyMultiFileTransaction({ operations, allowedDirs: [root], reason }),
          source: 'server_sandbox',
        };
        if (!(output as { ok: boolean }).ok) {
          throw new Error((output as { error?: string }).error || 'Atomic batch edit failed and rolled back.');
        }
        break;
      }

      case 'file_rollback': {
        const txId = String(opts.args.transactionId ?? '');
        output = rollbackTransaction(txId, [root]);
        break;
      }

      case 'file_list_backups': {
        output = listFileBackups([root]);
        break;
      }

      case 'preview_scaffold': {
        const name = String(opts.args.name ?? '');
        const template = opts.args.template === 'react-vite' ? 'react-vite' : 'html';
        const title = typeof opts.args.title === 'string' ? opts.args.title : undefined;
        output = scaffoldProjectTemplate({ name, template, title, allowedDirs: [root] });
        break;
      }

      case 'dev_review_dependencies': {
        const pkgPath = resolveSafePath(root, 'package.json');
        const cargoPath = path.join(root, 'src-tauri', 'Cargo.toml');
        const result: Record<string, unknown> = {};
        if (fs.existsSync(pkgPath)) {
          const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as Record<string, unknown>;
          result.npm = {
            name: pkg.name,
            version: pkg.version,
            dependencies: pkg.dependencies ?? {},
            devDependencies: pkg.devDependencies ?? {},
          };
        }
        if (fs.existsSync(cargoPath)) {
          result.cargoToml = fs.readFileSync(cargoPath, 'utf8').slice(0, 4000);
        }
        output = result;
        break;
      }

      case 'dev_git_status': {
        const { stdout } = await execFileAsync('git', ['status', '--short', '--branch'], { cwd: root, timeout: 5000 });
        const { stdout: logOut } = await execFileAsync('git', ['log', '-n', '5', '--oneline'], { cwd: root, timeout: 5000 }).catch(
          () => ({ stdout: '' }),
        );
        output = { status: stdout.trim(), recentCommits: logOut.trim().split('\n').filter(Boolean) };
        break;
      }

      case 'dev_analyze_errors': {
        try {
          const { stdout, stderr } = await execFileAsync('npx', ['tsc', '--noEmit'], { cwd: root, timeout: 15000 });
          output = { clean: true, stdout: stdout.trim(), stderr: stderr.trim() };
        } catch (err) {
          const e = err as { stdout?: string; stderr?: string; message?: string };
          output = {
            clean: false,
            diagnostics: `${e.stdout ?? ''}\n${e.stderr ?? ''}`.trim().slice(0, 8000) || e.message,
          };
        }
        break;
      }

      case 'dev_run_tests': {
        const runner = opts.args.runner === 'cargo' ? 'cargo' : 'npm';
        const args = runner === 'cargo' ? ['test'] : ['test'];
        const cwd = runner === 'cargo' ? path.join(root, 'src-tauri') : root;
        const { stdout, stderr } = await execFileAsync(runner, args, { cwd, timeout: 30000 });
        output = { runner, stdout: stdout.slice(0, 6000), stderr: stderr.slice(0, 2000) };
        break;
      }

      case 'sys_detect_info': {
        output = {
          platform: process.platform,
          osType: os.type(),
          release: os.release(),
          arch: process.arch,
          cpus: os.cpus().length,
          totalMemoryGb: Number((os.totalmem() / 1024 ** 3).toFixed(1)),
          freeMemoryGb: Number((os.freemem() / 1024 ** 3).toFixed(1)),
          nodeVersion: process.version,
          hostname: os.hostname(),
        };
        break;
      }

      case 'sys_list_apps': {
        if (process.platform === 'darwin' && fs.existsSync('/Applications')) {
          const apps = fs
            .readdirSync('/Applications')
            .filter((n) => n.endsWith('.app'))
            .map((n) => n.replace(/\.app$/, ''))
            .sort();
          output = { platform: 'darwin', applications: apps.slice(0, 80) };
        } else {
          output = {
            platform: process.platform,
            note: 'Native /Applications listing is active on macOS; running inside Linux container preview.',
            applications: [],
          };
        }
        break;
      }

      case 'sys_open_app': {
        const appName = String(opts.args.appName ?? '').trim();
        if (!/^[A-Za-z0-9 ._-]{1,64}$/.test(appName)) {
          throw new Error('Invalid application name format.');
        }
        if (process.platform !== 'darwin') {
          throw new Error('Launching macOS applications via `open -a` is only supported on macOS.');
        }
        await execFileAsync('open', ['-a', appName], { timeout: 5000 });
        output = { opened: appName };
        break;
      }

      case 'browser_web_search': {
        if (settings.localOnlyMode || !settings.webSearchEnabled) {
          throw new Error('External web search is disabled (Local-Only mode is active).');
        }
        const query = String(opts.args.query ?? '').trim();
        if (!query) throw new Error('Search query cannot be empty.');
        const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
        const res = await fetch(url, {
          headers: { 'User-Agent': 'NOVAIR-AI/1.0 (Local Assistant)' },
        });
        if (!res.ok) throw new Error(`Web search returned HTTP ${res.status}`);
        const html = await res.text();
        const results: Array<{ title: string; url: string; snippet: string }> = [];
        const linkRegex = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
        const snippetRegex = /<a[^>]+class="result__snippet"[^>]*>([\s\S]*?)<\/a>/gi;
        const links = Array.from(html.matchAll(linkRegex));
        const snippets = Array.from(html.matchAll(snippetRegex));
        for (let i = 0; i < Math.min(links.length, 6); i++) {
          results.push({
            url: links[i][1],
            title: stripHtmlTags(links[i][2]),
            snippet: snippets[i] ? stripHtmlTags(snippets[i][1]) : '',
          });
        }
        output = { source: 'online_web_search', query, results };
        break;
      }

      case 'browser_fetch_page': {
        if (settings.localOnlyMode) {
          throw new Error('External webpage fetching is disabled in Local-Only mode.');
        }
        const parsed = validatePublicUrl(String(opts.args.url ?? ''));
        const res = await fetch(parsed.toString(), {
          headers: { 'User-Agent': 'NOVAIR-AI/1.0 (Local Assistant)' },
        });
        if (!res.ok) throw new Error(`Failed to fetch URL (HTTP ${res.status})`);
        const raw = await res.text();
        const text = stripHtmlTags(raw).slice(0, 14000);
        output = { source: 'online_webpage', url: parsed.toString(), text };
        break;
      }

      default:
        throw new Error(`Tool "${tool.id}" is not implemented.`);
    }
    return output;
  };

  try {
    const output = await withToolTimeout(runInternal(), effectiveTimeout, tool.id);
    const durationMs = Date.now() - startedAt;
    logToolExecution({
      taskId: opts.taskId,
      toolId: tool.id,
      inputJson: JSON.stringify(opts.args),
      outputJson: JSON.stringify(output).slice(0, 16000),
      permissionLevel: tool.permissionLevel,
      approvalStatus: opts.approvalStatus,
      durationMs,
      errorMessage: null,
    });

    return {
      ok: true,
      output,
      durationMs,
      permissionLevel: tool.permissionLevel,
    };
  } catch (err) {
    const durationMs = Date.now() - startedAt;
    const message = err instanceof Error ? err.message : 'Tool execution error';
    logToolExecution({
      taskId: opts.taskId,
      toolId: tool.id,
      inputJson: JSON.stringify(opts.args),
      outputJson: null,
      permissionLevel: tool.permissionLevel,
      approvalStatus: opts.approvalStatus,
      durationMs,
      errorMessage: message,
    });
    return {
      ok: false,
      error: message,
      durationMs,
      permissionLevel: tool.permissionLevel,
    };
  }
}
