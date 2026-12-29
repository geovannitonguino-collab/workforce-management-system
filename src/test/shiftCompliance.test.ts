import { describe, it, expect } from 'vitest';
import type { LeaveRequest, TimeEntry } from '@/types/workforce';
import type { ContractRecord } from '@/types/contract';
import type { Shift } from '@/lib/shifts';
import { computeCompliance, contractOn, leaveHoursOn, summarize } from '@/lib/shiftCompliance';

// all times in UTC so the instants are easy to read
const shift = (id: string, date: string, start: string, end: string, opts: { emp?: string; published?: boolean } = {}): Shift => {
  const next = end <= start;
  const endDate = next ? new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10) : date;
  return { id, employeeId: opts.emp ?? 'e1', date, start, end, startsAt: `${date}T${start}:00Z`, endsAt: `${endDate}T${end}:00Z`,
    publishedAt: opts.published === false ? undefined : '2027-01-01T00:00:00Z' };
};
let n = 0;
const punch = (action: TimeEntry['action'], at: string, emp = 'e1'): TimeEntry =>
  ({ id: `p${n++}`, employeeId: emp, action, timestamp: at, date: at.slice(0, 10) });
const leave = (startDate: string, endDate: string, hours: number, status: LeaveRequest['status'] = 'approved'): LeaveRequest =>
  ({ id: `l${n++}`, employeeId: 'e1', category: 'personal', startDate, endDate, hours, isPaid: true, unpaidHours: 0, status, reason: '', createdAt: '' });
const contract = (effectiveFrom: string, tracksTime: boolean) =>
  ({ id: `c${n++}`, employeeId: 'e1', effectiveFrom, tracksTime, createdAt: '' }) as unknown as ContractRecord;

const LATER = new Date('2027-02-01T00:00:00Z');
const run = (shifts: Shift[], entries: TimeEntry[], extra: { leaves?: LeaveRequest[]; contracts?: ContractRecord[]; now?: Date; grace?: number } = {}) =>
  computeCompliance({ shifts, entries, leaves: extra.leaves ?? [], contracts: extra.contracts ?? [], graceMinutes: extra.grace ?? 10, now: extra.now ?? LATER });

const DAY = shift('s1', '2027-01-04', '08:00', '16:00');

describe('compliance states', () => {
  it('on time within the grace minutes, both ways', () => {
    const [r] = run([DAY], [punch('clock_in', '2027-01-04T08:09:00Z'), punch('clock_out', '2027-01-04T15:51:00Z')]);
    expect(r.state).toBe('onTime');
    expect(r.lateMinutes).toBe(0);
    expect(r.earlyMinutes).toBe(0);
  });
  it('late after the grace, with the minutes', () => {
    const [r] = run([DAY], [punch('clock_in', '2027-01-04T08:25:00Z'), punch('clock_out', '2027-01-04T16:00:00Z')]);
    expect(r.state).toBe('late');
    expect(r.lateMinutes).toBe(25);
  });
  it('the grace is the company setting', () => {
    const entries = [punch('clock_in', '2027-01-04T08:12:00Z'), punch('clock_out', '2027-01-04T16:00:00Z')];
    expect(run([DAY], entries, { grace: 10 })[0].state).toBe('late');
    expect(run([DAY], entries, { grace: 15 })[0].state).toBe('onTime');
    expect(run([DAY], entries, { grace: 0 })[0].lateMinutes).toBe(12);
  });
  it('left early, and late wins when both happen but both are kept', () => {
    const [early] = run([DAY], [punch('clock_in', '2027-01-04T08:00:00Z'), punch('clock_out', '2027-01-04T15:00:00Z')]);
    expect(early.state).toBe('leftEarly');
    expect(early.earlyMinutes).toBe(60);
    const [both] = run([DAY], [punch('clock_in', '2027-01-04T09:00:00Z'), punch('clock_out', '2027-01-04T15:00:00Z')]);
    expect(both.state).toBe('late');
    expect(both.earlyMinutes).toBe(60);
  });
  it('uses the first clock-in and the last clock-out of the shift', () => {
    const [r] = run([DAY], [
      punch('clock_in', '2027-01-04T07:55:00Z'), punch('clock_out', '2027-01-04T12:00:00Z'),
      punch('clock_in', '2027-01-04T13:00:00Z'), punch('clock_out', '2027-01-04T16:05:00Z'),
    ]);
    expect(r.state).toBe('onTime');
    expect(r.clockIn).toBe('2027-01-04T07:55:00Z');
    expect(r.clockOut).toBe('2027-01-04T16:05:00Z');
  });
  it('no clock-out once the window is over; still pending while it is open', () => {
    const entries = [punch('clock_in', '2027-01-04T08:00:00Z')];
    expect(run([DAY], entries)[0].state).toBe('noClockOut');
    expect(run([DAY], entries, { now: new Date('2027-01-04T20:00:00Z') })[0].state).toBe('pending'); // until 22:00
    expect(run([DAY], [punch('clock_in', '2027-01-04T08:30:00Z')], { now: new Date('2027-01-04T12:00:00Z') })[0].state).toBe('late');
  });
  it('no-show, and pending before start + grace', () => {
    expect(run([DAY], [])[0].state).toBe('noShow');
    expect(run([DAY], [], { now: new Date('2027-01-04T08:05:00Z') })[0].state).toBe('pending');
    expect(run([DAY], [], { now: new Date('2027-01-04T08:11:00Z') })[0].state).toBe('noShow');
  });
  it('drafts do not count', () => {
    expect(run([shift('d', '2027-01-04', '08:00', '16:00', { published: false })], [])).toEqual([]);
  });
});

