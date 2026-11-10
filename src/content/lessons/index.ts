import type { LessonSource } from '../types';

/**
 * Tracks written in the one-file-per-lesson layout, in study order.
 * A track listed here replaces its older definition completely.
 */
export const migratedTracks: Record<string, LessonSource[]> = {};
