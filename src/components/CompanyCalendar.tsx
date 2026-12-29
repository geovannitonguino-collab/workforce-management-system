import React, { useCallback, useEffect, useState } from 'react';
import { addHoliday, deleteHoliday, getHolidays, getOrgSettings, setOrgSettings } from '@/lib/store';
import { getShiftGrace, setShiftGrace } from '@/lib/shifts';
import type { Holiday } from '@/lib/store';
import { formatDate } from '@/lib/calculations';
import { AMERICAS_CURRENCIES, findCountry } from '@/lib/countries';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import ConfirmDeleteDialog from '@/components/ConfirmDeleteDialog';
import { CalendarDays, Loader2, Trash2 } from 'lucide-react';
import { useT } from '@/i18n';
import { errorText } from '@/i18n/errors';
import { countryDisplay, countryOptions, countryToStored } from '@/i18n/countries';

const COMMON_ZONES = [
  'America/Bogota', 'America/Mexico_City', 'America/Lima', 'America/Santiago', 'America/Argentina/Buenos_Aires', 'America/Sao_Paulo',
  'America/Montevideo', 'America/Caracas', 'America/Guayaquil', 'America/Panama', 'America/Costa_Rica', 'America/Guatemala',
  'America/Santo_Domingo', 'America/Puerto_Rico', 'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles',
  'America/Toronto', 'America/Vancouver', 'UTC',
];