describe('the punch window', () => {
  it('counts punches from 3 h before to 6 h after, not outside', () => {
    expect(run([DAY], [punch('clock_in', '2027-01-04T05:00:00Z'), punch('clock_out', '2027-01-04T16:00:00Z')])[0].state).toBe('onTime');
    expect(run([DAY], [punch('clock_in', '2027-01-04T04:59:00Z')])[0].state).toBe('noShow');
    expect(run([DAY], [punch('clock_in', '2027-01-04T08:00:00Z'), punch('clock_out', '2027-01-04T22:00:00Z')])[0].state).toBe('noClockOut');
  });
  it('a night shift takes the next morning\'s clock-out', () => {
    const night = shift('n', '2027-01-04', '22:00', '06:00');
    const [r] = run([night], [punch('clock_in', '2027-01-04T21:58:00Z'), punch('clock_out', '2027-01-05T06:02:00Z')]);
    expect(r.state).toBe('onTime');
  });
  it('two shifts the same day split the punches at the midpoint', () => {
    const morning = shift('m', '2027-01-04', '06:00', '10:00');
    const evening = shift('e', '2027-01-04', '14:00', '18:00'); // midpoint 12:00
    const entries = [
      punch('clock_in', '2027-01-04T06:00:00Z'), punch('clock_out', '2027-01-04T10:00:00Z'),
      punch('clock_in', '2027-01-04T13:50:00Z'), punch('clock_out', '2027-01-04T18:00:00Z'),
    ];
    const rows = run([morning, evening], entries);
    expect(rows.map(r => r.state)).toEqual(['onTime', 'onTime']);
    expect(rows[0].clockOut).toBe('2027-01-04T10:00:00Z');
    expect(rows[1].clockIn).toBe('2027-01-04T13:50:00Z');
    // the morning shift does not steal the evening clock-in when it never clocked out
    const [m2, e2] = run([morning, evening], [punch('clock_in', '2027-01-04T06:00:00Z'), punch('clock_in', '2027-01-04T14:00:00Z'), punch('clock_out', '2027-01-04T18:00:00Z')]);
    expect(m2.state).toBe('noClockOut');
    expect(e2.state).toBe('onTime');
  });
  it('another person\'s punches never count', () => {
    expect(run([DAY], [punch('clock_in', '2027-01-04T08:00:00Z', 'e2')])[0].state).toBe('noShow');
  });
});

describe('approved leave', () => {
  it('leave that covers the whole shift is not a no-show', () => {
    expect(run([DAY], [], { leaves: [leave('2027-01-04', '2027-01-04', 8)] })[0].state).toBe('onLeave');
  });
  it('partial leave keeps the no-show, marked as partial', () => {
    const [r] = run([DAY], [], { leaves: [leave('2027-01-04', '2027-01-04', 4)] });
    expect(r.state).toBe('noShowPartial');
    expect(r.leaveHours).toBe(4);
  });
  it('pending or rejected leave does not count', () => {
    expect(run([DAY], [], { leaves: [leave('2027-01-04', '2027-01-04', 8, 'pending')] })[0].state).toBe('noShow');
    expect(run([DAY], [], { leaves: [leave('2027-01-04', '2027-01-04', 8, 'rejected')] })[0].state).toBe('noShow');
  });
  it('a long leave spreads its hours over the weekdays', () => {
    const week = leave('2027-01-04', '2027-01-10', 40); // Monday to Sunday, 5 weekdays
    expect(leaveHoursOn('e1', '2027-01-06', [week])).toBe(8);
    expect(leaveHoursOn('e1', '2027-01-09', [week])).toBe(0); // Saturday
    expect(leaveHoursOn('e1', '2027-01-09', [leave('2027-01-09', '2027-01-10', 16)])).toBe(8); // weekend-only leave
  });
  it('a person who clocked in is judged by the clock even with leave', () => {
    const [r] = run([DAY], [punch('clock_in', '2027-01-04T08:00:00Z'), punch('clock_out', '2027-01-04T12:00:00Z')], { leaves: [leave('2027-01-04', '2027-01-04', 4)] });
    expect(r.state).toBe('leftEarly');
  });
});

describe('people who do not clock hours', () => {
  it('uses the contract in force on the shift day', () => {
    const contracts = [contract('2026-01-01', true), contract('2027-01-05', false)];
    expect(contractOn('e1', '2027-01-04', contracts)?.tracksTime).toBe(true);
    const rows = run([DAY, shift('s2', '2027-01-05', '08:00', '16:00')], [], { contracts });
    expect(rows.map(r => r.state)).toEqual(['noShow', 'notTracked']);
  });
});

describe('summary', () => {
  it('counts only finished, tracked shifts in the on-time rate', () => {
    const rows = run([
      DAY, shift('s2', '2027-01-05', '08:00', '16:00'), shift('s3', '2027-01-06', '08:00', '16:00'), shift('s4', '2027-01-07', '08:00', '16:00'),
    ], [
      punch('clock_in', '2027-01-04T08:00:00Z'), punch('clock_out', '2027-01-04T16:00:00Z'),
      punch('clock_in', '2027-01-05T09:00:00Z'), punch('clock_out', '2027-01-05T16:00:00Z'),
    ], { leaves: [leave('2027-01-07', '2027-01-07', 8)] });
    const s = summarize(rows);
    expect(s.by.onTime).toBe(1);
    expect(s.by.late).toBe(1);
    expect(s.by.noShow).toBe(1);
    expect(s.by.onLeave).toBe(1);
    expect(s.resolved).toBe(3);
    expect(s.onTimeRate).toBe(33);
    expect(summarize([]).onTimeRate).toBeNull();
  });
});
