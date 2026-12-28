import type { AppLanguage } from '../i18n/translations';
import { TRANSLATIONS } from '../i18n/translations';
import type { Conversation } from '../types/novair';

export type DateBucket = 'Today' | 'Yesterday' | 'Previous 7 Days' | 'Older';

export interface GroupedConversations {
  bucket: DateBucket;
  label: string;
  items: Conversation[];
}

export function groupConversationsByDate(
  conversations: Conversation[],
  language: AppLanguage = 'ar',
): GroupedConversations[] {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const oneDayMs = 86_400_000;
  const startOfYesterday = startOfToday - oneDayMs;
  const startOfSevenDays = startOfToday - 7 * oneDayMs;

  const buckets: Record<DateBucket, Conversation[]> = {
    Today: [],
    Yesterday: [],
    'Previous 7 Days': [],
    Older: [],
  };

  for (const conv of conversations) {
    const ts = new Date(conv.updatedAt).getTime();
    if (ts >= startOfToday) {
      buckets.Today.push(conv);
    } else if (ts >= startOfYesterday) {
      buckets.Yesterday.push(conv);
    } else if (ts >= startOfSevenDays) {
      buckets['Previous 7 Days'].push(conv);
    } else {
      buckets.Older.push(conv);
    }
  }

  const labels = TRANSLATIONS[language].sidebar;
  const labelMap: Record<DateBucket, string> = {
    Today: labels.dateToday,
    Yesterday: labels.dateYesterday,
    'Previous 7 Days': labels.dateLast7Days,
    Older: labels.dateOlder,
  };

  const order: DateBucket[] = ['Today', 'Yesterday', 'Previous 7 Days', 'Older'];
  return order
    .filter((bucket) => buckets[bucket].length > 0)
    .map((bucket) => ({ bucket, label: labelMap[bucket], items: buckets[bucket] }));
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatRelativeTime(iso: string, language: AppLanguage = 'ar'): string {
  const diff = Date.now() - new Date(iso).getTime();
  if (language === 'ar') {
    if (diff < 60_000) return 'الآن';
    if (diff < 3_600_000) return `منذ ${Math.floor(diff / 60_000)} د`;
    if (diff < 86_400_000) return `منذ ${Math.floor(diff / 3_600_000)} س`;
    return new Date(iso).toLocaleDateString('ar-EG', { month: 'short', day: 'numeric' });
  }
  if (diff < 60_000) return 'Just now';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
