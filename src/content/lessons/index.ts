import type { LessonSource } from '../types';
import { firstSpringApp } from './start/first-spring-app';
import { frontendToBackend } from './start/frontend-to-backend';
import { httpWeb } from './start/http-web';
import { internetDnsHosting } from './start/internet-dns-hosting';
import { terminalGit } from './start/terminal-git';

/**
 * Tracks written in the one-file-per-lesson layout, in study order.
 * A track listed here replaces its older definition completely.
 */
export const migratedTracks: Record<string, LessonSource[]> = {
  start: [frontendToBackend, httpWeb, internetDnsHosting, terminalGit, firstSpringApp],
};
