import { CheckCircle2, Info, X } from 'lucide-react';

export interface ToastItem {
  id: string;
  message: string;
  tone?: 'lime' | 'pink' | 'neutral';
}

interface ToastContainerProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export function ToastContainer({ toasts, onDismiss }: ToastContainerProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed right-4 bottom-4 z-[60] flex max-w-sm flex-col gap-2"
    >
      {toasts.map((t) => {
        const icon =
          t.tone === 'pink' ? (
            <Info className="h-4 w-4 shrink-0 text-[var(--novair-pink)]" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--novair-accent)]" />
          );
        return (
          <div
            key={t.id}
            className="pointer-events-auto flex items-center justify-between gap-3 rounded-xl border border-[var(--novair-border)] bg-[var(--novair-elevated)] px-3.5 py-2.5 text-xs text-[var(--novair-text)] shadow-xl transition-transform duration-150"
          >
            <div className="flex items-center gap-2 min-w-0">
              {icon}
              <span className="truncate font-medium">{t.message}</span>
            </div>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              aria-label="Dismiss notification"
              className="rounded p-0.5 text-[var(--novair-text-muted)] hover:bg-[var(--novair-hover)] hover:text-[var(--novair-text)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
