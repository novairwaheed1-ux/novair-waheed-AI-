import {
  ArrowRight,
  Brain,
  Code2,
  Compass,
  Cpu,
  FolderKanban,
  FolderSearch,
  Info,
  RefreshCw,
  Sliders,
  Sparkles,
  Wrench,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useI18n } from '../../i18n/I18nContext';
import { formatTemplate } from '../../i18n/translations';
import type { ModelMode, OllamaStatus, Project } from '../../types/novair';
import { formatBytes } from '../../utils/dateGroups';
import { NovairMark } from '../common/NovairMark';

export interface SuggestedPromptItem {
  label: string;
  prompt: string;
  mode: ModelMode;
  agentMode: boolean;
  sendImmediately?: boolean;
  icon: typeof Code2;
}

const SUGGESTION_ICONS: Record<string, typeof Code2> = {
  'scaffold-site': Code2,
  'inspect-workspace': FolderSearch,
  'arch-dive': Compass,
  'save-memory': Sparkles,
};

interface HomeExperienceProps {
  composerSlot: ReactNode;
  activeProject: Project | null;
  ollamaStatus: OllamaStatus | null;
  isRetryingOllama: boolean;
  modelMode: ModelMode;
  preferredModel: string | null;
  onSelectRouting: (mode: ModelMode, preferredModel: string | null) => void;
  onRetryConnection: () => void;
  onPickSuggestion: (item: SuggestedPromptItem) => void;
  onOpenMemory: () => void;
  onOpenTools: () => void;
  onOpenProjects: () => void;
  onOpenSettings: () => void;
  onScrollToTop: () => void;
}

