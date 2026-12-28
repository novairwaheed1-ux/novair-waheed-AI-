import { FileText, FolderKanban, Plus, Trash2, Upload, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useI18n } from '../../i18n/I18nContext';
import { novairApi } from '../../services/api';
import type { MemoryEntry, Project, ProjectFile } from '../../types/novair';
import { formatBytes } from '../../utils/dateGroups';

interface ProjectsModalProps {
  open: boolean;
  onClose: () => void;
  projects: Project[];
  activeProjectId: string | null;
  onSelectProject: (projectId: string | null) => void;
  onProjectsChanged: () => Promise<void>;
  onStartProjectChat: (projectId: string) => void;
}

export function ProjectsModal({
  open,
  onClose,
  projects,
  activeProjectId,
  onSelectProject,
  onProjectsChanged,
  onStartProjectChat,
}: ProjectsModalProps) {
  const { language, t } = useI18n();
  const [selectedId, setSelectedId] = useState<string | null>(activeProjectId ?? projects[0]?.id ?? null);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newInstructions, setNewInstructions] = useState('');
  const [newWorkspacePath, setNewWorkspacePath] = useState('.');

  const [detailFiles, setDetailFiles] = useState<ProjectFile[]>([]);
  const [detailMemories, setDetailMemories] = useState<MemoryEntry[]>([]);
  const [editInstructions, setEditInstructions] = useState('');
  const [editWorkspacePath, setEditWorkspacePath] = useState('.');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedProject = projects.find((p) => p.id === selectedId) ?? null;

  useEffect(() => {
    if (!open) return;
    if (!selectedId && projects.length > 0) {
      setSelectedId(projects[0].id);
    }
  }, [open, projects, selectedId]);

  useEffect(() => {
    if (!open || !selectedId) return;
    let cancelled = false;
    novairApi
      .getProjectDetail(selectedId)
      .then((res) => {
        if (cancelled) return;
        setDetailFiles(res.files);
        setDetailMemories(res.memories);
        setEditInstructions(res.project.instructions);
        setEditWorkspacePath(res.project.workspacePath);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load project');
      });
    return () => {
      cancelled = true;
    };
  }, [open, selectedId]);

  if (!open) return null;

  const handleCreate = async () => {
    if (!newName.trim()) return;
    setError(null);
    setSaving(true);
    try {
      const created = await novairApi.createProject({
        name: newName.trim(),
        description: newDescription.trim(),
        instructions: newInstructions.trim(),
        workspacePath: newWorkspacePath.trim() || '.',
      });
      await onProjectsChanged();
      setCreating(false);
      setNewName('');
      setNewDescription('');
      setNewInstructions('');
      setNewWorkspacePath('.');
      setSelectedId(created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create project');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveChanges = async () => {
    if (!selectedProject) return;
    setSaving(true);
    setError(null);
    try {
      await novairApi.updateProject(selectedProject.id, {
        instructions: editInstructions,
        workspacePath: editWorkspacePath.trim() || '.',
      });
      await onProjectsChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save project');
    } finally {
      setSaving(false);
    }
  };

  const handleUploadProjectFile = async (files: FileList | null) => {
    if (!files || !selectedProject) return;
    setError(null);
    for (const file of Array.from(files)) {
      try {
        const buffer = await file.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        let binary = '';
        for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
        const base64Content = btoa(binary);
        const parsed = await novairApi.parseAttachment({
          name: file.name,
          mimeType: file.type || 'text/plain',
          base64Content,
        });
        await novairApi.addProjectFile(selectedProject.id, {
          relativePath: parsed.name,
          fileType: parsed.extension,
          sizeBytes: parsed.sizeBytes,
          extractedSummary: parsed.extractedText.slice(0, 2000),
        });
        const refreshed = await novairApi.getProjectDetail(selectedProject.id);
        setDetailFiles(refreshed.files);
        await onProjectsChanged();
      } catch (err) {
        setError(err instanceof Error ? err.message : `Failed to add ${file.name}`);
      }
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-[2px]">
      <div className="flex h-[82vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[var(--novair-border)] bg-[var(--novair-surface)] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--novair-border-subtle)] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <FolderKanban className="h-4 w-4 text-[var(--novair-accent)]" />
            <h2 className="font-display text-sm font-semibold text-[var(--novair-text)]">{t.modals.projectsTitle}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
            className="rounded-lg p-1.5 text-[var(--novair-text-muted)] hover:bg-[var(--novair-hover)] hover:text-[var(--novair-text)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex min-h-0 flex-1">
          {/* Project List Sidebar */}
          <div className="flex w-64 shrink-0 flex-col border-e border-[var(--novair-border-subtle)] bg-[var(--novair-bg)]/40 p-3">
            <button
              type="button"
              onClick={() => setCreating(true)}
              className="mb-3 flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--novair-accent-strong)] px-3 py-2 text-xs font-semibold text-[var(--novair-accent-fg)] hover:opacity-90"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{t.modals.newProject}</span>
            </button>

            <div className="flex-1 space-y-1 overflow-y-auto">
              {projects.length === 0 ? (
                <p className="px-2 py-4 text-center text-xs text-[var(--novair-text-muted)]">
                  {t.modals.noProjects}
                </p>
              ) : (
                projects.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setCreating(false);
                      setSelectedId(p.id);
                    }}
                    className={`flex w-full flex-col items-start rounded-lg px-3 py-2 text-start transition-colors ${
                      !creating && selectedId === p.id
                        ? 'bg-[var(--novair-hover)] text-[var(--novair-text)]'
                        : 'text-[var(--novair-text-secondary)] hover:bg-[var(--novair-hover)]/50'
                    }`}
                  >
                    <span className="w-full truncate text-xs font-medium">{p.name}</span>
                    <span className="mt-0.5 text-[11px] text-[var(--novair-text-muted)] tabular-nums">
                      {language === 'ar'
                        ? `${p.fileCount ?? 0} ملف · ${p.conversationCount ?? 0} محادثة`
                        : `${p.fileCount ?? 0} files · ${p.conversationCount ?? 0} chats`}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>

          {/* Right Workspace Editor */}
          <div className="flex-1 overflow-y-auto p-5">
            {error && (
              <div className="mb-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                {error}
              </div>
            )}

            {creating ? (
              <div className="space-y-4 max-w-xl">
                <h3 className="font-display text-base font-semibold text-[var(--novair-text)]">
                  {t.modals.createProjectTitle}
                </h3>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--novair-text-secondary)]">
                    {t.modals.projectName}
                  </label>
                  <input
                    type="text"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder={language === 'ar' ? 'مثال: محرك NOVAIR الأساسي' : 'e.g. NOVAIR Core Engine'}
                    className="w-full rounded-lg border border-[var(--novair-border)] bg-[var(--novair-bg)] px-3 py-2 text-sm text-[var(--novair-text)] focus:border-[var(--novair-accent)] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--novair-text-secondary)]">
                    {t.modals.projectDesc}
                  </label>
                  <input
                    type="text"
                    value={newDescription}
                    onChange={(e) => setNewDescription(e.target.value)}
                    placeholder={language === 'ar' ? 'ملخص مختصر لنطاق المشروع' : 'Short summary of project scope'}
                    className="w-full rounded-lg border border-[var(--novair-border)] bg-[var(--novair-bg)] px-3 py-2 text-sm text-[var(--novair-text)] focus:border-[var(--novair-accent)] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--novair-text-secondary)]">
                    {t.modals.projectRoot}
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={newWorkspacePath}
                    onChange={(e) => setNewWorkspacePath(e.target.value)}
                    placeholder="."
                    className="ltr-isolate w-full rounded-lg border border-[var(--novair-border)] bg-[var(--novair-bg)] px-3 py-2 font-mono text-xs text-[var(--novair-text)] focus:border-[var(--novair-accent)] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--novair-text-secondary)]">
                    {t.modals.projectInstructions}
                  </label>
                  <textarea
                    rows={4}
                    value={newInstructions}
                    onChange={(e) => setNewInstructions(e.target.value)}
                    placeholder={
                      language === 'ar'
                        ? 'القواعد المعمارية، معايير الكود، أو القيود التي يلتزم بها NOVAIR في هذا المشروع...'
                        : 'Architecture conventions, coding standards, or constraints for NOVAIR to follow in this project...'
                    }
                    className="w-full rounded-lg border border-[var(--novair-border)] bg-[var(--novair-bg)] px-3 py-2 text-sm text-[var(--novair-text)] focus:border-[var(--novair-accent)] focus:outline-none"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={saving || !newName.trim()}
                    onClick={() => void handleCreate()}
                    className="rounded-lg bg-[var(--novair-accent-strong)] px-4 py-2 text-xs font-semibold text-[var(--novair-accent-fg)] hover:opacity-90 disabled:opacity-40"
                  >
                    {t.modals.createWorkspace}
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreating(false)}
                    className="rounded-lg px-3 py-2 text-xs text-[var(--novair-text-secondary)] hover:bg-[var(--novair-hover)]"
                  >
                    {t.common.cancel}
                  </button>
                </div>
              </div>
            ) : selectedProject ? (
              <div className="space-y-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display text-base font-semibold text-[var(--novair-text)]">
                      {selectedProject.name}
                    </h3>
                    {selectedProject.description && (
                      <p className="mt-0.5 text-xs text-[var(--novair-text-secondary)]">
                        {selectedProject.description}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectProject(selectedProject.id);
                        onStartProjectChat(selectedProject.id);
                        onClose();
                      }}
                      className="rounded-lg bg-[var(--novair-accent-strong)] px-3 py-1.5 text-xs font-semibold text-[var(--novair-accent-fg)] hover:opacity-90"
                    >
                      {t.modals.newProjectChat}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await novairApi.deleteProject(selectedProject.id);
                        if (activeProjectId === selectedProject.id) onSelectProject(null);
                        setSelectedId(null);
                        await onProjectsChanged();
                      }}
                      className="rounded-lg border border-[var(--novair-border)] p-1.5 text-[var(--novair-text-muted)] hover:border-rose-500/40 hover:text-rose-400"
                      title={t.common.delete}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[var(--novair-text-secondary)]">
                      {t.modals.projectRoot}
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={editWorkspacePath}
                      onChange={(e) => setEditWorkspacePath(e.target.value)}
                      className="ltr-isolate w-full rounded-lg border border-[var(--novair-border)] bg-[var(--novair-bg)] px-3 py-2 font-mono text-xs text-[var(--novair-text)] focus:border-[var(--novair-accent)] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[var(--novair-text-secondary)]">
                      {t.modals.projectInstructions}
                    </label>
                    <textarea
                      rows={4}
                      value={editInstructions}
                      onChange={(e) => setEditInstructions(e.target.value)}
                      className="w-full rounded-lg border border-[var(--novair-border)] bg-[var(--novair-bg)] px-3 py-2 text-sm text-[var(--novair-text)] focus:border-[var(--novair-accent)] focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSaveChanges()}
                    className="rounded-lg border border-[var(--novair-border)] bg-[var(--novair-elevated)] px-3.5 py-1.5 text-xs font-medium text-[var(--novair-text)] hover:bg-[var(--novair-hover)]"
                  >
                    {saving ? t.common.saving : t.modals.saveInstructions}
                  </button>
                </div>

                {/* Project Files */}
                <div className="space-y-2.5 border-t border-[var(--novair-border-subtle)] pt-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[var(--novair-text)]">{t.modals.approvedProjectFiles}</span>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--novair-border)] px-2.5 py-1 text-xs text-[var(--novair-text-secondary)] hover:bg-[var(--novair-hover)] hover:text-[var(--novair-text)]">
                      <Upload className="h-3.5 w-3.5" />
                      <span>{t.modals.addFile}</span>
                      <input
                        type="file"
                        multiple
                        className="hidden"
                        onChange={(e) => void handleUploadProjectFile(e.target.files)}
                      />
                    </label>
                  </div>

                  {detailFiles.length === 0 ? (
                    <p className="text-xs text-[var(--novair-text-muted)]">
                      {t.modals.noProjectFiles}
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {detailFiles.map((f) => (
                        <div
                          key={f.id}
                          className="flex items-center justify-between rounded-lg border border-[var(--novair-border-subtle)] bg-[var(--novair-elevated)] px-3 py-2 text-xs"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--novair-accent)]" />
                            <span dir="ltr" className="ltr-isolate truncate font-medium text-[var(--novair-text)]">
                              {f.relativePath}
                            </span>
                            <span className="tabular-nums text-[var(--novair-text-muted)]">
                              {formatBytes(f.sizeBytes)}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              await novairApi.removeProjectFile(selectedProject.id, f.id);
                              setDetailFiles((prev) => prev.filter((item) => item.id !== f.id));
                              await onProjectsChanged();
                            }}
                            className="rounded p-1 text-[var(--novair-text-muted)] hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Project Memories */}
                <div className="space-y-2 border-t border-[var(--novair-border-subtle)] pt-4">
                  <span className="text-xs font-semibold text-[var(--novair-text)]">{t.modals.projectMemory}</span>
                  {detailMemories.length === 0 ? (
                    <p className="text-xs text-[var(--novair-text-muted)]">
                      {t.modals.noProjectMemory}
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {detailMemories.map((m) => (
                        <div
                          key={m.id}
                          className="rounded-lg border border-[var(--novair-border-subtle)] bg-[var(--novair-bg)] px-3 py-2 text-xs text-[var(--novair-text-secondary)]"
                        >
                          {m.content}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex h-full flex-col items-center justify-center text-center text-xs text-[var(--novair-text-muted)]">
                <FolderKanban className="mb-2 h-8 w-8 opacity-40" />
                <p>{t.modals.selectProjectEmpty}</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
