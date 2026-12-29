import React, { useState, useCallback, useEffect } from 'react';
import { Employee } from '@/types/workforce';
import { formatDate, getToday } from '@/lib/calculations';
import { getContracts } from '@/lib/store';
import ContractDialog from '@/components/ContractDialog';
import { Button } from '@/components/ui/button';
import { ContractRecord } from '@/types/contract';
import { formatMoney } from '@/lib/payrollRun';
import TimeClock from '@/components/TimeClock';
import LeaveBalanceCard from '@/components/LeaveBalanceCard';
import LeaveRequestForm from '@/components/LeaveRequestForm';
import PayrollEstimate from '@/components/PayrollEstimate';
import LeaveHistory from '@/components/LeaveHistory';
import TimeCorrections from '@/components/TimeCorrections';
import LeaveAnalytics from '@/components/LeaveAnalytics';
import MyShifts from '@/components/MyShifts';
import { User, Briefcase, Mail, CalendarDays } from 'lucide-react';
import { useT } from '@/i18n';
import { perUnitName } from '@/i18n/labels';

interface Props {
  employee: Employee;
  onEmployeeUpdate?: () => void;
}

export default function EmployeeDashboard({ employee: baseEmployee, onEmployeeUpdate }: Props) {
  const t = useT();
  const [refreshKey, setRefreshKey] = useState(0);
  const refresh = useCallback(() => setRefreshKey(k => k + 1), []);
  const [contract, setContract] = useState<ContractRecord | null | undefined>(undefined); // undefined = still loading
  const [showContract, setShowContract] = useState(false);

  // The contract in force today is the single source for pay, vacation and PTO.
  useEffect(() => {
    let alive = true;
    getContracts(baseEmployee.id).then(list => {
      if (!alive) return;
      const today = getToday();
      setContract(list.find(c => c.effectiveFrom <= today) ?? null);
    });
    return () => { alive = false; };
  }, [baseEmployee.id, refreshKey]);

  const employee: Employee = contract
    ? { ...baseEmployee, vacationAccrualRate: contract.vacationDaysPerMonth, paidPtoLimitHours: contract.ptoHoursPerYear }
    : baseEmployee;
  const clocks = contract === undefined || contract === null || contract.tracksTime;

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Profile header */}
      <div className="stat-card flex items-center gap-4">
        <div className="h-14 w-14 rounded-full bg-primary/10 flex items-center justify-center">
          <User className="h-7 w-7 text-primary" />
        </div>
        <div className="flex-1">
          <h2 className="text-xl font-bold text-foreground">{employee.name}</h2>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground mt-0.5">
            <span className="flex items-center gap-1"><Briefcase className="h-3.5 w-3.5" />{employee.department}</span>
            <span className="flex items-center gap-1"><Mail className="h-3.5 w-3.5" />{employee.email}</span>
            <span className="flex items-center gap-1"><CalendarDays className="h-3.5 w-3.5" />{t('emp.hired', { date: formatDate(employee.hireDate) })}</span>
          </div>
        </div>
        {contract && (
          <div className="text-right space-y-1">
            <p className="text-2xl font-bold text-primary">{formatMoney(contract.amount, contract.currency)}</p>
            <p className="text-xs text-muted-foreground">{perUnitName(contract.payType, contract.payPeriod)}</p>
            <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setShowContract(true)}>{t('emp.myContract')}</Button>
          </div>
        )}
      </div>

      {/* Analytics - re-reads on refresh */}
      <LeaveAnalytics key={`analytics-${refreshKey}`} employee={employee} />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="space-y-6">
          <MyShifts employeeId={employee.id} />
          {clocks && <TimeClock employeeId={employee.id} onUpdate={refresh} />}
          <LeaveRequestForm employee={employee} onSubmit={refresh} />
          <TimeCorrections key={`corr-${refreshKey}`} employee={employee} />
        </div>
        <div className="space-y-6">
          <PayrollEstimate key={`payroll-${refreshKey}`} employee={employee} />
          <LeaveBalanceCard key={`balance-${refreshKey}`} employee={employee} />
          <LeaveHistory key={`history-${refreshKey}`} employee={employee} />
        </div>
      </div>
      <ContractDialog employee={showContract ? baseEmployee : null} canEdit={false} onClose={() => setShowContract(false)} />
    </div>
  );
}
