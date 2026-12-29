import React, { useState, useEffect, useCallback } from 'react';
import { getEmployees, getLeaveRequests, updateLeaveRequest, addEmployee, updateEmployee, getDepartments } from '@/lib/store';
import { Employee, LeaveRequest, Department, isDirectorRole, roleLabel, waitsForActivation } from '@/types/workforce';
import { getToday, formatDate } from '@/lib/calculations';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import AdminCorrections from '@/components/AdminCorrections';
import BillingBanner from '@/components/BillingBanner';
import OrgStructure from '@/components/OrgStructure';
import CompanyOverview from '@/components/CompanyOverview';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import ContractDialog from '@/components/ContractDialog';
import PayrollPanel from '@/components/PayrollPanel';
import CompanyCalendar from '@/components/CompanyCalendar';
import ShiftSchedule from '@/components/ShiftSchedule';
import ShiftCompliance from '@/components/ShiftCompliance';
import { Users, DollarSign, Download, PlusCircle, Edit, FileText, Clock, CheckCircle2, XCircle, AlertCircle, Loader2 } from 'lucide-react';
import { useT } from '@/i18n';
import { leaveCategoryName, roleName } from '@/i18n/labels';
import { errorText } from '@/i18n/errors';
import { CONTACT_EMAIL } from '@/lib/legal';
import { seatQuote, settleSeat, type SeatQuote } from '@/lib/billing';
import { formatMoney } from '@/lib/payrollRun';
import { PRICE } from '@/lib/pricing';

interface Props { currentEmployee?: Employee; onEmployeeChange?: () => void; }

