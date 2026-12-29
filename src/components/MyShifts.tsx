import React, { useEffect, useState } from 'react';
import { getOrgSettings } from '@/lib/store';
import { Shift, addDays, formatDay, getShifts, mondayOf, shiftLabel, todayIn } from '@/lib/shifts';
import { CalendarClock } from 'lucide-react';
import { useT } from '@/i18n';

/**
 * The person's own published shifts, this week and next (id="schedule": a shift notice scrolls here).
 * A manager also receives his team's shifts from the database, so only the person's own published ones are kept.
 */
export default function MyShifts({ employeeId }: { employeeId: string }) {
  const t = useT();
  const [state, setState] = useState<{ today: string; monday: string; shifts: Shift[] } | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const org = await getOrgSettings();
      const today = todayIn(org?.timeZone ?? 'UTC');
      const monday = mondayOf(today);
      let shifts: Shift[] = [];
      try { shifts = await getShifts(monday, addDays(monday, 13)); } catch { /* shown as empty */ }
      if (alive) setState({ today, monday, shifts: shifts.filter(s => s.employeeId === employeeId && s.publishedAt) });
    })();
    return () => { alive = false; };
  }, [employeeId]);

  if (!state) return null;
  const { today, monday, shifts } = state;
  const weeks = [
    { label: t('my.thisWeek'), from: monday, to: addDays(monday, 6) },
    { label: t('my.nextWeek'), from: addDays(monday, 7), to: addDays(monday, 13) },
  ];

  return (
    <div className="stat-card space-y-3 scroll-mt-24" id="schedule">
      <div>
        <h3 className="text-base font-semibold flex items-center gap-2"><CalendarClock className="h-4 w-4 text-primary" /> {t('my.title')}</h3>
        <p className="text-xs text-muted-foreground mt-0.5">{t('my.intro')}</p>
      </div>
      {shifts.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('my.empty')}</p>
      ) : weeks.map(w => {
        const list = shifts.filter(s => s.date >= w.from && s.date <= w.to);
        if (list.length === 0) return null;
        return (
          <div key={w.from} className="space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{w.label}</p>
            <ul className="space-y-1.5">
              {list.map(s => (
                <li key={s.id} className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm ${s.date === today ? 'border-primary/40 bg-primary/5' : 'border-border/60'}`}>
                  <span className="capitalize font-medium">{formatDay(s.date)}{s.date === today && <span className="ml-2 text-[11px] font-semibold text-primary normal-case">{t('my.today')}</span>}</span>
                  <span className="text-right">
                    <span className="block whitespace-nowrap">{shiftLabel(s, t('sh.nextDay'))}</span>
                    {s.note && <span className="block text-[11px] text-muted-foreground">{s.note}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
