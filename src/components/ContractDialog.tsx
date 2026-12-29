import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Employee } from '@/types/workforce';
import {
  ContractDocument, ContractFormValues, ContractRecord, DeductionLine, PayPeriod, Surcharges, Weekday,
} from '@/types/contract';
import { currentLocale, tr, useT, type MessageKey } from '@/i18n';
import { relationshipName, perUnitName } from '@/i18n/labels';
import { formatDate } from '@/lib/calculations';
import {
  addContract, addContractDocument, deleteContractDocument, getContractDocuments, getContractDocumentUrl, getContracts,
  getOrganizationName, getOrgSettings, updateContract,
} from '@/lib/store';
import { buildContractSummaryHtml, printHtml } from '@/lib/printDocs';
import { blankContract } from '@/lib/contractDefaults';
import { weeklyHours } from '@/lib/payrollEngine';
import { getToday } from '@/lib/calculations';
import { AMERICAS_CURRENCIES } from '@/lib/countries';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ChevronDown, ChevronRight, ExternalLink, Loader2, Plus, Printer, Trash2, Upload } from 'lucide-react';

const NEW = '__new__';
const DAY_ORDER: Weekday[] = [1, 2, 3, 4, 5, 6, 0];
/** Weekday name in the interface language (2026-01-04 was a Sunday). */
const dayName = (d: Weekday, style: 'short' | 'long' = 'short') =>
  new Intl.DateTimeFormat(currentLocale(), { weekday: style, timeZone: 'UTC' }).format(new Date(Date.UTC(2026, 0, 4 + d)));
const SURCHARGE_KEYS: (keyof Surcharges)[] = ['night', 'holiday', 'holidayNight', 'otDay', 'otNight', 'otHolidayDay', 'otHolidayNight'];
const surchargeLabel = (k: keyof Surcharges) => tr(`ct.sur.${k}` as MessageKey);
const PERIODS: PayPeriod[] = ['weekly', 'biweekly', 'semimonthly', 'monthly'];
const periodEvery = (p: PayPeriod) => tr(`ct.every.${p}` as MessageKey);
const CONTRACT_TYPE_KEYS: MessageKey[] = ['ct.type.indefinite', 'ct.type.fixed', 'ct.type.service', 'ct.type.project', 'ct.type.partTime', 'ct.type.other'];

/** A number box that allows being empty while typing. Empty means "not set". */
function NumField({ value, onChange, min = 0, max, step = 'any', placeholder, disabled }: {
  value: number | undefined; onChange: (v: number | undefined) => void;
  min?: number; max?: number; step?: string; placeholder?: string; disabled?: boolean;
}) {
  const [text, setText] = useState(value === undefined ? '' : String(value));
  return (
    <Input
      type="number" inputMode="decimal" min={min} max={max} step={step} placeholder={placeholder} disabled={disabled}
      value={text}
      onChange={e => {
        setText(e.target.value);
        const n = parseFloat(e.target.value);
        onChange(e.target.value.trim() === '' || Number.isNaN(n) ? undefined : n);
      }}
    />
  );
}

function toForm(c: ContractRecord): ContractFormValues {
  const { id: _id, employeeId: _e, createdBy: _cb, createdAt: _ca, ...rest } = c;
  return { ...rest };
}

function validate(f: ContractFormValues): string | null {
  if (!f.effectiveFrom) return tr('ct.v.start');
  if (f.endDate && f.endDate < f.effectiveFrom) return tr('ct.v.endBefore');
  if (!(f.amount >= 0)) return tr('ct.v.negative');
  if (!/^[A-Za-z]{3}$/.test(f.currency)) return tr('ct.v.currency');
  for (const d of DAY_ORDER) { const h = f.schedule[d]; if (!(h >= 0 && h <= 24)) return tr('ct.v.dayHours', { day: dayName(d, 'long') }); }
  for (const k of SURCHARGE_KEYS) { const v = f.surcharges[k]; if (!(v >= 0 && v <= 1000)) return tr('ct.v.surcharge', { name: surchargeLabel(k) }); }
  if (f.unpaidDayDivisor <= 0) return tr('ct.v.divisor');
  for (const l of f.deductionLines ?? []) {
    if (!l.name.trim()) return tr('ct.v.lineName');
    if (!(l.value >= 0)) return tr('ct.v.lineNegative', { name: l.name });
    if (l.mode === 'percent' && l.value > 100) return tr('ct.v.lineOver100', { name: l.name });
  }
  return null;
}

