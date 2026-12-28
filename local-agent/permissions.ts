import fs from 'node:fs';
import path from 'node:path';
import type { AgentPermissionKey, AgentPermissions } from '../src/types/novair.js';

export class AgentPermissionManager {
  private permissions: AgentPermissions = {
    readOnly: true,
    fileEditing: false,
    terminalExecution: false,
    browserControl: false,
    applicationControl: false,
  };

  private allowedDirectories: string[];

  constructor() {
    const rawDirs = (process.env.NOVAIR_ALLOWED_DIRS || '.').split(',').map((d) => d.trim()).filter(Boolean);
    const resolved = rawDirs.map((d) => path.resolve(d));
    this.allowedDirectories = Array.from(new Set(resolved));
  }

  getPermissions(): AgentPermissions {
    return { ...this.permissions };
  }

  updatePermissions(patch: Partial<AgentPermissions>): AgentPermissions {
    for (const key of Object.keys(this.permissions) as AgentPermissionKey[]) {
      if (typeof patch[key] === 'boolean') {
        this.permissions[key] = patch[key]!;
      }
    }
    return this.getPermissions();
  }

  assertAllowed(key: AgentPermissionKey, actionLabel: string): void {
    if (!this.permissions[key]) {
      throw new Error(
        `Permission "${key}" is currently disabled. Enable "${key}" in NOVAIR Agent Permissions to allow ${actionLabel}.`,
      );
    }
  }

  getAllowedDirectories(): string[] {
    return [...this.allowedDirectories];
  }

  addAllowedDirectory(dirPath: string): string[] {
    const resolved = path.resolve(dirPath.trim());
    if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
      throw new Error(`Directory does not exist: ${resolved}`);
    }
    if (!this.allowedDirectories.includes(resolved)) {
      this.allowedDirectories.push(resolved);
    }
    return this.getAllowedDirectories();
  }

  removeAllowedDirectory(dirPath: string): string[] {
    const resolved = path.resolve(dirPath.trim());
    if (this.allowedDirectories.length <= 1) {
      throw new Error('At least one permitted workspace directory must remain configured.');
    }
    this.allowedDirectories = this.allowedDirectories.filter((d) => d !== resolved);
    return this.getAllowedDirectories();
  }
}
