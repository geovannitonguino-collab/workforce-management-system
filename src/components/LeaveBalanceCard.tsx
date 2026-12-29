import React, { useState, useEffect } from 'react';
import { Employee, LeaveBalance } from '@/types/workforce';
import { getLeaveRequests } from '@/lib/store';
import { calculateLeaveBalance } from '@/lib/calculations';
import { Umbrella, Clock, CalendarDays, RotateCcw, Loader2 } from 'lucide-react';
import { Progress } from '@/components/ui/progress';
import { useT } from '@/i18n';

interface Props { employee: Employee; }

export default function LeaveBalanceCard({ employee }: Props) {
  const t = useT();
  const [balance, setBalance] = useState<LeaveBalance | null>(null);
  const year = new Date().getFullYear();

  useEffect(() => {
    (async () => {
      const reqs = await getLeaveRequests(employee.id);
      setBalance(calculateLeaveBalance(employee, reqs, year));
    })();
  }, [employee, year]);

  if (!balance) return (
    <div className="stat-card flex items-center justify-center py-10">
      <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
    </div>
  );

  const ptoPct = balance.totalPaidPtoHours > 0
    ? Math.min(100, (balance.usedPaidPtoHours / balance.totalPaidPtoHours) * 100) : 0;
  const vacPct = balance.accruedVacationDays > 0
    ? Math.min(100, (balance.usedVacationDays / balance.accruedVacationDays) * 100) : 0;

  return (
    <div className="stat-card space-y-5">
      <h3 className="text-lg font-semibold text-foreground flex items-center gap-2">
        <Umbrella className="h-5 w-5 text-primary" /> {t('bal.title', { year })}
      </h3>

      <div className="space-y-4">
        <div>
          <div className="flex justify-between items-center mb-1.5">
            <span className="text-sm font-medium text-foreground flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-secondary" /> {t('bal.paidPto')}
            </span>
            <span className="text-sm text-muted-foreground">
              {t('bal.ptoUsed', { used: balance.usedPaidPtoHours.toFixed(1), total: balance.totalPaidPtoHours })}
            </span>
          </div>
          <Progress value={ptoPct} className="h-2" />
          <div className="flex justify-between mt-1">
            <p className="text-xs text-muted-foreground">
              {t('bal.ptoRemaining', { hours: balance.remainingPaidPtoHours.toFixed(1), days: (balance.remainingPaidPtoHours / 8).toFixed(1) })}
            </p>
            <p className="text-xs text-muted-foreground flex items-center gap-1">
              <RotateCcw className="h-3 w-3" /> {t('bal.resets')}
            </p>
          </div>
        </div>

        <div>
          <div className="flex justify-between items-center mb-1.5">
            <span className="text-sm font-medium text-foreground flex items-center gap-1.5">
              <CalendarDays className="h-3.5 w-3.5 text-secondary" /> {t('bal.vacation')}
            </span>
            <span className="text-sm text-muted-foreground">
              {t('bal.vacUsed', { used: balance.usedVacationDays.toFixed(2), total: balance.accruedVacationDays.toFixed(2) })}
            </span>
          </div>
          <Progress value={vacPct} className="h-2" />
          <div className="flex justify-between mt-1">
            <p className="text-xs text-muted-foreground">{t('bal.vacAvailable', { days: balance.remainingVacationDays.toFixed(2) })}</p>
            <p className="text-xs text-muted-foreground">{t('bal.perMonth')}</p>
          </div>
        </div>

        <div className="p-3 rounded-lg bg-muted/50 space-y-1">
          <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">{t('bal.formula')}</p>
          <p className="text-xs text-muted-foreground">
            {t('bal.vacFormula', { days: balance.accruedVacationDays.toFixed(2) })}
          </p>
          <p className="text-xs text-muted-foreground">{t('bal.ptoFormula')}</p>
        </div>
      </div>
    </div>
  );
}
