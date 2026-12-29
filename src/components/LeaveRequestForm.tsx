import React, { useState, useEffect, useCallback } from 'react';
import { Employee, LeaveCategory, LeaveRequest, LeaveBalance } from '@/types/workforce';
import { getLeaveRequests, addLeaveRequest, getMedicalProofs } from '@/lib/store';
import { calculateLeaveBalance, calculateLeaveRequestPaidStatus, canRequestVacation, parseLocalDate } from '@/lib/calculations';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import MedicalProofManager from '@/components/MedicalProofManager';
import { CalendarPlus, AlertTriangle, ShieldAlert, Info, Stethoscope, Loader2 } from 'lucide-react';
import { useT } from '@/i18n';
import { formatCurrency } from '@/lib/calculations';

interface Props { employee: Employee; onSubmit?: () => void; }

// Bug fix #5: count Mon-Fri business days between two YYYY-MM-DD dates, inclusive
function countBusinessDays(start: string, end: string): number {
  const s = parseLocalDate(start);
  const e = parseLocalDate(end);
  let count = 0;
  const cur = new Date(s);
  while (cur <= e) {
    const day = cur.getDay();
    if (day !== 0 && day !== 6) count++;
    cur.setDate(cur.getDate() + 1);
  }
  return count;
}

export default function LeaveRequestForm({ employee, onSubmit }: Props) {
  const t = useT();
  const [category, setCategory] = useState<LeaveCategory>('pto');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [hours, setHours] = useState('');
  const [reason, setReason] = useState('');
  const [usesPtoBalance, setUsesPtoBalance] = useState(false);
  // Bug fix #10: fresh draftId per request session
  const [draftId, setDraftId] = useState(() => crypto.randomUUID());
  const [proofsUploaded, setProofsUploaded] = useState(0);
  const [balance, setBalance] = useState<LeaveBalance | null>(null);
  const [saving, setSaving] = useState(false);
  const year = new Date().getFullYear();

  useEffect(() => {
    (async () => {
      const reqs = await getLeaveRequests(employee.id);
      setBalance(calculateLeaveBalance(employee, reqs, year));
    })();
  }, [employee, year]);

  const hoursNum = parseFloat(hours) || 0;
  const requestedDays = hoursNum / 8;

  // Bug fix #2: >= 2 days requires medical proof (not > 2)
  const isSickMultiDay = category === 'sick' && requestedDays >= 2;
  const sickProofRequired = isSickMultiDay && proofsUploaded === 0;

  const vacationError = balance && category === 'vacation' && hoursNum > 0 && !canRequestVacation(balance, requestedDays)
    ? t('lr.vacShort', { days: balance.remainingVacationDays.toFixed(2) }) : null;

  // Bug fix #5: end date cannot be before start date
  const dateError = startDate && endDate && endDate < startDate ? t('lr.dateOrder') : null;

  // Bug fix #5: non-blocking heads-up when hours don't match business days in range
  const businessDays = startDate && endDate && !dateError ? countBusinessDays(startDate, endDate) : 0;
  const expectedHours = businessDays * 8;
  const hoursMismatch = businessDays > 0 && hoursNum > 0 && hoursNum !== expectedHours;

  const preview = balance && hoursNum > 0 && !vacationError
    ? calculateLeaveRequestPaidStatus({ category, hours: hoursNum, usesPtoBalance }, balance) : null;

  const usesPtoOption = category === 'personal' || category === 'family' || category === 'other';
  const otherReasonMissing = category === 'other' && reason.trim().length < 3;
  const canSubmit = startDate && endDate && !dateError && hoursNum > 0 && !vacationError && !sickProofRequired && !otherReasonMissing && !saving && balance;

  // Bug fix #8: memoized so MedicalProofManager's effect (which depends on onUpdate) doesn't re-run every render
  const handleProofUpdate = useCallback(async () => {
    const proofs = await getMedicalProofs(draftId);
    setProofsUploaded(proofs.length);
  }, [draftId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit || !balance) return;
    setSaving(true);
    try {
      const paidStatus = calculateLeaveRequestPaidStatus({ category, hours: hoursNum, usesPtoBalance }, balance);
      await addLeaveRequest({
        id: draftId, employeeId: employee.id, category,
        startDate, endDate, hours: hoursNum,
        isPaid: paidStatus.isPaid, unpaidHours: paidStatus.unpaidHours,
        status: 'pending', reason, usesPtoBalance: usesPtoOption ? usesPtoBalance : undefined,
        createdAt: new Date().toISOString(),
      });
      // Reset form + generate fresh draftId for next request
      setCategory('pto'); setStartDate(''); setEndDate('');
      setHours(''); setReason(''); setUsesPtoBalance(false);
      setProofsUploaded(0);
      setDraftId(crypto.randomUUID()); // Bug fix #10

      // Refresh balance
      const reqs = await getLeaveRequests(employee.id);
      setBalance(calculateLeaveBalance(employee, reqs, year));
      onSubmit?.();
    } finally { setSaving(false); }
  };

  return (
    <div className="stat-card">
      <h3 className="text-lg font-semibold text-foreground flex items-center gap-2 mb-4">
        <CalendarPlus className="h-5 w-5 text-primary" /> {t('lr.title')}
      </h3>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <Label>{t('lr.category')}</Label>
          <Select value={category} onValueChange={v => { setCategory(v as LeaveCategory); setUsesPtoBalance(false); }}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="pto">{t('lr.opt.pto')}</SelectItem>
              <SelectItem value="sick">{t('lr.opt.sick')}</SelectItem>
              <SelectItem value="vacation">{t('lr.opt.vacation')}</SelectItem>
              <SelectItem value="personal">{t('lr.opt.personal')}</SelectItem>
              <SelectItem value="family">{t('lr.opt.family')}</SelectItem>
              <SelectItem value="other">{t('lr.opt.other')}</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {category === 'pto' && balance && (
          <div className="flex items-start gap-2 p-3 rounded-lg bg-accent border border-primary/10">
            <Info className="h-4 w-4 text-primary mt-0.5 shrink-0" />
            <p className="text-sm">
              {t('lr.ptoInfo', { used: balance.usedPaidPtoHours.toFixed(1), left: balance.remainingPaidPtoHours.toFixed(1) })}
            </p>
          </div>
        )}

        {category === 'vacation' && balance && (
          <div className="flex items-start gap-2 p-3 rounded-lg bg-accent border border-primary/10">
            <Info className="h-4 w-4 text-primary mt-0.5 shrink-0" />
            <p className="text-sm">
              {t('lr.vacInfo', { earned: balance.accruedVacationDays.toFixed(2), available: balance.remainingVacationDays.toFixed(2) })}
            </p>
          </div>
        )}

        {usesPtoOption && (
          <div className="flex items-start gap-2 p-3 rounded-lg bg-warning/10 border border-warning/20">
            <ShieldAlert className="h-4 w-4 text-warning mt-0.5 shrink-0" />
            <p className="text-sm">{t('lr.unpaidDefault')}</p>
          </div>
        )}

        {category === 'sick' && (
          <div className="flex items-start gap-2 p-3 rounded-lg bg-accent border border-primary/10">
            <Stethoscope className="h-4 w-4 text-primary mt-0.5 shrink-0" />
            <p className="text-sm">
              {t('lr.sickInfo')}
            </p>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div><Label>{t('lr.start')}</Label><Input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} /></div>
          <div><Label>{t('lr.end')}</Label><Input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} /></div>
        </div>

        {dateError && (
          <div className="flex items-start gap-2 p-3 rounded-lg bg-destructive/10 border border-destructive/20">
            <AlertTriangle className="h-4 w-4 text-destructive mt-0.5 shrink-0" />
            <p className="text-sm text-destructive font-medium">{dateError}</p>
          </div>
        )}

        <div>
          <Label>{t('lr.hours')}</Label>
          <Input type="number" step="0.5" min="0.5" value={hours} onChange={e => setHours(e.target.value)} placeholder={t('lr.hoursPh')} />
          {hoursNum > 0 && <p className="text-xs text-muted-foreground mt-1">{t('lr.days', { days: requestedDays.toFixed(1) })}</p>}
          {hoursMismatch && (
            <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
              <Info className="h-3 w-3 shrink-0" />
              {t('lr.mismatch', { days: businessDays, expected: expectedHours, hours: hoursNum })}
            </p>
          )}
        </div>

        {usesPtoOption && (
          <div className="flex items-center justify-between p-3 rounded-lg bg-muted/50">
            <Label htmlFor="use-pto" className="text-sm cursor-pointer">{t('lr.usePto')}</Label>
            <Switch id="use-pto" checked={usesPtoBalance} onCheckedChange={setUsesPtoBalance} />
          </div>
        )}

        {category === 'sick' && (
          <div className="space-y-2">
            <Label className="flex items-center gap-1.5">
              <Stethoscope className="h-3.5 w-3.5" />
              {t('lr.proof')}
              {isSickMultiDay
                ? <span className="text-destructive font-semibold">{t('lr.proofRequired')}</span>
                : <span className="text-muted-foreground">{t('lr.proofOptional')}</span>}
            </Label>
            <MedicalProofManager leaveRequestId={draftId} onUpdate={handleProofUpdate} />
            {sickProofRequired && (
              <div className="flex items-start gap-2 p-3 rounded-lg bg-destructive/10 border border-destructive/20">
                <AlertTriangle className="h-4 w-4 text-destructive mt-0.5 shrink-0" />
                <p className="text-sm text-destructive font-medium">{t('lr.proofMissing')}</p>
              </div>
            )}
          </div>
        )}

        <div>
          <Label>{t('lr.reason')}{category === 'other' && <span className="text-destructive font-semibold">{t('lr.reasonRequired')}</span>}</Label>
          <Textarea value={reason} onChange={e => setReason(e.target.value)} placeholder={category === 'other' ? t('lr.reasonPhOther') : t('lr.reasonPh')} rows={2} />
        </div>

        {vacationError && (
          <div className="flex items-start gap-2 p-3 rounded-lg bg-destructive/10 border border-destructive/20">
            <AlertTriangle className="h-4 w-4 text-destructive mt-0.5 shrink-0" />
            <p className="text-sm text-destructive font-medium">{vacationError}</p>
          </div>
        )}

        {preview && preview.unpaidHours > 0 && (
          <div className="flex items-start gap-2 p-3 rounded-lg bg-warning/10 border border-warning/20">
            <AlertTriangle className="h-4 w-4 text-warning mt-0.5 shrink-0" />
            <p className="text-sm">
              {t('lr.unpaidPreview', { hours: preview.unpaidHours.toFixed(1), amount: formatCurrency(preview.unpaidHours * employee.hourlyRate) })}
            </p>
          </div>
        )}

        <Button type="submit" className="w-full" disabled={!canSubmit}>
          {saving && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
          {t('lr.submit')}
        </Button>
      </form>
    </div>
  );
}