export function HomeExperience({
  composerSlot,
  activeProject,
  ollamaStatus,
  isRetryingOllama,
  modelMode,
  preferredModel,
  onSelectRouting,
  onRetryConnection,
  onPickSuggestion,
  onOpenMemory,
  onOpenTools,
  onOpenProjects,
  onOpenSettings,
  onScrollToTop,
}: HomeExperienceProps) {
  const { t } = useI18n();
  const isCloudPreview = ollamaStatus?.errorCode === 'CLOUD_PREVIEW_NO_LOCAL_OLLAMA';
  const detectedModels = ollamaStatus?.availableModels ?? [];

  const suggestions: SuggestedPromptItem[] = t.home.suggestions.map((s) => ({
    label: s.label,
    prompt: s.prompt,
    mode: s.mode,
    agentMode: s.agentMode,
    sendImmediately: s.sendImmediately,
    icon: SUGGESTION_ICONS[s.id] ?? Sparkles,
  }));

  const modelTiles = [
    {
      id: 'sec-analyst:latest',
      title: 'sec-analyst:latest',
      role: t.home.secAnalystRole,
      available: Boolean(ollamaStatus?.secAnalystAvailable),
      mode: 'general' as ModelMode,
      accent: 'lime' as const,
    },
    {
      id: 'qwen3-coder:30b',
      title: 'qwen3-coder:30b',
      role: t.home.qwenCoderRole,
      available: Boolean(ollamaStatus?.qwenCoderAvailable),
      mode: 'coding' as ModelMode,
      accent: 'pink' as const,
    },
  ];

  const extraModels = detectedModels.filter(
    (m) => !m.name.startsWith('sec-analyst') && !m.name.startsWith('qwen3-coder'),
  );

  return (
    <div className="relative flex-1 overflow-y-auto">
      {/* Ambient Stage Radial Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[440px] overflow-hidden"
      >
        <div
          className="absolute -top-28 start-1/4 h-72 w-72 rounded-full opacity-[0.09] blur-[110px]"
          style={{ background: '#C8FF2E' }}
        />
        <div
          className="absolute -top-20 end-1/4 h-72 w-72 rounded-full opacity-[0.09] blur-[110px]"
          style={{ background: '#FF4D9D' }}
        />
      </div>

      <div className="relative mx-auto w-full max-w-[1040px] px-4 sm:px-6 pt-10 sm:pt-14 pb-16 space-y-16">
        {/* 1. Hero Section + Central Chat Composer */}
        <section className="space-y-8">
          <div className="mx-auto max-w-[740px] text-center space-y-4">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-[var(--novair-text-secondary)]">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--novair-accent)]" />
              <span>{t.home.badgeLeft}</span>
              <span aria-hidden="true" className="text-[var(--novair-pink)]">·</span>
              <span>{t.home.badgeRight}</span>
            </div>

            <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-[-0.02em] text-balance text-[var(--novair-text)] leading-[1.18]">
              {t.home.heroPrefix}
              <span className="text-[var(--novair-accent)]">{t.home.heroAccent1}</span>
              {t.home.heroMid}
              <span className="text-[var(--novair-pink)]">{t.home.heroAccent2}</span>.
            </h1>

            <p className="mx-auto max-w-[600px] text-sm sm:text-[15px] leading-relaxed text-[var(--novair-text-secondary)]">
              {t.home.heroDesc}
            </p>

            {activeProject && (
              <div className="inline-flex items-center gap-2 text-xs text-[var(--novair-text-secondary)]">
                <FolderKanban className="h-3.5 w-3.5 text-[var(--novair-pink)]" />
                <span>
                  {t.home.activeProject} <strong className="text-[var(--novair-text)]">{activeProject.name}</strong>
                </span>
              </div>
            )}
          </div>

          {/* Central Composer Slot */}
          <div>{composerSlot}</div>

          {/* Prompt Suggestions */}
          <div className="mx-auto max-w-[820px]">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {suggestions.map((item, idx) => {
                const Icon = item.icon;
                const isPink = idx % 2 === 1;
                return (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => onPickSuggestion(item)}
                    className="group flex items-center gap-2.5 rounded-xl border border-[var(--novair-border)] bg-[var(--novair-surface)] px-3.5 py-2.5 text-start text-xs font-medium text-[var(--novair-text-secondary)] transition-colors duration-150 hover:border-[var(--novair-text-muted)] hover:bg-[var(--novair-elevated)] hover:text-[var(--novair-text)]"
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        isPink ? 'text-[var(--novair-pink)]' : 'text-[var(--novair-accent)]'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* 2. Live Available Models & Connection Status */}
        <section
          id="novair-models-section"
          className="rounded-2xl border border-[var(--novair-border)] bg-[var(--novair-surface)] p-5 sm:p-6 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--novair-border-subtle)] pb-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Cpu className="h-4 w-4 text-[var(--novair-accent)]" />
                <h2 className="font-display text-base font-semibold text-[var(--novair-text)]">
                  {t.home.modelsTitle}
                </h2>
              </div>
              <p className="text-xs text-[var(--novair-text-secondary)]">
                {ollamaStatus?.connected
                  ? formatTemplate(t.home.modelsConnected, {
                      url: ollamaStatus.baseUrl,
                      count: detectedModels.length,
                    })
                  : isCloudPreview
                    ? t.home.modelsCloudPreview
                    : ollamaStatus?.error || t.home.modelsChecking}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onRetryConnection}
                disabled={isRetryingOllama}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--novair-border)] bg-[var(--novair-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--novair-text)] transition-colors hover:border-[var(--novair-accent)]/60 hover:bg-[var(--novair-hover)] disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isRetryingOllama ? 'animate-spin' : ''}`} />
                <span>{isRetryingOllama ? t.home.checking : t.home.retryConnection}</span>
              </button>
              <button
                type="button"
                onClick={onOpenSettings}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--novair-border)] px-3 py-1.5 text-xs font-medium text-[var(--novair-text-secondary)] transition-colors hover:bg-[var(--novair-hover)] hover:text-[var(--novair-text)] whitespace-nowrap shrink-0"
              >
                <Sliders className="h-3.5 w-3.5" />
                <span>{t.home.configure}</span>
              </button>
            </div>
          </div>

          {isCloudPreview && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--novair-border-subtle)] bg-[var(--novair-bg)] px-4 py-3 text-xs">
              <div className="flex items-start gap-2.5 min-w-0">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--novair-pink)]" />
                <div className="space-y-0.5 text-[var(--novair-text-secondary)]">
                  <div className="font-medium text-[var(--novair-text)]">{t.home.cloudBannerTitle}</div>
                  <div>
                    {t.home.cloudBannerDesc}{' '}
                    <code className="ltr-isolate text-[var(--novair-accent)]" dir="ltr">
                      ollama serve &amp;&amp; npm run dev
                    </code>
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <button
              type="button"
              onClick={() => onSelectRouting('auto', null)}
              className={`rounded-xl border p-4 text-start transition-colors ${
                modelMode === 'auto' && !preferredModel
                  ? 'border-[var(--novair-accent)] bg-[var(--novair-elevated)]'
                  : 'border-[var(--novair-border-subtle)] bg-[var(--novair-bg)]/50 hover:border-[var(--novair-border)] hover:bg-[var(--novair-elevated)]/60'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="text-[var(--novair-text)]">{t.home.autoRoutingTitle}</span>
                <span className="text-[var(--novair-accent)]">
                  {modelMode === 'auto' && !preferredModel ? t.common.active : t.common.select}
                </span>
              </div>
              <p className="mt-1.5 text-xs text-[var(--novair-text-secondary)] leading-relaxed">
                {t.home.autoRoutingDesc}
              </p>
            </button>

            {modelTiles.map((tile) => {
              const selected =
                preferredModel === tile.id || (!preferredModel && modelMode === tile.mode);
              const accentClass =
                tile.accent === 'pink' ? 'text-[var(--novair-pink)]' : 'text-[var(--novair-accent)]';
              const activeBorder =
                tile.accent === 'pink' ? 'border-[var(--novair-pink)]' : 'border-[var(--novair-accent)]';

              return (
                <button
                  key={tile.id}
                  type="button"
                  onClick={() => onSelectRouting(tile.mode, tile.id)}
                  className={`rounded-xl border p-4 text-start transition-colors ${
                    selected
                      ? `${activeBorder} bg-[var(--novair-elevated)]`
                      : 'border-[var(--novair-border-subtle)] bg-[var(--novair-bg)]/50 hover:border-[var(--novair-border)] hover:bg-[var(--novair-elevated)]/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono font-semibold text-[var(--novair-text)] truncate ltr-isolate" dir="ltr">
                      {tile.title}
                    </span>
                    <span className={selected ? accentClass : 'text-[var(--novair-text-muted)]'}>
                      {selected ? t.common.active : tile.available ? t.common.ready : t.common.standby}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-[var(--novair-text-secondary)] leading-relaxed">
                    {tile.role}
                  </p>
                </button>
              );
            })}
          </div>

          {extraModels.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
              <span className="text-[var(--novair-text-muted)]">{t.home.detectedModels}</span>
              {extraModels.map((m) => {
                const isSelected = preferredModel === m.name;
                return (
                  <button
                    key={m.name}
                    type="button"
                    onClick={() => onSelectRouting('auto', m.name)}
                    dir="ltr"
                    className={`ltr-isolate rounded-lg border px-2.5 py-1 font-mono text-[11px] transition-colors ${
                      isSelected
                        ? 'border-[var(--novair-accent)] bg-[var(--novair-accent)]/15 text-[var(--novair-accent)]'
                        : 'border-[var(--novair-border)] bg-[var(--novair-bg)] text-[var(--novair-text-secondary)] hover:text-[var(--novair-text)]'
                    }`}
                  >
                    {m.name} {m.size ? `· ${formatBytes(m.size)}` : ''}
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* 3. Asymmetric Capabilities Showcase */}
        <section
          id="novair-capabilities-section"
          className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12"
        >
          <div className="lg:col-span-5 space-y-4">
            <div className="overflow-hidden rounded-2xl border border-[var(--novair-border)] bg-[var(--novair-surface)]">
              <img
                src="/src/assets/images/novair_platform_visual_1798442041843.jpg"
                alt="NOVAIR AI modular architecture visualization"
                referrerPolicy="no-referrer"
                className="aspect-video w-full object-cover"
              />
            </div>
            <div className="space-y-1.5 px-1">
              <h2 className="font-display text-lg font-semibold text-[var(--novair-text)]">
                {t.home.platformTitle}
              </h2>
              <p className="text-xs leading-relaxed text-[var(--novair-text-secondary)]">
                {t.home.platformDesc}
              </p>
            </div>
          </div>

          <div className="lg:col-span-7 divide-y divide-[var(--novair-border-subtle)] border-y border-[var(--novair-border-subtle)]">
            <button
              type="button"
              onClick={onOpenSettings}
              className="group flex w-full items-center justify-between gap-4 py-4 px-2 text-start transition-colors hover:bg-[var(--novair-surface)]/60"
            >
              <div className="flex items-start gap-3.5">
                <Cpu className="mt-0.5 h-4 w-4 shrink-0 text-[var(--novair-accent)]" />
                <div>
                  <div className="font-display text-sm font-semibold text-[var(--novair-text)]">
                    {t.home.capRoutingTitle}
                  </div>
                  <p className="mt-0.5 text-xs text-[var(--novair-text-secondary)]">
                    {t.home.capRoutingDesc}
                  </p>
                </div>
              </div>
              <ArrowRight className="h-4 w-4 shrink-0 text-[var(--novair-text-muted)] transition-transform rtl:rotate-180 group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5 group-hover:text-[var(--novair-accent)]" />
            </button>

            <button
              type="button"
              onClick={onOpenTools}
              className="group flex w-full items-center justify-between gap-4 py-4 px-2 text-start transition-colors hover:bg-[var(--novair-surface)]/60"
            >
              <div className="flex items-start gap-3.5">
                <Wrench className="mt-0.5 h-4 w-4 shrink-0 text-[var(--novair-pink)]" />
                <div>
                  <div className="font-display text-sm font-semibold text-[var(--novair-text)]">
                    {t.home.capToolsTitle}
                  </div>
                  <p className="mt-0.5 text-xs text-[var(--novair-text-secondary)]">
                    {t.home.capToolsDesc}
                  </p>
                </div>
              </div>
              <ArrowRight className="h-4 w-4 shrink-0 text-[var(--novair-text-muted)] transition-transform rtl:rotate-180 group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5 group-hover:text-[var(--novair-pink)]" />
            </button>

            <button
              type="button"
              onClick={onOpenMemory}
              className="group flex w-full items-center justify-between gap-4 py-4 px-2 text-start transition-colors hover:bg-[var(--novair-surface)]/60"
            >
              <div className="flex items-start gap-3.5">
                <Brain className="mt-0.5 h-4 w-4 shrink-0 text-[var(--novair-accent)]" />
                <div>
                  <div className="font-display text-sm font-semibold text-[var(--novair-text)]">
                    {t.home.capMemoryTitle}
                  </div>
                  <p className="mt-0.5 text-xs text-[var(--novair-text-secondary)]">
                    {t.home.capMemoryDesc}
                  </p>
                </div>
              </div>
              <ArrowRight className="h-4 w-4 shrink-0 text-[var(--novair-text-muted)] transition-transform rtl:rotate-180 group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5 group-hover:text-[var(--novair-accent)]" />
            </button>

            <button
              type="button"
              onClick={onOpenProjects}
              className="group flex w-full items-center justify-between gap-4 py-4 px-2 text-start transition-colors hover:bg-[var(--novair-surface)]/60"
            >
              <div className="flex items-start gap-3.5">
                <FolderKanban className="mt-0.5 h-4 w-4 shrink-0 text-[var(--novair-pink)]" />
                <div>
                  <div className="font-display text-sm font-semibold text-[var(--novair-text)]">
                    {t.home.capProjectsTitle}
                  </div>
                  <p className="mt-0.5 text-xs text-[var(--novair-text-secondary)]">
                    {t.home.capProjectsDesc}
                  </p>
                </div>
              </div>
              <ArrowRight className="h-4 w-4 shrink-0 text-[var(--novair-text-muted)] transition-transform rtl:rotate-180 group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5 group-hover:text-[var(--novair-pink)]" />
            </button>
          </div>
        </section>

        {/* 4. Quiet Footer */}
        <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--novair-border-subtle)] pt-8 text-xs text-[var(--novair-text-muted)]">
          <div className="flex items-center gap-2.5">
            <NovairMark size={18} className="text-[var(--novair-text)]" />
            <span className="font-display font-semibold text-[var(--novair-text)] ltr-isolate" dir="ltr">
              {t.common.brand}
            </span>
            <span aria-hidden="true">·</span>
            <span>{t.home.footerEngine}</span>
          </div>

          <div className="flex flex-wrap items-center gap-5">
            <button
              type="button"
              onClick={onScrollToTop}
              className="hover:text-[var(--novair-accent)] transition-colors"
            >
              {t.home.startChat}
            </button>
            <button
              type="button"
              onClick={onOpenMemory}
              className="hover:text-[var(--novair-accent)] transition-colors"
            >
              {t.nav.memory}
            </button>
            <button
              type="button"
              onClick={onOpenTools}
              className="hover:text-[var(--novair-pink)] transition-colors"
            >
              {t.nav.tools}
            </button>
            <button
              type="button"
              onClick={onOpenProjects}
              className="hover:text-[var(--novair-accent)] transition-colors"
            >
              {t.home.projects}
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              className="hover:text-[var(--novair-text)] transition-colors"
            >
              {t.home.settings}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
