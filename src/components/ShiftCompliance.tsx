import React, { useEffect, useMemo, useState } from 'react';
import type { Employee, LeaveRequest, TimeEntry } from '@/types/workforce';
import type { ContractRecord } from '@/types/contract';
import { getContracts, getLeaveRequests, getOrgSettings, getTimeEntries } from '@/lib/store';
import { Shift, addDays, getShiftGrace, getShifts, mondayOf, shiftLabel, todayIn } from '@/lib/shifts';
import { ComplianceState, computeCompliance, summarize } from '@/lib/shiftCompliance';
import { formatDate } from '@/lib/calculations';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ClipboardCheck, Loader2 } from 'lucide-react';
import { currentLocale, useT } from '@/i18n';

const MAX_DAYS = 62;
const TONE: Record<ComplianceState, string> = {
  pending: 'bg-muted text-muted-foreground',
  onTime: 'bg-success/15 text-success',
  late: 'bg-warning/15 text-warning',
  leftEarly: 'bg-warning/15 text-warning',
  noClockOut: 'bg-warning/15 text-warning',
  noShow: 'bg-destructive/15 text-destructive',
  noShowPartial: 'bg-destructive/10 text-destructive',
  onLeave: 'bg-muted text-muted-foreground',
  notTracked: 'bg-muted text-muted-foreground',
};
const SUMMARY: ComplianceState[] = ['onTime', 'late', 'leftEarly', 'noClockOut', 'noShow', 'noShowPartial', 'pending'];

type Data = { shifts: Shift[]; entries: TimeEntry[]; leaves: LeaveRequest[]; contracts: ContractRecord[]; grace: number };

/**
 * Informative comparison of published shifts with the clock, for directors and managers (each sees the people the
 * database lets them see). Computed when opened, never stored.
 */
