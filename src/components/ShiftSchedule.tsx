import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Employee, LeaveRequest, isDirectorRole } from '@/types/workforce';
import { getLeaveRequests, getOrgSettings } from '@/lib/store';
import {
  Shift, ShiftDraft, TIME_RE, addDays, addShift, approvedLeaveOn, copyPreviousWeek, deleteShift, endsNextDay, findOverlap,
  formatClock, formatDay, getShifts, mondayOf, publishWeek, shiftLabel, shiftMinutes, todayIn, updateShift, weekDays,
} from '@/lib/shifts';
import { formatDate } from '@/lib/calculations';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import ConfirmDeleteDialog from '@/components/ConfirmDeleteDialog';
import { AlertTriangle, CalendarClock, ChevronLeft, ChevronRight, Copy, Loader2, Plus, Send, Trash2 } from 'lucide-react';
import { useT } from '@/i18n';
import { errorText } from '@/i18n/errors';
import { leaveCategoryName } from '@/i18n/labels';

interface Props {
  /** what RLS returns: everybody for a director, the team for a manager */
  employees: Employee[];
  currentEmployee?: Employee;
  isDirector: boolean;
}

type Editing = { employee: Employee; shift?: Shift; date: string };

/**
 * Weekly schedule for directors and managers: people in rows, Monday to Sunday in columns (on a phone, one day at a
 * time). A director schedules everybody; a manager his team but not himself (the database enforces the same).
 */
