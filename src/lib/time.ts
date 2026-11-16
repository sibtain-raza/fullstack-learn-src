const SECONDS_PER_QUESTION = 45;

/** Rough time to work through a quiz, in whole minutes (at least 1). */
export function quizMinutes(questionCount: number): number {
  return Math.max(1, Math.round((questionCount * SECONDS_PER_QUESTION) / 60));
}

/** 75 -> "1:15", the format a running clock uses. */
export function clock(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}
