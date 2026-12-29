import { supabase } from '@/lib/supabase';
import type { LeaveRequest } from '@/types/workforce';
import { currentLocale } from '@/i18n';

/**
 * Weekly shifts. A shift is a person, the day it starts and two wall-clock times in the company time zone.
 * If the end time is not after the start time, the shift ends the next day (22:00 to 06:00).
 * The database computes the real instants (starts_at / ends_at) and refuses overlaps; the helpers here
 * give the same answers on screen before saving.
 */
export interface Shift {
  id: string;
  employeeId: string;
  /** YYYY-MM-DD, the day the shift starts */
  date: string;
  /** HH:MM */
  start: string;
  /** HH:MM; not after start = next day */
  end: string;
  startsAt: string;
  endsAt: string;
  note?: string;
  /** empty while it is a draft */
  publishedAt?: string;
}

export type ShiftDraft = Pick<Shift, 'employeeId' | 'date' | 'start' | 'end'> & { note?: string };

// ---------------------------------------------------------------- dates (YYYY-MM-DD, no time zone involved)
const DAY = 86_400_000;
const toUTC = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
const fromUTC = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export const addDays = (d: string, n: number) => fromUTC(toUTC(d) + n * DAY);
/** Monday of the week that contains d (weeks run Monday to Sunday). */
export const mondayOf = (d: string) => addDays(d, -((new Date(toUTC(d)).getUTCDay() + 6) % 7));
export const weekDays = (monday: string) => Array.from({ length: 7 }, (_, i) => addDays(monday, i));

/** Today in the company time zone (YYYY-MM-DD). */
export function todayIn(timeZone: string, now = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

// ---------------------------------------------------------------- times
export const TIME_RE = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
export const minutesOf = (hhmm: string) => +hhmm.slice(0, 2) * 60 + +hhmm.slice(3, 5);
export const endsNextDay = (start: string, end: string) => minutesOf(end) <= minutesOf(start);
/** Length in minutes (a shift with equal start and end lasts 24 hours). */
export const shiftMinutes = (start: string, end: string) => minutesOf(end) - minutesOf(start) + (endsNextDay(start, end) ? 1440 : 0);

/** Wall-clock span in minutes counted from 1970-01-01, enough to compare shifts of the same company. */
export function span(s: Pick<Shift, 'date' | 'start' | 'end'>): [number, number] {
  const from = toUTC(s.date) / 60_000 + minutesOf(s.start);
  return [from, from + shiftMinutes(s.start, s.end)];
}

/** Two shifts overlap when their spans cross; back-to-back (one ends when the other starts) is fine. */
export function overlaps(a: Pick<Shift, 'date' | 'start' | 'end'>, b: Pick<Shift, 'date' | 'start' | 'end'>): boolean {
  const [a0, a1] = span(a), [b0, b1] = span(b);
  return a0 < b1 && b0 < a1;
}

/** The first shift of the same person that would overlap this one (ignoring the shift being edited). */
export function findOverlap(candidate: ShiftDraft & { id?: string }, existing: Shift[]): Shift | undefined {
  return existing.find(s => s.employeeId === candidate.employeeId && s.id !== candidate.id && overlaps(candidate, s));
}

/** An approved leave of that person covering that day, if any (only a warning: the shift can still be saved). */
export const approvedLeaveOn = (employeeId: string, date: string, leaves: LeaveRequest[]) =>
  leaves.find(l => l.employeeId === employeeId && l.status === 'approved' && l.startDate <= date && date <= l.endDate);

/** "22:00" shown in the interface language (10:00 PM in English). */
export function formatClock(hhmm: string): string {
  const d = new Date(Date.UTC(2000, 0, 1, +hhmm.slice(0, 2), +hhmm.slice(3, 5)));
  return d.toLocaleTimeString(currentLocale(), { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });
}

/** "lun 4" / "Mon 4" for the column of a day. */
export const formatDay = (d: string) =>
  new Date(toUTC(d)).toLocaleDateString(currentLocale(), { weekday: 'short', day: 'numeric', timeZone: 'UTC' });

/** "22:00 – 06:00 (+1)" style label used in lists and warnings. */
export const shiftLabel = (s: Pick<Shift, 'start' | 'end'>, nextDay: string) =>
  `${formatClock(s.start)} – ${formatClock(s.end)}${endsNextDay(s.start, s.end) ? ` (${nextDay})` : ''}`;

// ---------------------------------------------------------------- database
const toShift = (r: Record<string, unknown>): Shift => ({
  id: r.id as string, employeeId: r.employee_id as string, date: r.shift_date as string,
  start: r.start_time as string, end: r.end_time as string, startsAt: r.starts_at as string, endsAt: r.ends_at as string,
  note: (r.note as string | null) ?? undefined, publishedAt: (r.published_at as string | null) ?? undefined,
});

/** Shifts that start between from and to (both included). RLS decides whose: an employee gets only his published ones. */
export async function getShifts(from: string, to: string): Promise<Shift[]> {
  const { data, error } = await supabase.from('shifts').select('*')
    .gte('shift_date', from).lte('shift_date', to).order('shift_date').order('start_time');
  if (error) throw error;
  return (data ?? []).map(toShift);
}

export async function addShift(s: ShiftDraft): Promise<Shift> {
  const { data, error } = await supabase.from('shifts')
    .insert({ employee_id: s.employeeId, shift_date: s.date, start_time: s.start, end_time: s.end, note: s.note?.trim() || null })
    .select().single();
  if (error) throw error;
  return toShift(data);
}

export async function updateShift(id: string, s: Pick<ShiftDraft, 'date' | 'start' | 'end' | 'note'>): Promise<void> {
  const { error } = await supabase.from('shifts')
    .update({ shift_date: s.date, start_time: s.start, end_time: s.end, note: s.note?.trim() || null }).eq('id', id);
  if (error) throw error;
}

export async function deleteShift(id: string): Promise<void> {
  const { error } = await supabase.from('shifts').delete().eq('id', id);
  if (error) throw error;
}

/** Publishes the drafts of that week the signed-in person can schedule; returns how many. */
export async function publishWeek(monday: string): Promise<number> {
  const { data, error } = await supabase.rpc('publish_shifts', { p_week_start: monday });
  if (error) throw error;
  return Number(data ?? 0);
}

/** Copies last week's shifts into this week as drafts; overlaps are skipped. */
export async function copyPreviousWeek(monday: string): Promise<{ copied: number; skipped: number }> {
  const { data, error } = await supabase.rpc('copy_previous_week', { p_week_start: monday });
  if (error) throw error;
  const row = (Array.isArray(data) ? data[0] : data) as { copied?: number; skipped?: number } | null;
  return { copied: Number(row?.copied ?? 0), skipped: Number(row?.skipped ?? 0) };
}

/** Minutes of grace before a late arrival or early departure counts (set by the director, 10 by default). */
export async function getShiftGrace(): Promise<number> {
  const { data, error } = await supabase.from('organizations').select('shift_grace_minutes').maybeSingle();
  if (error || !data) return 10;
  const n = Number((data as { shift_grace_minutes?: number }).shift_grace_minutes);
  return Number.isFinite(n) ? n : 10;
}
export async function setShiftGrace(minutes: number): Promise<void> {
  const { error } = await supabase.rpc('set_shift_grace', { p_minutes: minutes });
  if (error) throw error;
}
