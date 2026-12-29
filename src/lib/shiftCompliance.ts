import type { LeaveRequest, TimeEntry } from '@/types/workforce';
import type { ContractRecord } from '@/types/contract';
import { Shift, shiftMinutes } from '@/lib/shifts';

/**
 * Shift compliance, computed when it is asked for and never stored. It only reads shifts, punches, approved leave and
 * contracts; it does not touch payroll or the clock.
 *
 *  pending          the shift has not started, or it is still possible to clock in or out for it
 *  onTime           clocked in within the grace minutes and clocked out no earlier than the end minus grace
 *  late             first clock-in after start + grace
 *  leftEarly        last clock-out before end - grace (late wins when both happen; both flags are kept)
 *  noClockOut       clocked in but never out, and the window to clock out is over
 *  noShow           no clock-in at all after start + grace
 *  noShowPartial    no clock-in, with approved leave that day that does not cover the whole shift
 *  onLeave          no clock-in, and approved leave that day covers the whole shift (not counted)
 *  notTracked       the contract in force that day says the person does not clock hours (not counted)
 */
export type ComplianceState =
  | 'pending' | 'onTime' | 'late' | 'leftEarly' | 'noClockOut' | 'noShow' | 'noShowPartial' | 'onLeave' | 'notTracked';

export interface ShiftCompliance {
  shift: Shift;
  state: ComplianceState;
  clockIn?: string;
  clockOut?: string;
  lateMinutes: number;   // > 0 only when past the grace
  earlyMinutes: number;  // > 0 only when past the grace
  leaveHours: number;    // approved leave hours counted on the shift's day
}

/** Punches count for a shift from 3 hours before it starts until 6 hours after it ends. */
export const WINDOW_BEFORE_MIN = 180;
export const WINDOW_AFTER_MIN = 360;

const MIN = 60_000;
const ms = (iso: string) => new Date(iso).getTime();

