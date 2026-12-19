// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, useDatabase } from './api';
import { backupStatus, exportFile } from './backup';
import { localToday } from './dates';

describe('backupStatus', () => {
  const t = '2026-12-19';
  it('neverBackedUp', () => {
    expect(backupStatus(null, 0, t)).toEqual({ text: 'No backups yet.', nudge: false });
    expect(backupStatus(null, 2, t)).toEqual({ text: 'No backups yet.', nudge: true });
  });
  it('daysAgo', () => {
    expect(backupStatus('2026-12-12', 2, t)).toEqual({ text: 'Last backup: 7 days ago.', nudge: false });
    expect(backupStatus('2026-12-05', 2, t)).toEqual({ text: 'Last backup: 14 days ago.', nudge: true });
    expect(backupStatus('2026-12-19', 2, t).text).toBe('Last backup: today.');
    expect(backupStatus('2026-12-18', 2, t).text).toBe('Last backup: yesterday.');
  });
});

describe('exportFile', () => {
  const nav = navigator as unknown as { canShare?: unknown; share?: unknown };
  beforeEach(() => useDatabase(`backup-${Math.random()}`));
  afterEach(() => {
    delete nav.canShare;
    delete nav.share;
    vi.restoreAllMocks();
  });

  it('exportFileUsesShareWhenAvailable', async () => {
    const share = vi.fn(async () => {});
    nav.canShare = () => true;
    nav.share = share;
    await exportFile();
    expect(share).toHaveBeenCalledTimes(1);
    const files = (share.mock.calls[0] as unknown as [{ files: File[] }])[0].files;
    expect(files).toHaveLength(1);
    expect(files[0].name).toMatch(/^habits-\d{4}-\d{2}-\d{2}\.json$/);
    expect(await api.lastBackup()).toBe(localToday());
  });

  it('exportFileFallsBackToDownload', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      expect(this.getAttribute('download')).toMatch(/^habits-/);
    });
    await exportFile();
    expect(click).toHaveBeenCalledTimes(1);
    expect(await api.lastBackup()).toBe(localToday());
  });

  it('cancelledShareIsNotABackup', async () => {
    nav.canShare = () => true;
    nav.share = vi.fn(async () => {
      throw new DOMException('cancelled', 'AbortError');
    });
    await exportFile();
    expect(await api.lastBackup()).toBeNull();
  });
});
