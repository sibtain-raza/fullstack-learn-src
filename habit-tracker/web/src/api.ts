export type Kind = 'check' | 'count';
export type ScheduleType = 'daily' | 'weekdays' | 'weekly';

export interface Schedule {
  type: ScheduleType;
  weekdays?: number[];
  times_per_week?: number;
}

export interface Habit {
  id: number;
  name: string;
  emoji: string;
  color: string;
  kind: Kind;
  target: number;
  unit: string;
  schedule: Schedule;
  start_date: string;
  archived: boolean;
  position: number;
}

export type NewHabit = Omit<Habit, 'id' | 'position'> & { id?: number; position?: number };

export interface Entry {
  habit_id: number;
  date: string;
  value: number;
  note: string;
}

export interface TodayRow {
  habit: Habit;
  value: number;
  note: string;
  done: boolean;
  scheduled: boolean;
  streak: number;
}

export interface HeatCell {
  date: string;
  value: number;
  level: number;
}

export interface Stats {
  current_streak: number;
  best_streak: number;
  rate_7: number;
  rate_30: number;
  rate_90: number;
  heatmap: HeatCell[];
  missed_by_weekday: number[];
  notes: { date: string; note: string }[];
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

let onUnauthorized: () => void = () => {};
export function setOnUnauthorized(fn: () => void) {
  onUnauthorized = fn;
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method,
    credentials: 'same-origin',
    // Always JSON, even for an uploaded file: the server refuses other types to stop forged requests.
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : body instanceof Blob ? body : JSON.stringify(body),
  });
  if (res.status === 401 && path !== '/api/login') onUnauthorized();
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      message = (await res.json()).error ?? message;
    } catch {
      /* not JSON */
    }
    throw new ApiError(res.status, message);
  }
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
}

export const api = {
  login: (password: string) => request<void>('POST', '/api/login', { password }),
  logout: () => request<void>('POST', '/api/logout'),
  session: async () => {
    try {
      await request<void>('GET', '/api/session');
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return false;
      throw e;
    }
  },
  today: (date: string) => request<TodayRow[]>('GET', `/api/today?date=${date}`),
  habits: (archived = false) => request<Habit[]>('GET', `/api/habits${archived ? '?archived=1' : ''}`),
  createHabit: (h: NewHabit) => request<Habit>('POST', '/api/habits', h),
  updateHabit: (h: Habit) => request<Habit>('PUT', `/api/habits/${h.id}`, h),
  deleteHabit: (id: number) => request<void>('DELETE', `/api/habits/${id}`),
  reorder: (ids: number[]) => request<void>('POST', '/api/habits/reorder', { ids }),
  putEntry: (id: number, date: string, value: number, note: string) =>
    request<Entry>('PUT', `/api/habits/${id}/entries/${date}`, { value, note }),
  stats: (id: number, date: string) => request<Stats>('GET', `/api/habits/${id}/stats?date=${date}`),
  exportUrl: '/api/export',
  importFile: (file: File) => request<void>('POST', '/api/import', file),
};