const BLANK_LINE: DeductionLine = { name: '', kind: 'deduction', basis: 'gross', mode: 'percent', value: 0 };

/** Rows of company-defined deductions and contributions. Trackly applies exactly what is typed here. */
function DeductionEditor({ lines, onChange, disabled }: { lines: DeductionLine[]; onChange: (l: DeductionLine[]) => void; disabled?: boolean }) {
  const t = useT();
  const update = (i: number, patch: Partial<DeductionLine>) => onChange(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        {t('ct.ded.intro')}
      </p>
      {lines.length === 0 && <p className="text-xs text-muted-foreground">{t('ct.ded.none')}</p>}
      {lines.map((l, i) => (
        <div key={i} className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-end rounded-lg border border-border/60 p-2">
          <div className="col-span-2 sm:col-span-3"><Label className="text-xs">{t('ct.ded.name')}</Label><Input value={l.name} maxLength={60} disabled={disabled} placeholder={t('ct.ded.namePh')} onChange={e => update(i, { name: e.target.value })} /></div>
          <div className="sm:col-span-3">
            <Label className="text-xs">{t('ct.ded.who')}</Label>
            <Select value={l.kind} disabled={disabled} onValueChange={v => update(i, { kind: v as DeductionLine['kind'] })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="deduction">{t('ct.ded.withheld')}</SelectItem><SelectItem value="employer">{t('ct.ded.company')}</SelectItem></SelectContent>
            </Select>
          </div>
          <div className="sm:col-span-2">
            <Label className="text-xs">{t('ct.ded.appliesTo')}</Label>
            <Select value={l.basis} disabled={disabled} onValueChange={v => update(i, { basis: v as DeductionLine['basis'] })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="gross">{t('ct.ded.gross')}</SelectItem><SelectItem value="base">{t('ct.ded.base')}</SelectItem></SelectContent>
            </Select>
          </div>
          <div className="sm:col-span-2">
            <Label className="text-xs">{t('ct.ded.type')}</Label>
            <Select value={l.mode} disabled={disabled} onValueChange={v => update(i, { mode: v as DeductionLine['mode'] })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="percent">{t('ct.ded.percent')}</SelectItem><SelectItem value="fixed">{t('ct.ded.fixed')}</SelectItem></SelectContent>
            </Select>
          </div>
          <div className="sm:col-span-1"><Label className="text-xs">{l.mode === 'percent' ? '%' : t('ct.ded.amount')}</Label><NumField value={l.value} max={l.mode === 'percent' ? 100 : undefined} disabled={disabled} onChange={v => update(i, { value: v ?? 0 })} /></div>
          {!disabled && <Button type="button" size="sm" variant="ghost" className="sm:col-span-1 h-9 w-9 p-0 text-destructive" aria-label={t('ct.ded.remove')} onClick={() => onChange(lines.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button>}
        </div>
      ))}
      {!disabled && lines.length < 20 && (
        <Button type="button" size="sm" variant="outline" className="gap-1" onClick={() => onChange([...lines, { ...BLANK_LINE }])}><Plus className="h-3.5 w-3.5" /> {t('ct.ded.add')}</Button>
      )}
    </div>
  );
}

const MAX_CONTRACT_FILE = 10 * 1024 * 1024;

/** Signed contract PDFs of this person, kept in private storage and opened through a short-lived link. */
function ContractFiles({ employeeId, canEdit }: { employeeId: string; canEdit: boolean }) {
  const t = useT();
  const [docs, setDocs] = useState<ContractDocument[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const fileRef = React.useRef<HTMLInputElement>(null);

  const load = useCallback(async () => setDocs(await getContractDocuments(employeeId)), [employeeId]);
  useEffect(() => { load(); }, [load]);

  const upload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    if (file.type !== 'application/pdf') { setError(t('ct.f.pdfOnly')); e.target.value = ''; return; }
    if (file.size > MAX_CONTRACT_FILE) { setError(t('ct.f.tooBig')); e.target.value = ''; return; }
    setBusy(true);
    try { await addContractDocument(employeeId, file, note); setNote(''); await load(); }
    catch { setError(t('ct.f.uploadFailed')); }
    finally { setBusy(false); if (fileRef.current) fileRef.current.value = ''; }
  };
  const open = async (d: ContractDocument) => {
    setError(null);
    try { window.open(await getContractDocumentUrl(d), '_blank', 'noopener'); } catch { setError(t('ct.f.openFailed')); }
  };
  const remove = async (d: ContractDocument) => {
    if (!window.confirm(t('ct.f.confirmDelete', { name: d.fileName }))) return;
    setBusy(true); setError(null);
    try { await deleteContractDocument(d); await load(); } catch { setError(t('ct.f.deleteFailed')); } finally { setBusy(false); }
  };

  return (
    <section className="space-y-3">
      <h4 className="text-sm font-semibold">{t('ct.f.title')}</h4>
      {docs === null ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
        : docs.length === 0 ? <p className="text-xs text-muted-foreground">{t('ct.f.none')}</p>
        : (
          <div className="space-y-2">
            {docs.map(d => (
              <div key={d.id} className="flex items-center gap-2 rounded-lg border border-border/60 px-3 py-2 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="font-medium truncate">{d.fileName}</p>
                  <p className="text-xs text-muted-foreground">{formatDate(d.uploadedAt.slice(0, 10))}{d.note ? ` · ${d.note}` : ''}</p>
                </div>
                <Button type="button" size="sm" variant="outline" className="h-8 gap-1" onClick={() => open(d)}><ExternalLink className="h-3.5 w-3.5" /> {t('ct.f.open')}</Button>
                {canEdit && <Button type="button" size="sm" variant="ghost" className="h-8 w-8 p-0 text-destructive" aria-label={t('ct.f.delete', { name: d.fileName })} disabled={busy} onClick={() => remove(d)}><Trash2 className="h-4 w-4" /></Button>}
              </div>
            ))}
          </div>
        )}
      {canEdit && (
        <div className="flex flex-wrap items-end gap-2">
          <div className="flex-1 min-w-[12rem]"><Label className="text-xs">{t('ct.f.note')}</Label><Input value={note} maxLength={300} placeholder={t('ct.f.notePh')} onChange={e => setNote(e.target.value)} /></div>
          <input ref={fileRef} type="file" accept="application/pdf" className="hidden" data-testid="contract-file-input" onChange={upload} />
          <Button type="button" variant="outline" className="gap-1" disabled={busy} onClick={() => fileRef.current?.click()}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} {t('ct.f.upload')}
          </Button>
        </div>
      )}
      {error && <p className="text-xs text-destructive">{error}</p>}
      <p className="text-xs text-muted-foreground">{t('ct.f.rules')}</p>
    </section>
  );
}

interface Props {
  employee: Employee | null;
  canEdit: boolean;
  onClose: () => void;
  onSaved?: () => void;
}

/** The contract form: whatever the company writes here is exactly what payroll calculates. Everything is optional except the pay itself. */
export default function ContractDialog({ employee, canEdit, onClose, onSaved }: Props) {
  const t = useT();
  const [versions, setVersions] = useState<ContractRecord[]>([]);
  const [selected, setSelected] = useState<string>(NEW);
  const [form, setForm] = useState<ContractFormValues | null>(null);
  const [defaultCurrency, setDefaultCurrency] = useState('USD');
  const [advanced, setAdvanced] = useState(false);
  const [dedOpen, setDedOpen] = useState(false);
  const [company, setCompany] = useState('');
  const [blocked, setBlocked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [formKey, setFormKey] = useState(0);

  const startNew = useCallback((from?: ContractRecord, currency?: string) => {
    const base = from
      ? { ...toForm(from), effectiveFrom: getToday(), endDate: undefined, note: undefined }
      : { ...blankContract('contractor', getToday(), currency ?? defaultCurrency), tracksTime: true } as ContractFormValues;
    setForm(base);
    setSelected(NEW);
    setAdvanced(base.overtimeEligible || Object.values(base.surcharges).some(v => v > 0));
    setDedOpen((base.deductionLines?.length ?? 0) > 0);
    setFormKey(k => k + 1);
    setError(null); setSaved(false);
  }, [defaultCurrency]);

  useEffect(() => {
    if (!employee) return;
    let alive = true;
    (async () => {
      const [list, org, companyName] = await Promise.all([getContracts(employee.id), getOrgSettings(), getOrganizationName()]);
      if (!alive) return;
      setCompany(companyName ?? '');
      const cur = org?.defaultCurrency || 'USD';
      setDefaultCurrency(cur);
      setVersions(list);
      if (list.length > 0) {
        const today = getToday();
        const current = list.find(v => v.effectiveFrom <= today) ?? list[0];
        setSelected(current.id);
        setForm(toForm(current));
        setAdvanced(current.overtimeEligible || Object.values(current.surcharges).some(v => v > 0));
        setDedOpen((current.deductionLines?.length ?? 0) > 0);
        setFormKey(k => k + 1);
      } else {
        startNew(undefined, cur);
      }
      setError(null); setSaved(false);
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [employee?.id]);

  const pick = (id: string) => {
    if (id === NEW) { startNew(versions.find(v => v.id === selected) ?? versions[0]); return; }
    const v = versions.find(x => x.id === id);
    if (!v) return;
    setSelected(id); setForm(toForm(v));
    setAdvanced(v.overtimeEligible || Object.values(v.surcharges).some(x => x > 0));
    setDedOpen((v.deductionLines?.length ?? 0) > 0);
    setFormKey(k => k + 1); setError(null); setSaved(false);
  };

  const set = <K extends keyof ContractFormValues>(k: K, v: ContractFormValues[K]) => setForm(f => (f ? { ...f, [k]: v } : f));
  const weekly = useMemo(() => (form ? weeklyHours(form) : 0), [form]);

  const save = async () => {
    if (!form || !employee) return;
    const problem = validate(form);
    if (problem) { setError(problem); return; }
    setSaving(true); setError(null); setSaved(false);
    try {
      const rec = selected === NEW ? await addContract(employee.id, form) : await updateContract(selected, form);
      const list = await getContracts(employee.id);
      setVersions(list); setSelected(rec.id); setSaved(true);
      onSaved?.();
    } catch (e) {
      const m = String((e as { message?: string })?.message ?? '');
      setError(
        m.includes('duplicate') || m.includes('employee_id_effective_from') ? t('ct.e.dupDate')
        : m.includes('surcharge') ? t('ct.e.surcharge')
        : m.includes('schedule') ? t('ct.e.schedule')
        : m.includes('violates') || m.includes('check') ? t('ct.e.range')
        : t('ct.e.failed'));
    } finally { setSaving(false); }
  };

  if (!employee) return null;
  const hourly = form?.payType === 'hourly';

  return (
    <Dialog open={!!employee} onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{t('ct.title', { name: employee.name })}</DialogTitle></DialogHeader>

        {!form ? (
          <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
        ) : (
          <div className="space-y-6" key={formKey}>
            {/* version picker */}
            <div className="flex flex-wrap items-center gap-2">
              <Label className="shrink-0">{t('ct.version')}</Label>
              <Select value={selected} onValueChange={pick}>
                <SelectTrigger className="w-72"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {canEdit && <SelectItem value={NEW}>{t('ct.newVersion')}</SelectItem>}
                  {versions.map(v => (
                    <SelectItem key={v.id} value={v.id}>
                      {formatDate(v.effectiveFrom)}{v.endDate ? ` → ${formatDate(v.endDate)}` : ''} · {v.amount} {v.currency} {perUnitName(v.payType, v.payPeriod)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {selected !== NEW && (
                <Button type="button" size="sm" variant="outline" className="h-8 gap-1" onClick={() => {
                  const v = versions.find(x => x.id === selected);
                  if (v) setBlocked(!printHtml(buildContractSummaryHtml({ company, employee, contract: v })));
                }}><Printer className="h-3.5 w-3.5" /> {t('ct.print')}</Button>
              )}
              {blocked && <p className="text-xs text-destructive w-full">{t('pr.blocked')}</p>}
              <p className="text-xs text-muted-foreground">{t('ct.versionsNote')}</p>
            </div>

            {/* pay */}
            <section className="space-y-3">
              <h4 className="text-sm font-semibold">{t('ct.payTitle')}</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label>{t('ct.relationship')}</Label>
                  <Select value={form.relationship} onValueChange={v => set('relationship', v as ContractFormValues['relationship'])} disabled={!canEdit}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="contractor">{relationshipName('contractor')}</SelectItem>
                      <SelectItem value="employee">{relationshipName('employee')}</SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground mt-1">{t('ct.relNote')}</p>
                </div>
                <div>
                  <Label>{t('ct.type')}</Label>
                  <Input list="contract-types" value={form.contractType} disabled={!canEdit} onChange={e => set('contractType', e.target.value)} placeholder={t('ct.typePh')} />
                  <datalist id="contract-types">{CONTRACT_TYPE_KEYS.map(k => <option key={k} value={t(k)} />)}</datalist>
                </div>
                <div>
                  <Label>{t('ct.starts')}</Label>
                  <Input type="date" value={form.effectiveFrom} disabled={!canEdit} onChange={e => set('effectiveFrom', e.target.value)} />
                </div>
                <div>
                  <Label>{t('ct.ends')}</Label>
                  <Input type="date" value={form.endDate ?? ''} disabled={!canEdit} onChange={e => set('endDate', e.target.value || undefined)} />
                </div>
                <div>
                  <Label>{t('ct.payType')}</Label>
                  <Select value={form.payType} onValueChange={v => set('payType', v as ContractFormValues['payType'])} disabled={!canEdit}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="hourly">{t('ct.payHourly')}</SelectItem>
                      <SelectItem value="fixed">{t('ct.payFixed')}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {!hourly && (
                  <div>
                    <Label>{t('ct.paidEvery')}</Label>
                    <Select value={form.payPeriod} onValueChange={v => set('payPeriod', v as PayPeriod)} disabled={!canEdit}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {PERIODS.map(p => <SelectItem key={p} value={p}>{periodEvery(p)}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                )}
                <div>
                  <Label>{hourly ? t('ct.hourlyRate') : t('ct.amountPer', { period: periodEvery(form.payPeriod) })}</Label>
                  <NumField value={form.amount} onChange={v => set('amount', v ?? 0)} disabled={!canEdit} />
                </div>
                <div>
                  <Label>{t('ct.currency')}</Label>
                  <Input list="currencies" value={form.currency} maxLength={3} disabled={!canEdit}
                    onChange={e => set('currency', e.target.value.toUpperCase())} placeholder="USD" />
                  <datalist id="currencies">{AMERICAS_CURRENCIES.map(c => <option key={c} value={c} />)}</datalist>
                </div>
              </div>
            </section>

            {/* hours */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold">{t('ct.hours')}</h4>
                <label className="flex items-center gap-2 text-sm">
                  <span className="text-muted-foreground">{t('ct.clocks')}</span>
                  <Switch checked={form.tracksTime} onCheckedChange={v => set('tracksTime', v)} disabled={!canEdit} />
                </label>
              </div>
              <div className="grid grid-cols-7 gap-2">
                {DAY_ORDER.map(d => (
                  <div key={d}>
                    <Label className="text-xs">{dayName(d)}</Label>
                    <NumField value={form.schedule[d]} max={24} step="0.25" disabled={!canEdit}
                      onChange={v => set('schedule', { ...form.schedule, [d]: v ?? 0 })} />
                  </div>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">{t('ct.weekNote', { hours: weekly })}</p>
              <div className="max-w-xs">
                <Label>{t('ct.maxDaily')}</Label>
                <NumField value={form.maxDailyHours} max={24} disabled={!canEdit} onChange={v => set('maxDailyHours', v)} />
              </div>
            </section>

            {/* time off */}
            <section className="space-y-3">
              <h4 className="text-sm font-semibold">{t('ct.timeOff')}</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label>{t('ct.vacPerMonth')}</Label>
                  <NumField value={form.vacationDaysPerMonth} step="0.001" disabled={!canEdit} onChange={v => set('vacationDaysPerMonth', v ?? 0)} />
                </div>
                <div>
                  <Label>{t('ct.ptoPerYear')}</Label>
                  <NumField value={form.ptoHoursPerYear} disabled={!canEdit} onChange={v => set('ptoHoursPerYear', v ?? 0)} />
                </div>
              </div>
              <p className="text-xs text-muted-foreground">{t('ct.timeOffNote')}</p>
            </section>

            {/* advanced */}
            <section className="space-y-3">
              <button type="button" className="flex items-center gap-1 text-sm font-semibold" onClick={() => setAdvanced(a => !a)}>
                {advanced ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                {t('ct.advanced')}
              </button>
              {advanced && (
                <div className="space-y-4 rounded-lg border border-border/60 p-4">
                  <p className="text-xs text-muted-foreground">
                    {t('ct.advIntro')}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {SURCHARGE_KEYS.map(k => (
                      <div key={k}>
                        <Label>{t('ct.plusPct', { name: surchargeLabel(k) })}</Label>
                        <NumField value={form.surcharges[k]} max={1000} disabled={!canEdit}
                          onChange={v => set('surcharges', { ...form.surcharges, [k]: v ?? 0 })} />
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-3 max-w-md">
                    <div><Label>{t('ct.nightStarts')}</Label><Input type="time" value={form.nightStart} disabled={!canEdit} onChange={e => set('nightStart', e.target.value)} /></div>
                    <div><Label>{t('ct.nightEnds')}</Label><Input type="time" value={form.nightEnd} disabled={!canEdit} onChange={e => set('nightEnd', e.target.value)} /></div>
                  </div>
                  <div>
                    <Label>{t('ct.holidayDays')}</Label>
                    <div className="flex flex-wrap gap-3 pt-1">
                      {DAY_ORDER.map(d => (
                        <label key={d} className="flex items-center gap-1.5 text-sm">
                          <Checkbox
                            checked={form.holidayWeekdays.includes(d)} disabled={!canEdit}
                            onCheckedChange={c => set('holidayWeekdays', c === true ? [...form.holidayWeekdays, d] : form.holidayWeekdays.filter(x => x !== d))}
                          />{dayName(d)}
                        </label>
                      ))}
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">{t('ct.holidayNote')}</p>
                  </div>

                  <div className="space-y-3 border-t border-border/60 pt-3">
                    <label className="flex items-center justify-between text-sm">
                      <span className="font-medium">{t('ct.otEligible')}</span>
                      <Switch checked={form.overtimeEligible} disabled={!canEdit}
                        onCheckedChange={v => { set('overtimeEligible', v); if (v && form.overtimeBasis === 'none') set('overtimeBasis', 'schedule'); }} />
                    </label>
                    {form.overtimeEligible && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <Label>{t('ct.otAfter')}</Label>
                          <Select value={form.overtimeBasis === 'none' ? 'schedule' : form.overtimeBasis} disabled={!canEdit}
                            onValueChange={v => set('overtimeBasis', v as ContractFormValues['overtimeBasis'])}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="schedule">{t('ct.otSchedule')}</SelectItem>
                              <SelectItem value="fixed">{t('ct.otFixed')}</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        {form.overtimeBasis === 'fixed' && (
                          <div><Label>{t('ct.otDaily')}</Label><NumField value={form.overtimeDailyHours} max={24} disabled={!canEdit} onChange={v => set('overtimeDailyHours', v)} /></div>
                        )}
                        <div><Label>{t('ct.otWeekly')}</Label><NumField value={form.overtimeWeeklyHours} max={168} disabled={!canEdit} onChange={v => set('overtimeWeeklyHours', v)} /></div>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 border-t border-border/60 pt-3">
                    {!hourly && (
                      <div>
                        <Label>{t('ct.monthlyHours')}</Label>
                        <NumField value={form.monthlyHoursDivisor} disabled={!canEdit} onChange={v => set('monthlyHoursDivisor', v)} placeholder={t('ct.monthlyHoursPh')} />
                        <p className="text-xs text-muted-foreground mt-1">{t('ct.monthlyHoursNote')}</p>
                      </div>
                    )}
                    <div>
                      <Label>{t('ct.unpaidDivisor')}</Label>
                      <NumField value={form.unpaidDayDivisor} min={1} disabled={!canEdit} onChange={v => set('unpaidDayDivisor', v ?? 30)} />
                    </div>
                  </div>
                </div>
              )}
            </section>

            <section className="space-y-3">
              <button type="button" className="flex items-center gap-1 text-sm font-semibold" onClick={() => setDedOpen(o => !o)}>
                {dedOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                {t('ct.deductions')}
              </button>
              {dedOpen && (
                <div className="rounded-lg border border-border/60 p-4">
                  <DeductionEditor lines={form.deductionLines ?? []} disabled={!canEdit} onChange={l => set('deductionLines', l)} />
                </div>
              )}
            </section>

            <div>
              <Label>{t('ct.note')}</Label>
              <Textarea rows={2} value={form.note ?? ''} disabled={!canEdit} onChange={e => set('note', e.target.value)} placeholder={t('ct.notePh')} />
            </div>

            <ContractFiles employeeId={employee.id} canEdit={canEdit} />

            {error && <p className="text-sm text-destructive">{error}</p>}
            {saved && <p className="text-sm text-success">{t('ct.saved')}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={onClose}>{t('common.close')}</Button>
              {canEdit && (
                <Button onClick={save} disabled={saving}>
                  {saving && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                  {selected === NEW ? t('ct.saveNew') : t('ct.saveChanges')}
                </Button>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
