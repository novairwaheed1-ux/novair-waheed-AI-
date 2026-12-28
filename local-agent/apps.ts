import { execFile } from 'node:child_process';
import fs from 'node:fs';
import { promisify } from 'node:util';
import { resolvePathInsideAllowed } from './security.js';

const execFileAsync = promisify(execFile);

const APP_NAME_REGEX = /^[A-Za-z0-9 ._+-]{1,64}$/;

export function listInstalledMacApps(): { platform: string; supported: boolean; apps: string[]; note?: string } {
  if (process.platform !== 'darwin') {
    return {
      platform: process.platform,
      supported: false,
      apps: [],
      note: 'macOS application control requires running NOVAIR Local Agent on macOS.',
    };
  }

  const dirs = ['/Applications', '/System/Applications'];
  const appSet = new Set<string>();
  for (const dir of dirs) {
    if (!fs.existsSync(dir)) continue;
    for (const entry of fs.readdirSync(dir)) {
      if (entry.endsWith('.app')) {
        appSet.add(entry.replace(/\.app$/, ''));
      }
    }
  }
  return {
    platform: 'darwin',
    supported: true,
    apps: Array.from(appSet).sort(),
  };
}

export async function checkMacAppRunning(appName: string): Promise<{
  appName: string;
  supported: boolean;
  running: boolean;
  note?: string;
}> {
  const cleanName = appName.trim();
  if (!APP_NAME_REGEX.test(cleanName)) {
    throw new Error('Invalid macOS application name.');
  }
  if (process.platform !== 'darwin') {
    return {
      appName: cleanName,
      supported: false,
      running: false,
      note: `Process verification is only available on macOS (current platform: ${process.platform}).`,
    };
  }

  // Use AppleScript System Events / application running check without shell interpolation
  try {
    const safeAppleScriptName = cleanName.replace(/["\\]/g, '');
    const { stdout } = await execFileAsync(
      'osascript',
      ['-e', `application "${safeAppleScriptName}" is running`],
      { timeout: 3000 },
    );
    if (stdout.trim().toLowerCase() === 'true') {
      return { appName: cleanName, supported: true, running: true };
    }
  } catch {
    // Fallback to pgrep -fi below
  }

  try {
    const { stdout } = await execFileAsync('pgrep', ['-fi', cleanName], { timeout: 2500 });
    return {
      appName: cleanName,
      supported: true,
      running: stdout.trim().length > 0,
    };
  } catch {
    return { appName: cleanName, supported: true, running: false };
  }
}

export async function openMacApplication(opts: {
  appName: string;
  targetPath?: string;
  allowedDirectories: string[];
}): Promise<{
  appName: string;
  targetPath: string | null;
  verifiedRunning: boolean;
  message: string;
}> {
  const cleanName = opts.appName.trim();
  if (!APP_NAME_REGEX.test(cleanName)) {
    throw new Error('Invalid application name format.');
  }

  if (process.platform !== 'darwin') {
    throw new Error(
      `Cannot open "${cleanName}": macOS application launching requires running NOVAIR Local Agent on macOS (detected ${process.platform}).`,
    );
  }

  let resolvedTarget: string | null = null;
  if (opts.targetPath && opts.targetPath.trim()) {
    const checked = resolvePathInsideAllowed(opts.targetPath.trim(), opts.allowedDirectories);
    if (!fs.existsSync(checked.resolved)) {
      throw new Error(`Target path does not exist: ${checked.resolved}`);
    }
    resolvedTarget = checked.resolved;
  }

  const openArgs = resolvedTarget ? ['-a', cleanName, resolvedTarget] : ['-a', cleanName];
  await execFileAsync('open', openArgs, { timeout: 5000 });

  // Verify the app actually became active instead of blindly assuming success
  let verifiedRunning = false;
  for (let attempt = 0; attempt < 5; attempt++) {
    await new Promise((r) => setTimeout(r, 450));
    const status = await checkMacAppRunning(cleanName);
    if (status.running) {
      verifiedRunning = true;
      break;
    }
  }

  return {
    appName: cleanName,
    targetPath: resolvedTarget,
    verifiedRunning,
    message: verifiedRunning
      ? `Verified "${cleanName}" is running${resolvedTarget ? ` with "${resolvedTarget}"` : ''}.`
      : `Launch command sent for "${cleanName}", but process verification timed out. Check macOS permissions or app installation.`,
  };
}