export default function ShiftCompliance({ employees }: { employees: Employee[] }) {
  const t = useT();
  const [range, setRange] = useState<{ from: string; to: string } | null>(null);
  const [tz, setTz] = useState('UTC');
  const [person, setPerson] = useState('');
  const [team, setTeam] = useState('');
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    getOrgSettings().then(org => {
      const zone = org?.timeZone ?? 'UTC';
      const today = todayIn(zone);
      setTz(zone);
      setRange({ from: mondayOf(today), to: today });
    });
  }, []);

  const validRange = !!range && range.from <= range.to && range.from >= addDays(range.to, -(MAX_DAYS - 1));
  useEffect(() => {
    if (!range || !validRange) return;
    let alive = true;
    setLoading(true); setFailed(false);
    (async () => {
      try {
        const [shifts, entries, leaves, contracts, grace] = await Promise.all([
          getShifts(addDays(range.from, -1), addDays(range.to, 1)), // neighbours split the punches at the midpoint
          getTimeEntries(),
          getLeaveRequests().then(l => l.filter(x => x.status === 'approved')),
          getContracts(),
          getShiftGrace(),
        ]);
        if (alive) setData({ shifts, entries, leaves, contracts, grace });
      } catch { if (alive) setFailed(true); }
      finally { if (alive) setLoading(false); }
    })();
    return () => { alive = false; };
  }, [range, validRange]);

  const teams = useMemo(() => [...new Set(employees.map(e => e.department).filter(Boolean))].sort(), [employees]);
  const names = useMemo(() => new Map(employees.map(e => [e.id, e])), [employees]);
  const rows = useMemo(() => {
    if (!data || !range) return [];
    const inRange = data.shifts.filter(s => s.date >= range.from && s.date <= range.to
      && names.has(s.employeeId)
      && (!person || s.employeeId === person)
      && (!team || names.get(s.employeeId)?.department === team));
    return computeCompliance({ shifts: inRange, allShifts: data.shifts, entries: data.entries, leaves: data.leaves,
      contracts: data.contracts, graceMinutes: data.grace, now: new Date() })
      .sort((a, b) => (a.shift.startsAt < b.shift.startsAt ? -1 : a.shift.startsAt > b.shift.startsAt ? 1
        : (names.get(a.shift.employeeId)?.name ?? '').localeCompare(names.get(b.shift.employeeId)?.name ?? '')));
  }, [data, range, person, team, names]);
  const sum = summarize(rows);

  if (!range) return null;
  const nextDay = t('sh.nextDay');
  // punches in the company time zone, like the shifts
  const formatTime = (iso: string) => new Date(iso).toLocaleTimeString(currentLocale(), { hour: 'numeric', minute: '2-digit', timeZone: tz });
  const detail = (r: (typeof rows)[number]) => [
    r.lateMinutes ? t('sc.lateBy', { m: r.lateMinutes }) : '',
    r.earlyMinutes ? t('sc.earlyBy', { m: r.earlyMinutes }) : '',
  ].filter(Boolean).join(' · ');
  const badge = (s: ComplianceState) => (
    <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${TONE[s]}`}>{t(`sc.s.${s}`)}</span>
  );

  return (
    <div className="stat-card space-y-4" id="shift-compliance">
      <div>
        <h3 className="text-base font-semibold flex items-center gap-2"><ClipboardCheck className="h-4 w-4 text-primary" /> {t('sc.title')}</h3>
        <p className="text-xs text-muted-foreground mt-0.5">{t('sc.intro')}</p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div>
          <Label htmlFor="sc-from">{t('sc.from')}</Label>
          <Input id="sc-from" type="date" value={range.from} onChange={e => e.target.value && setRange(r => ({ ...r!, from: e.target.value }))} />
        </div>
        <div>
          <Label htmlFor="sc-to">{t('sc.to')}</Label>
          <Input id="sc-to" type="date" value={range.to} onChange={e => e.target.value && setRange(r => ({ ...r!, to: e.target.value }))} />
        </div>
        <div>
          <Label htmlFor="sc-team">{t('sc.team')}</Label>
          <select id="sc-team" value={team} onChange={e => setTeam(e.target.value)}
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
            <option value="">{t('sc.allTeams')}</option>
            {teams.map(d => <option key={d} value={d}>{d}</option>)}
          </select>
        </div>
        <div>
          <Label htmlFor="sc-person">{t('sc.person')}</Label>
          <select id="sc-person" value={person} onChange={e => setPerson(e.target.value)}
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
            <option value="">{t('sc.all')}</option>
            {[...employees].sort((a, b) => a.name.localeCompare(b.name)).map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select>
        </div>
      </div>

      {!validRange && <p className="text-xs text-destructive" role="alert">{t('sc.badRange')}</p>}
      {failed && <p className="text-xs text-destructive" role="alert">{t('sc.loadFailed')}</p>}
      {loading && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}

      {validRange && data && !loading && (rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('sc.empty')}</p>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2" data-testid="summary">
            <div className="rounded-xl border border-border/60 p-3 col-span-2 sm:col-span-1">
              <p className="text-[11px] text-muted-foreground">{t('sc.rate')}</p>
              <p className="text-xl font-semibold">{sum.onTimeRate === null ? '—' : `${sum.onTimeRate}%`}</p>
              <p className="text-[11px] text-muted-foreground">
                {sum.onTimeRate === null ? t('sc.noRate') : t('sc.rateOf', { n: sum.by.onTime, total: sum.resolved })}
              </p>
            </div>
            {SUMMARY.map(s => (
              <div key={s} className="rounded-xl border border-border/60 p-3" data-testid={`count-${s}`}>
                <p className="text-[11px] text-muted-foreground leading-tight">{t(`sc.s.${s}`)}</p>
                <p className="text-xl font-semibold">{sum.by[s]}</p>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-muted-foreground">{t('sc.graceNote', { m: data.grace })} {t('sc.notCounted')}</p>

          {/* computer */}
          <div className="hidden md:block overflow-x-auto rounded-xl border border-border/60">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-muted/40 text-left text-xs">
                  <th className="px-3 py-2 font-semibold">{t('sh.date')}</th>
                  <th className="px-3 py-2 font-semibold">{t('sc.person')}</th>
                  <th className="px-3 py-2 font-semibold">{t('sc.shift')}</th>
                  <th className="px-3 py-2 font-semibold">{t('sc.in')}</th>
                  <th className="px-3 py-2 font-semibold">{t('sc.out')}</th>
                  <th className="px-3 py-2 font-semibold">{t('sc.state')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.shift.id} className="border-t border-border/60" data-testid="compliance-row">
                    <td className="px-3 py-2 whitespace-nowrap">{formatDate(r.shift.date)}</td>
                    <td className="px-3 py-2">{names.get(r.shift.employeeId)?.name}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{shiftLabel(r.shift, nextDay)}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{r.clockIn ? formatTime(r.clockIn) : '—'}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{r.clockOut ? formatTime(r.clockOut) : '—'}</td>
                    <td className="px-3 py-2">
                      {badge(r.state)}
                      {detail(r) && <span className="block text-[11px] text-muted-foreground mt-0.5">{detail(r)}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* phone */}
          <ul className="md:hidden space-y-2">
            {rows.map(r => (
              <li key={r.shift.id} className="rounded-xl border border-border/60 p-3 text-sm space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-medium">{names.get(r.shift.employeeId)?.name}</p>
                  {badge(r.state)}
                </div>
                <p className="text-xs text-muted-foreground">{formatDate(r.shift.date)} · {shiftLabel(r.shift, nextDay)}</p>
                <p className="text-xs">
                  {t('sc.in')}: {r.clockIn ? formatTime(r.clockIn) : '—'} · {t('sc.out')}: {r.clockOut ? formatTime(r.clockOut) : '—'}
                </p>
                {detail(r) && <p className="text-[11px] text-muted-foreground">{detail(r)}</p>}
              </li>
            ))}
          </ul>
        </>
      ))}
    </div>
  );
}