export default function ShiftSchedule({ employees, currentEmployee, isDirector }: Props) {
  const t = useT();
  const [today, setToday] = useState<string | null>(null);
  const [monday, setMonday] = useState<string | null>(null);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
  const [day, setDay] = useState(0);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);

  // the week starts from today in the company time zone
  useEffect(() => {
    getOrgSettings().then(org => {
      const now = todayIn(org?.timeZone ?? 'UTC');
      setToday(now);
      setMonday(mondayOf(now));
      setDay((new Date(`${now}T00:00:00Z`).getUTCDay() + 6) % 7);
    });
    getLeaveRequests().then(list => setLeaves(list.filter(l => l.status === 'approved'))).catch(() => setLeaves([]));
  }, []);

  const load = useCallback(async () => {
    if (!monday) return;
    // one day on each side: a Sunday night shift reaches Monday, and Monday's can collide with it
    try { setShifts(await getShifts(addDays(monday, -1), addDays(monday, 7))); }
    catch { setMsg({ ok: false, text: t('sh.loadFailed') }); }
  }, [monday, t]);
  useEffect(() => { load(); }, [load]);

  const people = useMemo(() => [...employees].sort((a, b) => a.name.localeCompare(b.name)), [employees]);
  const canSchedule = useCallback((e: Employee) =>
    isDirector || (e.id !== currentEmployee?.id && !isDirectorRole(e.role)), [isDirector, currentEmployee?.id]);

  if (!monday || !today) return null;
  const days = weekDays(monday);
  const inWeek = (s: Shift) => s.date >= monday && s.date <= days[6];
  const drafts = shifts.filter(s => inWeek(s) && !s.publishedAt && people.some(p => p.id === s.employeeId && canSchedule(p))).length;
  const cellShifts = (e: Employee, d: string) => shifts.filter(s => s.employeeId === e.id && s.date === d);
  const canAddOn = (e: Employee, d: string) => canSchedule(e) && (!e.activeFrom || d >= e.activeFrom);

  const run = async (fn: () => Promise<string>) => {
    setBusy(true); setMsg(null);
    try { setMsg({ ok: true, text: await fn() }); await load(); }
    catch (e) { setMsg({ ok: false, text: errorText(e, 'sh.saveFailed') }); }
    finally { setBusy(false); }
  };
  const publish = () => run(async () => {
    const n = await publishWeek(monday);
    return n ? t('sh.published', { n }) : t('sh.nothingToPublish');
  });
  const copy = () => run(async () => {
    const r = await copyPreviousWeek(monday);
    return t('sh.copied', { copied: r.copied, skipped: r.skipped });
  });
  const move = (weeks: number) => { setMsg(null); setMonday(m => addDays(m!, 7 * weeks)); };

  const chip = (s: Shift, e: Employee) => (
    <button key={s.id} type="button" disabled={!canSchedule(e)}
      onClick={() => setEditing({ employee: e, shift: s, date: s.date })}
      aria-label={`${e.name} · ${formatDate(s.date)} · ${shiftLabel(s, t('sh.nextDay'))} · ${s.publishedAt ? t('sh.publishedTag') : t('sh.draft')}`}
      className={`w-full text-left rounded-lg px-2 py-1 text-xs leading-tight border transition-colors disabled:cursor-default ${
        s.publishedAt ? 'bg-primary/10 border-primary/30 text-foreground' : 'border-dashed border-muted-foreground/50 text-muted-foreground bg-muted/30'}`}>
      <span className="font-medium">{formatClock(s.start)} – {formatClock(s.end)}</span>
      {endsNextDay(s.start, s.end) && <span className="block text-[10px]">{t('sh.nextDay')}</span>}
      {!s.publishedAt && <span className="block text-[10px] uppercase tracking-wide">{t('sh.draft')}</span>}
      {s.note && <span className="block truncate text-[10px]">{s.note}</span>}
    </button>
  );
  const addButton = (e: Employee, d: string) => canAddOn(e, d) && (
    <button type="button" onClick={() => setEditing({ employee: e, date: d })}
      aria-label={t('sh.addFor', { name: e.name, date: formatDate(d) })}
      className="w-full flex items-center justify-center rounded-lg border border-dashed border-border/70 py-0.5 text-muted-foreground/70 hover:text-primary hover:border-primary/50">
      <Plus className="h-3.5 w-3.5" />
    </button>
  );
  const rowNote = (e: Employee) => !canSchedule(e) ? t('sh.ownRow')
    : e.activeFrom && e.activeFrom > today ? t('sh.notActive', { date: formatDate(e.activeFrom) }) : null;

  return (
    <div className="stat-card space-y-4" id="shift-schedule">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold flex items-center gap-2"><CalendarClock className="h-4 w-4 text-primary" /> {t('sh.title')}</h3>
          <p className="text-xs text-muted-foreground mt-0.5">{t('sh.intro')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" className="gap-1.5" onClick={copy} disabled={busy}><Copy className="h-3.5 w-3.5" /> {t('sh.copy')}</Button>
          <Button size="sm" className="gap-1.5" onClick={publish} disabled={busy || drafts === 0}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />} {t('sh.publish', { n: drafts })}
          </Button>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => move(-1)} aria-label={t('sh.prev')}><ChevronLeft className="h-4 w-4" /></Button>
        <p className="text-sm font-medium" data-testid="week-label">{formatDate(monday)} – {formatDate(days[6])}</p>
        <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => move(1)} aria-label={t('sh.next')}><ChevronRight className="h-4 w-4" /></Button>
        {monday !== mondayOf(today) && (
          <Button size="sm" variant="link" className="h-8 px-1" onClick={() => { setMsg(null); setMonday(mondayOf(today)); }}>{t('sh.thisWeek')}</Button>
        )}
      </div>

      {msg && <p className={`text-xs ${msg.ok ? 'text-success' : 'text-destructive'}`} role="status">{msg.text}</p>}
      {people.length === 0 && <p className="text-sm text-muted-foreground">{t('sh.noPeople')}</p>}

      {/* computer: the whole week as a grid */}
      {people.length > 0 && (
        <div className="hidden md:block overflow-x-auto rounded-xl border border-border/60">
          <table className="w-full text-sm" data-testid="week-grid">
            <thead>
              <tr className="bg-muted/40">
                <th className="text-left font-semibold text-xs px-3 py-2 min-w-[9rem]">{t('sh.person')}</th>
                {days.map(d => (
                  <th key={d} className={`text-left font-semibold text-xs px-2 py-2 min-w-[6.5rem] capitalize ${d === today ? 'text-primary' : ''}`}>{formatDay(d)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {people.map(e => (
                <tr key={e.id} className="border-t border-border/60 align-top">
                  <td className="px-3 py-2">
                    <p className="font-medium">{e.name}</p>
                    {rowNote(e) && <p className="text-[11px] text-muted-foreground">{rowNote(e)}</p>}
                  </td>
                  {days.map(d => (
                    <td key={d} className={`px-2 py-2 space-y-1 ${d === today ? 'bg-primary/5' : ''}`}>
                      {cellShifts(e, d).map(s => chip(s, e))}
                      {addButton(e, d)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* phone: one day at a time */}
      {people.length > 0 && (
        <div className="md:hidden space-y-3">
          <div className="grid grid-cols-7 gap-1" role="tablist">
            {days.map((d, i) => (
              <button key={d} type="button" role="tab" aria-selected={day === i} onClick={() => setDay(i)}
                className={`rounded-lg py-1.5 text-[11px] capitalize leading-tight ${day === i ? 'bg-primary text-primary-foreground' : d === today ? 'bg-primary/10' : 'bg-muted/40'}`}>
                {formatDay(d)}
              </button>
            ))}
          </div>
          <div className="space-y-2">
            {people.map(e => {
              const d = days[day];
              const list = cellShifts(e, d);
              return (
                <div key={e.id} className="rounded-xl border border-border/60 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium">{e.name}</p>
                    {rowNote(e) && <p className="text-[11px] text-muted-foreground text-right">{rowNote(e)}</p>}
                  </div>
                  {list.length === 0 && !canAddOn(e, d) && <p className="text-xs text-muted-foreground">{t('sh.none')}</p>}
                  {list.map(s => chip(s, e))}
                  {addButton(e, d)}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <ShiftDialog editing={editing} shifts={shifts} leaves={leaves} onClose={() => setEditing(null)}
        onSaved={async () => { setEditing(null); setMsg(null); await load(); }} />
    </div>
  );
}

function ShiftDialog({ editing, shifts, leaves, onClose, onSaved }: {
  editing: Editing | null; shifts: Shift[]; leaves: LeaveRequest[]; onClose: () => void; onSaved: () => Promise<void>;
}) {
  const t = useT();
  const [form, setForm] = useState({ date: '', start: '08:00', end: '16:00', note: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!editing) return;
    const s = editing.shift;
    setForm({ date: s?.date ?? editing.date, start: s?.start ?? '08:00', end: s?.end ?? '16:00', note: s?.note ?? '' });
    setErr(null); setConfirmDelete(false);
  }, [editing]);

  if (!editing) return null;
  const { employee, shift } = editing;
  const name = employee.name;
  const validTimes = TIME_RE.test(form.start) && TIME_RE.test(form.end);
  const draft: ShiftDraft & { id?: string } = { id: shift?.id, employeeId: employee.id, date: form.date, start: form.start, end: form.end };
  const clash = validTimes && form.date ? findOverlap(draft, shifts) : undefined;
  const leave = form.date ? approvedLeaveOn(employee.id, form.date, leaves) : undefined;
  const published = !!shift?.publishedAt;

  const save = async () => {
    if (!validTimes) { setErr(t('sh.badTime')); return; }
    setBusy(true); setErr(null);
    try {
      if (shift) await updateShift(shift.id, { date: form.date, start: form.start, end: form.end, note: form.note });
      else await addShift({ employeeId: employee.id, date: form.date, start: form.start, end: form.end, note: form.note });
      await onSaved();
    } catch (e) { setErr(errorText(e, 'sh.saveFailed')); }
    finally { setBusy(false); }
  };
  const remove = async () => {
    try { await deleteShift(shift!.id); await onSaved(); }
    catch (e) { setErr(errorText(e, 'sh.saveFailed')); }
  };

  return (
    <>
      <Dialog open={!confirmDelete} onOpenChange={o => { if (!o && !busy) onClose(); }}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{t(shift ? 'sh.editTitle' : 'sh.newTitle', { name })}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div>
              <Label htmlFor="shift-date">{t('sh.date')}</Label>
              <Input id="shift-date" type="date" value={form.date} min={employee.activeFrom}
                onChange={e => setForm(f => ({ ...f, date: e.target.value }))} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="shift-start">{t('sh.start')}</Label>
                <Input id="shift-start" type="time" step={300} value={form.start} onChange={e => setForm(f => ({ ...f, start: e.target.value }))} />
              </div>
              <div>
                <Label htmlFor="shift-end">{t('sh.end')}</Label>
                <Input id="shift-end" type="time" step={300} value={form.end} onChange={e => setForm(f => ({ ...f, end: e.target.value }))} />
              </div>
            </div>
            {validTimes && (
              <p className="text-xs text-muted-foreground">
                {t('sh.duration', { hours: Math.round(shiftMinutes(form.start, form.end) / 6) / 10 })}
                {endsNextDay(form.start, form.end) && form.date && <> · {t('sh.endsNextDay', { date: formatDate(addDays(form.date, 1)) })}</>}
              </p>
            )}
            <div>
              <Label htmlFor="shift-note">{t('sh.note')}</Label>
              <Input id="shift-note" maxLength={300} value={form.note} onChange={e => setForm(f => ({ ...f, note: e.target.value }))} />
            </div>

            {clash && (
              <p className="text-xs text-destructive flex gap-1.5" role="alert">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                {t('sh.overlap', { name, shift: `${formatDate(clash.date)} ${shiftLabel(clash, t('sh.nextDay'))}` })}
              </p>
            )}
            {leave && (
              <p className="text-xs text-warning flex gap-1.5" data-testid="leave-warning">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                {t('sh.onLeave', { name, category: leaveCategoryName(leave.category) })}
              </p>
            )}
            {published && <p className="text-xs text-muted-foreground">{t('sh.willNotify', { name })}</p>}
            {err && <p className="text-xs text-destructive" role="alert">{err}</p>}

            <div className="flex gap-2 pt-1">
              {shift && (
                <Button variant="outline" className="gap-1.5 text-destructive border-destructive/30 hover:bg-destructive/10"
                  onClick={() => setConfirmDelete(true)} disabled={busy}>
                  <Trash2 className="h-3.5 w-3.5" /> {t('common.delete')}
                </Button>
              )}
              <Button variant="outline" className="ml-auto" onClick={onClose} disabled={busy}>{t('common.cancel')}</Button>
              <Button onClick={save} disabled={busy || !!clash || !form.date || !validTimes}>
                {busy && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />}{t('common.save')}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      <ConfirmDeleteDialog
        title={t('sh.deleteTitle')}
        item={confirmDelete && shift ? (
          <span>{name} · {formatDate(shift.date)} · {shiftLabel(shift, t('sh.nextDay'))}
            {published && <span className="block font-normal text-muted-foreground mt-1">{t('sh.deletePublished', { name })}</span>}</span>
        ) : null}
        onConfirm={remove}
        onClose={() => setConfirmDelete(false)} />
    </>
  );
}