/** Director-only: company time zone, country, default currency and the list of holiday dates. */
export default function CompanyCalendar() {
  const t = useT();
  const [tz, setTz] = useState('UTC');
  const [country, setCountry] = useState('');
  const [currency, setCurrency] = useState('');
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [date, setDate] = useState('');
  const [name, setName] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [toDelete, setToDelete] = useState<Holiday | null>(null);
  const [grace, setGrace] = useState('10');
  const [graceMsg, setGraceMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    const [org, hs, g] = await Promise.all([getOrgSettings(), getHolidays(), getShiftGrace()]);
    setGrace(String(g));
    if (org) { setTz(org.timeZone); setCountry(countryDisplay(org.country ?? '')); setCurrency(org.defaultCurrency ?? ''); }
    setHolidays(hs);
    setLoaded(true);
  }, []);
  useEffect(() => { load(); }, [load]);

  const saveSettings = async () => {
    setBusy(true); setMsg(null);
    try { await setOrgSettings(tz.trim(), countryToStored(country), currency.trim()); setMsg({ ok: true, text: t('cal.saved') }); }
    catch (e) {
      const m = String((e as { message?: string })?.message ?? '');
      setMsg({ ok: false, text: m.includes('time zone') ? t('cal.badZone') : m.includes('currency') ? t('cal.badCurrency') : errorText(e, 'cal.saveFailed') });
    } finally { setBusy(false); }
  };
  const saveGrace = async () => {
    const n = Number(grace);
    if (!/^\d+$/.test(grace.trim()) || n > 120) { setGraceMsg({ ok: false, text: t('grace.bad') }); return; }
    setBusy(true); setGraceMsg(null);
    try { await setShiftGrace(n); setGraceMsg({ ok: true, text: t('grace.saved') }); }
    catch (e) { setGraceMsg({ ok: false, text: errorText(e, 'grace.failed') }); }
    finally { setBusy(false); }
  };
  const add = async () => {
    if (!date) return;
    setBusy(true); setMsg(null);
    try { await addHoliday(date, name); setDate(''); setName(''); await load(); }
    catch { setMsg({ ok: false, text: t('cal.dupHoliday') }); }
    finally { setBusy(false); }
  };
  const remove = async (h: Holiday) => {
    setBusy(true); setMsg(null);
    try { await deleteHoliday(h.id); await load(); }
    catch { setMsg({ ok: false, text: t('cal.deleteFailed') }); }
    finally { setBusy(false); }
  };

  if (!loaded) return null;
  return (
    <div className="stat-card space-y-4">
      <div className="flex items-center gap-2">
        <CalendarDays className="h-5 w-5 text-primary" />
        <h3 className="text-base font-semibold">{t('cal.title')}</h3>
      </div>
      <p className="text-xs text-muted-foreground">
        {t('cal.intro')}
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <Label>{t('cal.timeZone')}</Label>
          <Input list="tz-list" value={tz} onChange={e => setTz(e.target.value)} />
          <datalist id="tz-list">{COMMON_ZONES.map(z => <option key={z} value={z} />)}</datalist>
        </div>
        <div>
          <Label>{t('cal.country')}</Label>
          <Input list="country-list" value={country} maxLength={60} placeholder={t('cal.countryPh')}
            onChange={e => {
              setCountry(e.target.value);
              const c = findCountry(countryToStored(e.target.value));
              if (c) { setCurrency(c.currency); setTz(c.timeZone); } // pre-fill, still editable
            }} />
          <datalist id="country-list">{countryOptions().map(n => <option key={n} value={n} />)}</datalist>
        </div>
        <div>
          <Label>{t('cal.currency')}</Label>
          <Input list="currency-list" value={currency} maxLength={3} placeholder="USD" onChange={e => setCurrency(e.target.value.toUpperCase())} />
          <datalist id="currency-list">{AMERICAS_CURRENCIES.map(c => <option key={c} value={c} />)}</datalist>
        </div>
      </div>
      <Button size="sm" onClick={saveSettings} disabled={busy}>{busy && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />} {t('cal.saveSettings')}</Button>

      <div className="space-y-2 border-t border-border/60 pt-3">
        <p className="text-sm font-medium">{t('grace.title')}</p>
        <p className="text-xs text-muted-foreground">{t('grace.intro')}</p>
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-40">
            <Label htmlFor="shift-grace" className="text-xs">{t('grace.minutes')}</Label>
            <Input id="shift-grace" className="h-8" inputMode="numeric" value={grace} maxLength={3} onChange={e => setGrace(e.target.value)} />
          </div>
          <Button size="sm" variant="outline" onClick={saveGrace} disabled={busy}>{t('grace.save')}</Button>
        </div>
        {graceMsg && <p className={`text-xs ${graceMsg.ok ? 'text-success' : 'text-destructive'}`} role="status">{graceMsg.text}</p>}
      </div>

      <div className="space-y-2 border-t border-border/60 pt-3">
        <p className="text-sm font-medium">{t('cal.holidays')}</p>
        {holidays.length === 0 && <p className="text-xs text-muted-foreground">{t('cal.noHolidays')}</p>}
        <div className="flex flex-wrap gap-2">
          {holidays.map(h => (
            <span key={h.id} className="inline-flex items-center gap-1.5 rounded-full border bg-muted/40 pl-3 pr-1.5 py-0.5 text-xs">
              {formatDate(h.date)}{h.name ? ` · ${h.name}` : ''}
              <button aria-label={t('cal.remove', { date: h.date })} className="p-1 text-destructive" disabled={busy} onClick={() => setToDelete(h)}><Trash2 className="h-3 w-3" /></button>
            </span>
          ))}
        </div>
        <div className="flex flex-wrap gap-2 items-end">
          <div><Label className="text-xs">{t('cal.date')}</Label><Input type="date" className="h-8" value={date} onChange={e => setDate(e.target.value)} /></div>
          <div><Label className="text-xs">{t('cal.nameOpt')}</Label><Input className="h-8" value={name} maxLength={100} onChange={e => setName(e.target.value)} /></div>
          <Button size="sm" className="h-8" onClick={add} disabled={!date || busy}>{t('cal.addHoliday')}</Button>
        </div>
      </div>
      {msg && <p className={`text-xs ${msg.ok ? 'text-success' : 'text-destructive'}`}>{msg.text}</p>}
      <ConfirmDeleteDialog
        title={t('cal.deleteTitle')}
        item={toDelete && `${formatDate(toDelete.date)}${toDelete.name ? ` · ${toDelete.name}` : ''}`}
        onConfirm={() => remove(toDelete!)}
        onClose={() => setToDelete(null)} />
    </div>
  );
}