export default function AdminDashboard({ currentEmployee, onEmployeeChange }: Props) {
  const t = useT();
  const isDirector = isDirectorRole(currentEmployee?.role);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [contractFor, setContractFor] = useState<Employee | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [pending, setPending] = useState<LeaveRequest[]>([]);
  const [loading, setLoading] = useState(true);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [emps, leaveRequests, depts] = await Promise.all([getEmployees(), getLeaveRequests(), getDepartments()]);
      setEmployees(emps);
      setDepartments(depts);
      // A manager can only act on their own team (and never on their own request); directors act on everyone.
      const teamIds = new Set(emps.map(e => e.id));
      setPending(leaveRequests.filter(lr => lr.status === 'pending'
        && (isDirector || (teamIds.has(lr.employeeId) && lr.employeeId !== currentEmployee?.id))));
    } finally { setLoading(false); }
  }, [isDirector, currentEmployee?.id]);

  useEffect(() => { loadAll(); }, [loadAll]);

  const [leaveNotes, setLeaveNotes] = useState<Record<string, string>>({});
  const resolveLeave = async (id: string, status: 'approved' | 'rejected') => {
    await updateLeaveRequest(id, { status, resolutionNote: leaveNotes[id] });
    setLeaveNotes(n => { const { [id]: _done, ...rest } = n; return rest; });
    await loadAll();
  };
  const approve = (id: string) => resolveLeave(id, 'approved');
  const reject  = (id: string) => resolveLeave(id, 'rejected');

  if (loading) return (
    <div className="flex items-center justify-center py-32 gap-3 text-muted-foreground">
      <Loader2 className="h-6 w-6 animate-spin" /><span>{t('ad.loading')}</span>
    </div>
  );

  return (
    <div className="space-y-5 sm:space-y-6 rise">

      {/* KPI cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {[
          { icon: Users, color: 'text-primary', bg: 'bg-primary/10', label: t('ad.people'), value: String(employees.length),
            sub: isDirector ? t('ad.directorsManagers', { d: employees.filter(e => isDirectorRole(e.role)).length, m: employees.filter(e => e.role === 'manager').length }) : t('ad.yourTeam') },
          { icon: AlertCircle, color: 'text-foreground', bg: 'bg-secondary/40', label: t('ad.pendingLeave'), value: String(pending.length), sub: pending.length ? t('ad.waiting') : t('ad.allClear') },
        ].map(({ icon: Icon, color, bg, label, value, sub }) => (
          <div key={label} className="stat-card">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">{label}</p>
                <p className="display-num text-5xl font-semibold text-foreground mt-2 leading-none">{value}</p>
                <p className="text-xs text-muted-foreground mt-1">{sub}</p>
              </div>
              <div className={`h-11 w-11 rounded-2xl ${bg} flex items-center justify-center shrink-0`}>
                <Icon className={`h-5 w-5 ${color}`} />
              </div>
            </div>
          </div>
        ))}
      </div>

      {isDirector && <BillingBanner key={employees.length} />}

      {isDirector && <CompanyCalendar />}

      {isDirector && <OrgStructure employees={employees} departments={departments} onChange={async () => { await loadAll(); onEmployeeChange?.(); }} />}

      {!isDirector && <CompanyOverview teamIds={employees.map(e => e.id)} departments={departments} />}

      <AdminCorrections employees={employees} onResolved={loadAll} showAudit={isDirector} />

      {/* Pending leave approvals */}
      {pending.length > 0 && (
        <div className="stat-card border-secondary/50 bg-accent/50">
          <div className="flex items-center gap-2 mb-4">
            <AlertCircle className="h-5 w-5 text-warning" />
            <h3 className="text-base font-semibold text-foreground">{t('ad.pendingTitle')}</h3>
            <span className="ml-auto text-xs font-semibold bg-secondary/25 text-foreground border border-secondary/50 rounded-full px-2.5 py-0.5">
              {t('ac.pending', { n: pending.length })}
            </span>
          </div>
          <div className="space-y-2">
            {pending.map(lr => {
              const emp = employees.find(e => e.id === lr.employeeId);
              return (
                <div key={lr.id} className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between bg-card border border-secondary/40 rounded-xl p-3.5 gap-3">
                  <div className="min-w-0 sm:basis-full lg:basis-auto">
                    <p className="text-sm font-semibold text-foreground">{emp?.name}</p>
                    <div className="flex flex-wrap items-center gap-x-2 mt-0.5 text-xs text-muted-foreground">
                      <span className="font-medium">{leaveCategoryName(lr.category)}</span>
                      <span>·</span><span>{lr.hours}h</span>
                      <span>·</span><span>{formatDate(lr.startDate)}</span>
                      {lr.unpaidHours > 0 && <span className="text-destructive font-medium">{t('lh.unpaid', { hours: lr.unpaidHours })}</span>}
                    </div>
                  </div>
                  <Input className="h-9 text-xs sm:flex-1 sm:min-w-[14rem]" maxLength={500}
                    placeholder={t('ac.notePh')} aria-label={t('ac.notePh')}
                    value={leaveNotes[lr.id] ?? ''} onChange={e => setLeaveNotes(n => ({ ...n, [lr.id]: e.target.value }))} />
                  <div className="flex gap-2 sm:shrink-0">
                    <Button size="sm" onClick={() => approve(lr.id)}
                      className="h-9 flex-1 sm:flex-none gap-1.5 bg-success hover:bg-success/90 text-success-foreground">
                      <CheckCircle2 className="h-3.5 w-3.5" /> {t('ac.approve')}
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => reject(lr.id)}
                      className="h-9 flex-1 sm:flex-none gap-1.5 border-destructive/30 text-destructive hover:bg-destructive/10">
                      <XCircle className="h-3.5 w-3.5" /> {t('ac.reject')}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <ShiftSchedule employees={employees} currentEmployee={currentEmployee} isDirector={isDirector} />

      <ShiftCompliance employees={employees} />

      <PayrollPanel employees={employees} currentEmployee={currentEmployee} isDirector={isDirector}
        onOpenContract={setContractFor} reloadKey={reloadKey} />

      {/* Employee contracts */}
      <div className="stat-card">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h3 className="text-base font-semibold text-foreground flex items-center gap-2">
              <Users className="h-4 w-4 text-primary" /> {t('ad.people')}
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">{t('ad.members', { n: employees.length })}</p>
          </div>
          <AddEmployeeDialog currentEmployee={currentEmployee} departments={departments} onAdd={async (created) => { await loadAll(); onEmployeeChange?.(); if (created) setContractFor(created); }} />
        </div>
        <div className="overflow-x-auto rounded-xl border border-border/60">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                {[t('co.name'), t('co.department'), t('ad.hired'), t('co.role'), ''].map((h, i) => (
                  <TableHead key={i} className="font-semibold text-xs">{h}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {employees.map(emp => (
                <TableRow key={emp.id} className="hover:bg-muted/30">
                  <TableCell>
                    <div><p className="text-sm font-medium">{emp.name}{waitsForActivation(emp) && <span className="ml-2 rounded-full bg-warning/15 px-2 py-0.5 text-[11px] font-medium text-warning">{t('seat.waiting', { date: formatDate(emp.activeFrom!) })}</span>}</p><p className="text-xs text-muted-foreground">{emp.email}</p>{emp.personalEmail && <p className="text-[11px] text-muted-foreground/80">{t('ad.personal', { email: emp.personalEmail })}</p>}</div>
                  </TableCell>
                  <TableCell className="text-sm">{departments.find(d => d.id === emp.departmentId)?.name ?? emp.department}</TableCell>
                  <TableCell className="text-sm text-muted-foreground">{formatDate(emp.hireDate)}</TableCell>
                  <TableCell>
                    <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${isDirectorRole(emp.role) ? 'bg-secondary/25 text-foreground' : emp.role === 'manager' ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'}`}>
                      {roleLabel(emp.role)}
                    </span>
                  </TableCell>
                  <TableCell>
                    {(isDirector || emp.id !== currentEmployee?.id) && (
                      <div className="flex items-center gap-1">
                        <Button size="sm" variant="ghost" className="h-7 px-2 text-xs gap-1" title={t('ad.contractTip')} onClick={() => setContractFor(emp)}>
                          <FileText className="h-3.5 w-3.5" /> {t('ad.contract')}
                        </Button>
                        <EditEmployeeDialog employee={emp} isDirector={isDirector} onSave={async () => { await loadAll(); onEmployeeChange?.(); }} />
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>

      <ContractDialog employee={contractFor} canEdit={!!contractFor && (isDirector || contractFor.id !== currentEmployee?.id)}
        onClose={() => setContractFor(null)} onSaved={() => { setReloadKey(k => k + 1); onEmployeeChange?.(); }} />
    </div>
  );
}

function AddEmployeeDialog({ onAdd, currentEmployee, departments }: { onAdd: (created?: Employee) => void; currentEmployee?: Employee; departments: Department[] }) {
  const t = useT();
  const isDirector = isDirectorRole(currentEmployee?.role);
  // a manager can only place new people in the departments they head
  const allowed = isDirector ? departments : departments.filter(d => d.managerEmployeeId === currentEmployee?.id);
  const [deptId, setDeptId] = useState('');
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [f, setF] = useState({ name:'', email:'', personalEmail:'', department:'', hireDate:'' });
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) => setF(prev => ({ ...prev, [k]: e.target.value }));

  // card plans: nobody is active without a paid seat. Without a free seat, ask: activate on the next renewal, or pay now
  const [quote, setQuote] = useState<Extract<SeatQuote, { applies: true }> | null>(null);
  const [payNow, setPayNow] = useState(false);
  const [notice, setNotice] = useState<{ text: string; created: Employee } | null>(null);

  const reset = () => {
    setDeptId(''); setQuote(null); setPayNow(false); setNotice(null); setErr(null);
    setF({ name:'', email:'', personalEmail:'', department:'', hireDate:'' });
  };
  const finish = (created: Employee) => { setOpen(false); reset(); onAdd(created); };

  const create = async (activeFrom?: string) => addEmployee({
    name: f.name, email: f.email, personalEmail: f.personalEmail.trim() || undefined, role: 'employee',
    // pay, vacation and PTO now live in the contract (opened right after saving)
    hourlyRate: 0, vacationAccrualRate: 0, paidPtoLimitHours: 0,
    hireDate: f.hireDate || getToday(),
    department: allowed.find(d => d.id === deptId)?.name ?? f.department,
    departmentId: deptId || undefined,
    activeFrom,
  });

  const fail = (e: unknown) => {
    const msg = String((e as { message?: string })?.message ?? '');
    setErr(msg.includes('billing:') ? t('ad.planLimit', { email: CONTACT_EMAIL }) : errorText(e, 'ad.addFailed'));
  };

  const ask = (q: Extract<SeatQuote, { applies: true }>) => { setQuote(q); setPayNow(!q.activateOn && q.canPayNow); };

  const submit = async () => {
    setSaving(true); setErr(null);
    try {
      const q = await seatQuote();
      if (q.applies && q.freeSeats <= 0) { ask(q); return; }
      finish(await create());
    } catch (e) {
      // someone took the last free seat meanwhile
      if (String((e as { message?: string })?.message ?? '').includes('seats:')) {
        const q = await seatQuote();
        if (q.applies) { ask({ ...q, freeSeats: 0 }); return; }
      }
      fail(e);
    } finally { setSaving(false); }
  };

  const confirmSeat = async () => {
    if (!quote) return;
    setSaving(true); setErr(null);
    // the person is created waiting; the server then charges and activates, or leaves it for the renewal
    const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    let created: Employee;
    try { created = await create(quote.activateOn ?? tomorrow); } catch (e) { fail(e); setSaving(false); return; }
    const code = await settleSeat(created.id, payNow ? 'now' : 'renewal');
    setSaving(false);
    if (!payNow) { finish(created); return; }
    if (!code) { finish({ ...created, activeFrom: undefined }); return; }
    const vars = { name: created.name, date: formatDate(quote.activateOn ?? tomorrow), email: CONTACT_EMAIL };
    setNotice({ created, text: code === 'charge_failed' ? t('seat.err.charge_failed', vars)
      : code === 'charged_not_activated' ? t('seat.err.charged_not_activated', vars) : t('seat.err.generic', vars) });
  };

  const yearly = quote?.cycle === 'year';
  const seatAmount = quote ? formatMoney(quote.amount ?? PRICE.seat, quote.currency) : '';
  const nowLabel = yearly && quote?.amount == null ? t('seat.nowYear') : t('seat.now', { amount: seatAmount });

  return (
    <Dialog open={open} onOpenChange={o => { if (!o && notice) { finish(notice.created); return; } if (!o) reset(); setOpen(o); }}>
      <DialogTrigger asChild>
        <Button size="sm" className="gap-2 h-8 text-xs"><PlusCircle className="h-3.5 w-3.5" /> {t('ad.add')}</Button>
      </DialogTrigger>
      <DialogContent>
        {notice ? (<>
          <DialogHeader><DialogTitle>{t('seat.title', { name: notice.created.name })}</DialogTitle></DialogHeader>
          <p role="alert" className="text-sm text-destructive">{notice.text}</p>
          <Button className="w-full" onClick={() => finish(notice.created)}>{t('seat.done')}</Button>
        </>) : quote ? (<>
          <DialogHeader><DialogTitle>{t('seat.title', { name: f.name })}</DialogTitle></DialogHeader>
          <div className="space-y-3 pt-1">
            <p className="text-sm text-muted-foreground">
              {t('seat.full', { paid: quote.seatsPaid })} {quote.activateOn && t('seat.renews', { date: formatDate(quote.activateOn) })}
            </p>
            <div role="radiogroup" className="space-y-2">
              {quote.activateOn && (
              <label className={`flex gap-3 rounded-lg border p-3 cursor-pointer ${!payNow ? 'border-primary bg-primary/5' : 'border-border'}`}>
                <input type="radio" name="seat" className="mt-1" checked={!payNow} onChange={() => setPayNow(false)} />
                <span><span className="block text-sm font-medium">{t('seat.later', { date: formatDate(quote.activateOn) })}</span>
                  <span className="block text-xs text-muted-foreground">{t('seat.laterNote')}</span></span>
              </label>
              )}
              {quote.canPayNow ? (
                <label className={`flex gap-3 rounded-lg border p-3 cursor-pointer ${payNow ? 'border-primary bg-primary/5' : 'border-border'}`}>
                  <input type="radio" name="seat" className="mt-1" checked={payNow} onChange={() => setPayNow(true)} />
                  <span><span className="block text-sm font-medium">{nowLabel}</span>
                    <span className="block text-xs text-warning">{t(yearly ? 'seat.nowYearNote' : 'seat.nowNote')}</span></span>
                </label>
              ) : <p className="text-xs text-muted-foreground">{t('seat.directorOnly')}</p>}
            </div>
            {err && <p className="text-sm text-destructive">{err}</p>}
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => { setQuote(null); setErr(null); }} disabled={saving}>{t('seat.back')}</Button>
              <Button className="flex-1" onClick={confirmSeat} disabled={saving || (!payNow && !quote.activateOn)}>
                {saving && <Loader2 className="h-4 w-4 animate-spin mr-2" />} {payNow ? nowLabel : t('seat.confirm')}
              </Button>
            </div>
          </div>
        </>) : (<>
        <DialogHeader><DialogTitle>{t('ad.addTitle')}</DialogTitle></DialogHeader>
        <div className="space-y-3 pt-1">
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2"><Label>{t('ad.fullName')}</Label><Input value={f.name} onChange={set('name')} placeholder={t('ad.namePh')} /></div>
            <div className="col-span-2"><Label>{t('ad.corpEmail')}</Label><Input value={f.email} onChange={set('email')} placeholder={t('ad.emailPh')} /></div>
            <div className="col-span-2"><Label>{t('ad.personalEmail')}</Label><Input type="email" value={f.personalEmail} onChange={set('personalEmail')} placeholder="maria.personal@gmail.com" /></div>
            <div>
              <Label>{t('co.department')}</Label>
              {departments.length > 0 ? (
                <Select value={deptId} onValueChange={setDeptId}>
                  <SelectTrigger><SelectValue placeholder={t('ad.select')} /></SelectTrigger>
                  <SelectContent>{allowed.map(d => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}</SelectContent>
                </Select>
              ) : (
                <Input value={f.department} onChange={set('department')} placeholder={t('ad.deptPh')} />
              )}
            </div>
            <div><Label>{t('ad.hired')}</Label><Input type="date" value={f.hireDate} onChange={set('hireDate')} /></div>
          </div>
          {err && <p className="text-sm text-destructive">{err}</p>}
          <Button className="w-full" onClick={submit} disabled={!f.name || !f.email || saving || (departments.length > 0 && !deptId)}>
            {saving && <Loader2 className="h-4 w-4 animate-spin mr-2" />} {t('ad.addSubmit')}
          </Button>
        </div>
        </>)}
      </DialogContent>
    </Dialog>
  );
}

function EditEmployeeDialog({ employee, onSave, isDirector }: { employee: Employee; onSave: () => void; isDirector: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [f, setF] = useState({
    hourlyRate: String(employee.hourlyRate), paidPtoLimitHours: String(employee.paidPtoLimitHours),
    vacationAccrualRate: String(employee.vacationAccrualRate), department: employee.department,
    email: employee.email, personalEmail: employee.personalEmail ?? '',
  });
  const currentRole: 'director' | 'manager' | 'employee' = isDirectorRole(employee.role) ? 'director' : employee.role;
  const [role, setRole] = useState<'director' | 'manager' | 'employee'>(currentRole);
  const [err, setErr] = useState<string | null>(null);

  // Bug fix #7: reset form state whenever the dialog opens (or the employee prop
  // changes while open). The dialog wrapper never unmounts on close, so without this
  // reopening it kept showing whatever was last typed (including unsaved edits).
  useEffect(() => {
    if (!open) return;
    setF({
      hourlyRate: String(employee.hourlyRate), paidPtoLimitHours: String(employee.paidPtoLimitHours),
      vacationAccrualRate: String(employee.vacationAccrualRate), department: employee.department,
      email: employee.email, personalEmail: employee.personalEmail ?? '',
    });
    setRole(isDirectorRole(employee.role) ? 'director' : employee.role);
    setErr(null);
  }, [open, employee]);

  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) => setF(prev => ({ ...prev, [k]: e.target.value }));

  const submit = async () => {
    setSaving(true); setErr(null);
    try {
      await updateEmployee(employee.id, {
        ...(isDirector && !employee.departmentId ? { department: f.department } : {}),
        ...(isDirector && f.email.trim() && f.email.trim().toLowerCase() !== employee.email.toLowerCase() ? { email: f.email.trim() } : {}),
        ...(f.personalEmail.trim() !== (employee.personalEmail ?? '') ? { personalEmail: f.personalEmail.trim() } : {}),
        ...(role !== currentRole ? { role } : {}),
      });
      setOpen(false); onSave();
    } catch (e) {
      const m = String((e as { message?: string })?.message ?? '');
      setErr(
        m.includes('at least one director') ? t('err.keepDirector')
        : m.includes('only set the role') ? t('err.managerRole')
        : m.includes('personal_email_format') ? t('ad.personalInvalid')
        : m.includes('duplicate') || m.includes('uniq') ? t('ad.emailInUse')
        : errorText(e, 'ad.saveFailed'));
    } finally { setSaving(false); }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="ghost" className="h-7 w-7 p-0" title={t('ad.editTip')} aria-label={t('ad.editTip')}><Edit className="h-3.5 w-3.5" /></Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>{t('ad.editTitle', { name: employee.name })}</DialogTitle></DialogHeader>
        <div className="space-y-3 pt-1">
          {isDirector && !employee.departmentId && <div><Label>{t('co.department')}</Label><Input value={f.department} onChange={set('department')} /></div>}
          <div>
            <Label>{t('ad.corpEmail')}</Label>
            <Input type="email" value={f.email} onChange={set('email')} disabled={!isDirector} />
            <p className="text-xs text-muted-foreground mt-1">
              {isDirector
                ? (employee.userId ? t('ad.hasLogin') : t('ad.forLogin'))
                : t('ad.onlyDirectorEmail')}
            </p>
          </div>
          <div>
            <Label>{t('ad.personalEmailHr')}</Label>
            <Input type="email" value={f.personalEmail} onChange={set('personalEmail')} placeholder={t('ad.personalPh2')} />
          </div>
          <div>
            <Label>{t('co.role')}</Label>
            <Select value={role} onValueChange={v => setRole(v as typeof role)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {isDirector && <SelectItem value="director">{roleName('director')}</SelectItem>}
                <SelectItem value="manager">{roleName('manager')}</SelectItem>
                <SelectItem value="employee">{roleName('employee')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <p className="text-xs text-muted-foreground">{t('ad.contractNote')}</p>
          {err && <p className="text-sm text-destructive">{err}</p>}
          <Button className="w-full" onClick={submit} disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin mr-2" />} {t('ad.saveChanges')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