const countBusinessDays = (start: string, end: string) => {
  let n = 0;
  for (let d = new Date(`${start}T00:00:00Z`); d <= new Date(`${end}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)) {
    const w = d.getUTCDay();
    if (w !== 0 && w !== 6) n++;
  }
  return n;
};
const countDays = (start: string, end: string) =>
  Math.round((ms(`${end}T00:00:00Z`) - ms(`${start}T00:00:00Z`)) / 86_400_000) + 1;

/**
 * Approved leave hours that fall on one day. A leave's hours are spread over its weekdays (the leave form counts
 * 8 hours per weekday); a leave made only of weekend days is spread over all its days.
 */
export function leaveHoursOn(employeeId: string, date: string, leaves: LeaveRequest[]): number {
  let total = 0;
  for (const l of leaves) {
    if (l.employeeId !== employeeId || l.status !== 'approved' || date < l.startDate || date > l.endDate) continue;
    const business = countBusinessDays(l.startDate, l.endDate);
    const day = new Date(`${date}T00:00:00Z`).getUTCDay();
    const weekend = day === 0 || day === 6;
    if (business > 0) { if (!weekend) total += l.hours / business; }
    else total += l.hours / Math.max(1, countDays(l.startDate, l.endDate));
  }
  return total;
}

/** The contract version in force on a day: the latest one that started on or before it. */
export function contractOn(employeeId: string, date: string, contracts: ContractRecord[]): ContractRecord | undefined {
  return contracts
    .filter(c => c.employeeId === employeeId && c.effectiveFrom <= date)
    .sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? 1 : -1))[0];
}

/**
 * Compliance of every given shift. Only published shifts count; drafts are dropped. `allShifts` should include the
 * person's neighbouring shifts (one day on each side of the range) so two close shifts split their punches at the
 * midpoint between them.
 */
export function computeCompliance(opts: {
  shifts: Shift[];
  allShifts?: Shift[];
  entries: TimeEntry[];
  leaves: LeaveRequest[];
  contracts: ContractRecord[];
  graceMinutes: number;
  now: Date;
}): ShiftCompliance[] {
  const { entries, leaves, contracts, now } = opts;
  const grace = Math.max(0, opts.graceMinutes) * MIN;
  const nowMs = now.getTime();
  const published = (opts.allShifts ?? opts.shifts).filter(s => s.publishedAt);
  const byPerson = new Map<string, Shift[]>();
  for (const s of published) byPerson.set(s.employeeId, [...(byPerson.get(s.employeeId) ?? []), s]);
  for (const list of byPerson.values()) list.sort((a, b) => ms(a.startsAt) - ms(b.startsAt));
  const punches = new Map<string, TimeEntry[]>();
  for (const e of entries) {
    if (e.action !== 'clock_in' && e.action !== 'clock_out') continue;
    punches.set(e.employeeId, [...(punches.get(e.employeeId) ?? []), e]);
  }

  return opts.shifts.filter(s => s.publishedAt).map(shift => {
    const start = ms(shift.startsAt), end = ms(shift.endsAt);
    const leaveHours = leaveHoursOn(shift.employeeId, shift.date, leaves);
    const base = { shift, lateMinutes: 0, earlyMinutes: 0, leaveHours };

    const contract = contractOn(shift.employeeId, shift.date, contracts);
    if (contract && !contract.tracksTime) return { ...base, state: 'notTracked' as const };

    // the window, cut at the midpoint with the person's previous and next shift
    const mine = byPerson.get(shift.employeeId) ?? [];
    const i = mine.findIndex(s => s.id === shift.id);
    const prev = i > 0 ? mine[i - 1] : undefined;
    const next = i >= 0 && i < mine.length - 1 ? mine[i + 1] : undefined;
    let from = start - WINDOW_BEFORE_MIN * MIN, to = end + WINDOW_AFTER_MIN * MIN;
    if (prev) from = Math.max(from, (ms(prev.endsAt) + start) / 2);
    if (next) to = Math.min(to, (end + ms(next.startsAt)) / 2);

    const inWindow = (punches.get(shift.employeeId) ?? []).filter(e => { const t = ms(e.timestamp); return t >= from && t < to; });
    const ins = inWindow.filter(e => e.action === 'clock_in').map(e => e.timestamp).sort();
    const outs = inWindow.filter(e => e.action === 'clock_out').map(e => e.timestamp).sort();
    const clockIn = ins[0];
    const clockOut = outs.length && (!clockIn || outs[outs.length - 1] > clockIn) ? outs[outs.length - 1] : undefined;

    if (!clockIn) {
      if (nowMs < start + grace) return { ...base, state: 'pending' as const };
      const shiftHours = shiftMinutes(shift.start, shift.end) / 60;
      if (leaveHours > 0) return { ...base, state: leaveHours + 1e-6 >= shiftHours ? 'onLeave' as const : 'noShowPartial' as const };
      return { ...base, state: 'noShow' as const };
    }

    const lateMs = ms(clockIn) - start;
    const lateMinutes = lateMs > grace ? Math.round(lateMs / MIN) : 0;
    const withIn = { ...base, clockIn, lateMinutes };

    if (!clockOut) {
      if (nowMs < to) return { ...withIn, state: lateMinutes ? 'late' as const : 'pending' as const };
      return { ...withIn, state: 'noClockOut' as const };
    }
    const earlyMs = end - ms(clockOut);
    const earlyMinutes = earlyMs > grace ? Math.round(earlyMs / MIN) : 0;
    const state = lateMinutes ? 'late' as const : earlyMinutes ? 'leftEarly' as const : 'onTime' as const;
    return { ...withIn, clockOut, earlyMinutes, state };
  });
}

/** States that count toward the summary; leave and people who do not clock are left out. */
export const COUNTED: ComplianceState[] = ['onTime', 'late', 'leftEarly', 'noClockOut', 'noShow', 'noShowPartial'];

export function summarize(rows: ShiftCompliance[]) {
  const by = Object.fromEntries(
    (['pending', 'onTime', 'late', 'leftEarly', 'noClockOut', 'noShow', 'noShowPartial', 'onLeave', 'notTracked'] as ComplianceState[])
      .map(s => [s, rows.filter(r => r.state === s).length]),
  ) as Record<ComplianceState, number>;
  const resolved = COUNTED.reduce((n, s) => n + by[s], 0);
  return { by, resolved, onTimeRate: resolved ? Math.round((by.onTime / resolved) * 100) : null };
}
