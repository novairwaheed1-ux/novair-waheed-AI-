import {
  Bookmark,
  Check,
  FolderKanban,
  MessageSquare,
  PanelLeftClose,
  Pencil,
  Plus,
  Search,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Conversation, Project } from '../../types/novair';
import { groupConversationsByDate } from '../../utils/dateGroups';
import { NovairMark } from '../common/NovairMark';

interface SidebarProps {
  open: boolean;
  onClose: () => void;
  conversations: Conversation[];
  activeConversationId: string | null;
  projects: Project[];
  activeProjectId: string | null;
  savedOnly: boolean;
  onToggleSavedOnly: () => void;
  onSelectProject: (projectId: string | null) => void;
  onOpenProjectsModal: () => void;
  onNewChat: () => void;
  onSelectConversation: (id: string) => void;
  onRenameConversation: (id: string, title: string) => Promise<void>;
  onToggleSaveConversation: (id: string, saved: boolean) => Promise<void>;
  onDeleteConversation: (id: string) => Promise<void>;
  onOpenSearch: () => void;
  onOpenSettings: () => void;
}

export function Sidebar({
  open,
  onClose,
  conversations,
  activeConversationId,
  projects,
  activeProjectId,
  savedOnly,
  onToggleSavedOnly,
  onSelectProject,
  onOpenProjectsModal,
  onNewChat,
  onSelectConversation,
  onRenameConversation,
  onToggleSaveConversation,
  onDeleteConversation,
  onOpenSearch,
  onOpenSettings,
}: SidebarProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [quickFilter, setQuickFilter] = useState('');

  const filteredConversations = useMemo(() => {
    const q = quickFilter.trim().toLowerCase();
    return conversations.filter((c) => {
      if (savedOnly && !c.saved) return false;
      if (activeProjectId && c.projectId !== activeProjectId) return false;
      if (q && !c.title.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [conversations, savedOnly, activeProjectId, quickFilter]);

  const grouped = useMemo(() => groupConversationsByDate(filteredConversations), [filteredConversations]);

  const commitRename = async (id: string) => {
    const clean = editTitle.trim();
    setEditingId(null);
    if (clean) {
      await onRenameConversation(id, clean);
    }
  };

  if (!open) return null;

  const closeIfMobile = () => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      onClose();
    }
  };

  return (
    <>
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 z-30 bg-black/65 backdrop-blur-[1px] lg:hidden"
      />
      <aside className="fixed inset-y-0 left-0 z-40 flex h-full w-[276px] shrink-0 flex-col border-r border-[var(--novair-border)] bg-[var(--novair-surface)] shadow-2xl transition-transform duration-150 lg:static lg:w-[264px] lg:shadow-none">
        {/* Top Brand & Collapse */}
        <div className="flex items-center justify-between px-3.5 py-3">
          <button
            type="button"
            onClick={() => {
              onNewChat();
              closeIfMobile();
            }}
            className="flex items-center gap-2.5 text-left text-[var(--novair-text)] hover:opacity-90"
          >
            <NovairMark size={22} />
            <span className="font-display text-sm font-semibold tracking-tight whitespace-nowrap">NOVAIR AI</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            title="Collapse sidebar"
            className="rounded-lg p-1.5 text-[var(--novair-text-secondary)] transition-colors hover:bg-[var(--novair-hover)] hover:text-[var(--novair-text)]"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        </div>

        {/* Primary Sidebar Actions */}
        <div className="space-y-1.5 px-2.5 pb-2.5">
          <button
            type="button"
            onClick={() => {
              onNewChat();
              closeIfMobile();
            }}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--novair-accent-strong)] px-3 py-2 text-xs font-semibold text-[var(--novair-accent-fg)] transition-opacity hover:opacity-90"
          >
            <Plus className="h-4 w-4" />
            <span>New Chat</span>
          </button>

          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--novair-text-muted)]" />
            <input
              type="text"
              value={quickFilter}
              onChange={(e) => setQuickFilter(e.target.value)}
              placeholder="Filter chats..."
              className="w-full rounded-lg border border-[var(--novair-border-subtle)] bg-[var(--novair-bg)] py-1.5 pl-8 pr-7 text-xs text-[var(--novair-text)] placeholder:text-[var(--novair-text-muted)] focus:border-[var(--novair-accent)] focus:outline-none"
            />
            {quickFilter && (
              <button
                type="button"
                onClick={() => setQuickFilter('')}
                aria-label="Clear filter"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--novair-text-muted)] hover:text-[var(--novair-text)]"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onOpenSearch}
            className="flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-xs font-medium text-[var(--novair-text-secondary)] transition-colors hover:bg-[var(--novair-hover)] hover:text-[var(--novair-text)]"
          >
            <span className="flex items-center gap-2.5">
              <Search className="h-3.5 w-3.5" />
              <span>Deep Knowledge Search</span>
            </span>
            <span className="font-mono text-[10px] text-[var(--novair-text-muted)]">⌘K</span>
          </button>

          <button
            type="button"
            onClick={onToggleSavedOnly}
            className={`flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              savedOnly
                ? 'bg-[var(--novair-hover)] text-[var(--novair-text)]'
                : 'text-[var(--novair-text-secondary)] hover:bg-[var(--novair-hover)] hover:text-[var(--novair-text)]'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Bookmark className={`h-3.5 w-3.5 ${savedOnly ? 'text-[var(--novair-pink)]' : ''}`} />
              <span>Saved Conversations</span>
            </span>
            <span className="tabular-nums text-[11px] text-[var(--novair-text-muted)]">
              {conversations.filter((c) => c.saved).length}
            </span>
          </button>
        </div>

        {/* Projects Section */}
        <div className="border-t border-[var(--novair-border-subtle)] px-2.5 py-2.5">
          <div className="flex items-center justify-between px-2 pb-1.5">
            <span className="text-[11px] font-semibold text-[var(--novair-text-muted)]">Projects</span>
            <button
              type="button"
              onClick={onOpenProjectsModal}
              className="rounded px-1.5 py-0.5 text-[11px] font-medium text-[var(--novair-accent)] hover:bg-[var(--novair-hover)]"
            >
              Manage
            </button>
          </div>

        <div className="max-h-36 space-y-0.5 overflow-y-auto">
          <button
            type="button"
            onClick={() => {
              onSelectProject(null);
              closeIfMobile();
            }}
            className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs transition-colors ${
              activeProjectId === null
                ? 'bg-[var(--novair-hover)] font-medium text-[var(--novair-text)]'
                : 'text-[var(--novair-text-secondary)] hover:bg-[var(--novair-hover)]/60 hover:text-[var(--novair-text)]'
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5 shrink-0 opacity-75" />
            <span className="truncate">All Workspaces</span>
          </button>

          {projects.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                onSelectProject(p.id);
                closeIfMobile();
              }}
              className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs transition-colors ${
                activeProjectId === p.id
                  ? 'bg-[var(--novair-hover)] font-medium text-[var(--novair-text)]'
                  : 'text-[var(--novair-text-secondary)] hover:bg-[var(--novair-hover)]/60 hover:text-[var(--novair-text)]'
              }`}
            >
              <span className="flex min-w-0 items-center gap-2">
                <FolderKanban className="h-3.5 w-3.5 shrink-0 text-[var(--novair-pink)]" />
                <span className="truncate">{p.name}</span>
              </span>
              <span className="tabular-nums text-[10px] text-[var(--novair-text-muted)]">
                {p.conversationCount ?? 0}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Grouped Chat History */}
      <div className="flex-1 overflow-y-auto border-t border-[var(--novair-border-subtle)] px-2.5 py-2.5">
        {grouped.length === 0 ? (
          <div className="px-2 py-6 text-center text-xs text-[var(--novair-text-muted)]">
            {savedOnly ? 'No saved conversations yet.' : 'No conversations yet. Start a new chat above.'}
          </div>
        ) : (
          <div className="space-y-4">
            {grouped.map((group) => (
              <div key={group.label}>
                <div className="px-2 pb-1 text-[11px] font-semibold text-[var(--novair-text-muted)]">
                  {group.label}
                </div>
                <div className="space-y-0.5">
                  {group.items.map((conv) => {
                    const isActive = conv.id === activeConversationId;
                    const isEditing = editingId === conv.id;
                    const isConfirmingDelete = confirmDeleteId === conv.id;

                    return (
                      <div
                        key={conv.id}
                        className={`group relative flex items-center rounded-lg transition-colors ${
                          isActive
                            ? 'bg-[var(--novair-hover)] text-[var(--novair-text)]'
                            : 'text-[var(--novair-text-secondary)] hover:bg-[var(--novair-hover)]/60 hover:text-[var(--novair-text)]'
                        }`}
                      >
                        {isEditing ? (
                          <div className="flex w-full items-center gap-1 px-2 py-1">
                            <input
                              type="text"
                              value={editTitle}
                              onChange={(e) => setEditTitle(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') void commitRename(conv.id);
                                if (e.key === 'Escape') setEditingId(null);
                              }}
                              autoFocus
                              className="min-w-0 flex-1 rounded border border-[var(--novair-accent)] bg-[var(--novair-bg)] px-2 py-0.5 text-xs text-[var(--novair-text)] focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => void commitRename(conv.id)}
                              className="rounded p-1 text-emerald-400 hover:bg-[var(--novair-bg)]"
                            >
                              <Check className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="rounded p-1 text-[var(--novair-text-muted)] hover:bg-[var(--novair-bg)]"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        ) : isConfirmingDelete ? (
                          <div className="flex w-full items-center justify-between gap-1.5 px-2.5 py-1.5 text-xs">
                            <span className="truncate text-rose-300">Delete chat?</span>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={async () => {
                                  setConfirmDeleteId(null);
                                  await onDeleteConversation(conv.id);
                                }}
                                className="rounded bg-rose-600 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-rose-500"
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="rounded px-1.5 py-0.5 text-[11px] text-[var(--novair-text-secondary)] hover:bg-[var(--novair-bg)]"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                onSelectConversation(conv.id);
                                closeIfMobile();
                              }}
                              className="min-w-0 flex-1 truncate px-2.5 py-2 text-left text-xs"
                            >
                              {conv.title}
                            </button>
                            <div className="flex items-center gap-0.5 pr-1.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                              <button
                                type="button"
                                title={conv.saved ? 'Remove from saved' : 'Save conversation'}
                                onClick={() => void onToggleSaveConversation(conv.id, !conv.saved)}
                                className={`rounded p-1 hover:bg-[var(--novair-bg)] ${
                                  conv.saved ? 'text-[var(--novair-accent)]' : 'text-[var(--novair-text-muted)]'
                                }`}
                              >
                                <Bookmark className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                title="Rename"
                                onClick={() => {
                                  setEditingId(conv.id);
                                  setEditTitle(conv.title);
                                }}
                                className="rounded p-1 text-[var(--novair-text-muted)] hover:bg-[var(--novair-bg)] hover:text-[var(--novair-text)]"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                title="Delete"
                                onClick={() => setConfirmDeleteId(conv.id)}
                                className="rounded p-1 text-[var(--novair-text-muted)] hover:bg-[var(--novair-bg)] hover:text-rose-400"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Bottom Settings & User Profile */}
      <div className="border-t border-[var(--novair-border-subtle)] p-2.5 space-y-1">
        <button
          type="button"
          onClick={onOpenSettings}
          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-[var(--novair-text-secondary)] transition-colors hover:bg-[var(--novair-hover)] hover:text-[var(--novair-text)]"
        >
          <Settings className="h-4 w-4" />
          <span>Settings</span>
        </button>

        <div className="flex items-center gap-2.5 rounded-lg px-2.5 py-2">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--novair-border)] bg-[var(--novair-elevated)] text-xs font-semibold text-[var(--novair-accent)]">
            N
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-medium text-[var(--novair-text)]">Novair Waheed</div>
            <div className="truncate text-[11px] text-[var(--novair-text-muted)]">Local macOS Workspace</div>
          </div>
        </div>
      </div>
    </aside>
    </>
  );
}
