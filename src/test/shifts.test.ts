import { describe, it, expect, afterEach } from 'vitest';
import {
  Shift, addDays, approvedLeaveOn, endsNextDay, findOverlap, formatClock, mondayOf, overlaps, shiftMinutes, todayIn, weekDays,
} from '@/lib/shifts';
import { setLang } from '@/i18n';
import type { LeaveRequest } from '@/types/workforce';

const shift = (id: string, employeeId: string, date: string, start: string, end: string, published = false): Shift =>
  ({ id, employeeId, date, start, end, startsAt: '', endsAt: '', publishedAt: published ? '2026-12-20T00:00:00Z' : undefined });

describe('weeks', () => {
  it('weeks run Monday to Sunday', () => {
    expect(mondayOf('2026-12-31')).toBe('2026-12-28'); // Thursday
    expect(mondayOf('2027-01-03')).toBe('2026-12-28'); // Sunday belongs to the week before
    expect(mondayOf('2026-12-28')).toBe('2026-12-28');
    expect(weekDays('2026-12-28')).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']);
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
  });
  it('today is taken in the company time zone, not the browser one', () => {
    const late = new Date('2026-12-29T03:00:00Z'); // 22:00 of the 28th in Bogotá
    expect(todayIn('America/Bogota', late)).toBe('2026-12-28');
    expect(todayIn('UTC', late)).toBe('2026-12-29');
  });
});

describe('shifts that pass midnight', () => {
  it('an end not after the start means the next day', () => {
    expect(endsNextDay('22:00', '06:00')).toBe(true);
    expect(shiftMinutes('22:00', '06:00')).toBe(480);
    expect(endsNextDay('08:00', '16:00')).toBe(false);
    expect(shiftMinutes('08:00', '16:00')).toBe(480);
    expect(shiftMinutes('08:00', '08:00')).toBe(1440); // equal times: a full day
  });
});

describe('overlap rules (same as the database)', () => {
  it('blocks crossing shifts and allows back-to-back ones', () => {
    const day = { date: '2027-01-04', start: '08:00', end: '16:00' };
    expect(overlaps(day, { date: '2027-01-04', start: '15:00', end: '20:00' })).toBe(true);
    expect(overlaps(day, { date: '2027-01-04', start: '16:00', end: '20:00' })).toBe(false);
    expect(overlaps(day, { date: '2027-01-04', start: '06:00', end: '08:00' })).toBe(false);
    expect(overlaps(day, { date: '2027-01-04', start: '09:00', end: '10:00' })).toBe(true); // inside
  });
  it('a night shift collides with the next morning, across days and weeks', () => {
    const sundayNight = { date: '2027-01-03', start: '22:00', end: '06:00' };
    expect(overlaps(sundayNight, { date: '2027-01-04', start: '05:00', end: '09:00' })).toBe(true);
    expect(overlaps(sundayNight, { date: '2027-01-04', start: '06:00', end: '09:00' })).toBe(false);
    expect(overlaps(sundayNight, { date: '2027-01-03', start: '23:00', end: '23:30' })).toBe(true);
  });
  it('only shifts of the same person count, and the shift being edited is ignored', () => {
    const list = [shift('a', 'e1', '2027-01-04', '08:00', '16:00'), shift('b', 'e2', '2027-01-04', '10:00', '18:00')];
    expect(findOverlap({ employeeId: 'e2', date: '2027-01-04', start: '15:00', end: '17:00' }, list)?.id).toBe('b');
    expect(findOverlap({ employeeId: 'e3', date: '2027-01-04', start: '08:00', end: '16:00' }, list)).toBeUndefined();
    expect(findOverlap({ id: 'a', employeeId: 'e1', date: '2027-01-04', start: '09:00', end: '17:00' }, list)).toBeUndefined();
  });
});

describe('approved leave on the day of a shift', () => {
  const leave = (status: LeaveRequest['status'], startDate: string, endDate: string) =>
    ({ id: status, employeeId: 'e1', category: 'vacation', startDate, endDate, hours: 8, isPaid: true, unpaidHours: 0, status, reason: '', createdAt: '' }) as LeaveRequest;
  it('finds an approved leave covering the day, ignores pending and rejected ones', () => {
    const list = [leave('pending', '2027-01-04', '2027-01-04'), leave('approved', '2027-01-05', '2027-01-08')];
    expect(approvedLeaveOn('e1', '2027-01-04', list)).toBeUndefined();
    expect(approvedLeaveOn('e1', '2027-01-06', list)?.id).toBe('approved');
    expect(approvedLeaveOn('e2', '2027-01-06', list)).toBeUndefined();
  });
});

describe('times follow the language', () => {
  afterEach(() => setLang('en'));
  it('English uses AM/PM, Spanish does not', () => {
    setLang('en');
    expect(formatClock('22:00')).toMatch(/10:00\s?PM/);
    setLang('es');
    expect(formatClock('22:00')).not.toMatch(/PM/);
  });
});
