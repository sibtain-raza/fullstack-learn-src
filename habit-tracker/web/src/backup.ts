// Backups: the only copy of the data is on this phone, so exporting now and then matters.
import { api } from './api';
import { localToday } from './dates';
import { daysBetween } from './rules';

export const NUDGE_AFTER_DAYS = 14;

export function backupStatus(lastBackup: string | null, habitCount: number, today: string): { text: string; nudge: boolean } {
  if (!lastBackup) return { text: 'No backups yet.', nudge: habitCount > 0 };
  const days = daysBetween(lastBackup, today);
  const when = days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
  return { text: `Last backup: ${when}.`, nudge: habitCount > 0 && days >= NUDGE_AFTER_DAYS };
}

/**
 * Saves a backup file. On phones that can share files (the iPhone Home Screen app, where a plain
 * download is unreliable) it opens the share sheet; otherwise it downloads. A cancelled share is
 * not a backup.
 */
export async function exportFile(now = new Date()): Promise<void> {
  const { filename, json } = await api.exportJSON(now);
  const file = new File([json], filename, { type: 'application/json' });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.canShare?.({ files: [file] }) && nav.share) {
    try {
      await nav.share({ files: [file], title: filename });
    } catch (e) {
      if ((e as DOMException).name === 'AbortError') return;
      throw e;
    }
  } else {
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.setAttribute('download', filename);
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  await api.markBackedUp(localToday(now));
}
