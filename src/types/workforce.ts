import { roleName } from '@/i18n/labels';
export interface Employee {
  id: string;
  name: string;
  email: string; // corporate email = the login; only a director changes it
  personalEmail?: string; // HR contact (emergencies, hiring communications)
  userId?: string; // linked Supabase Auth user
  termsVersion?: string; // last accepted Terms/Privacy version
  /** 'admin' is the legacy name of 'director' (kept so older rows still work) */
  role: 'director' | 'manager' | 'employee' | 'admin';
  hourlyRate: number;
  vacationAccrualRate: number; // fixed at 0.416 days/month
  paidPtoLimitHours: number; // fixed at 40 (5 days × 8h)
  hireDate: string;
  department: string;
  departmentId?: string;
  avatarUrl?: string;
  /** YYYY-MM-DD: the person cannot use the app before this day (waiting for the next monthly charge) */
  activeFrom?: string;
}

export type ClockAction = 'clock_in' | 'start_lunch' | 'end_lunch' | 'start_break' | 'end_break' | 'clock_out';

export interface TimeEntry {
  id: string;
  employeeId: string;
  action: ClockAction;
  timestamp: string;
  date: string;
}

export interface DailyTimeSummary {
  date: string;
  employeeId: string;
  clockIn?: string;
  clockOut?: string;
  totalMinutes: number;
  lunchMinutes: number;
  breakMinutes: number;
  netWorkMinutes: number;
  netWorkHours: number;
}

export type LeaveCategory = 'sick' | 'pto' | 'vacation' | 'personal' | 'family' | 'other';

export interface MedicalProof {
  id: string;
  leaveRequestId: string;
  fileName: string;
  storagePath?: string; // private Storage object path
  fileData?: string; // legacy base64 (pre-Storage rows)
  uploadedAt: string;
}

export interface LeaveRequest {
  id: string;
  employeeId: string;
  category: LeaveCategory;
  startDate: string;
  endDate: string;
  hours: number;
  isPaid: boolean;
  unpaidHours: number;
  status: 'pending' | 'approved' | 'rejected';
  reason: string;
  usesPtoBalance?: boolean;
  medicalProofIds?: string[]; // references to MedicalProof entries
  resolutionNote?: string;    // optional reason written by whoever approved or rejected it
  resolvedAt?: string;
  createdAt: string;
}

export type NotificationLink = 'leave-history' | 'time-corrections' | 'estimated-pay' | 'schedule';

export interface AppNotification {
  id: string;
  type: 'leave.approved' | 'leave.rejected' | 'correction.approved' | 'correction.rejected' | 'payment.paid' | 'payment.unmarked'
    | 'shift.published' | 'shift.changed' | 'shift.canceled';
  title: string;
  body?: string;
  link?: NotificationLink;
  readAt?: string;
  createdAt: string;
}

/** A payroll period marked as paid for one person. No record means "not paid". */
export interface PayrollPayment {
  id: string;
  employeeId: string;
  periodFrom: string;
  periodTo: string;
  currency: string;
  amount: number;   // net calculated when it was marked paid
  paidOn: string;
  note?: string;
  markedAt: string;
}

export interface LeaveBalance {
  employeeId: string;
  year: number;
  totalPaidPtoHours: number; // 40h (5 days)
  usedPaidPtoHours: number;
  remainingPaidPtoHours: number;
  accruedVacationDays: number;
  usedVacationDays: number;
  remainingVacationDays: number;
}

export interface PayrollSummary {
  employeeId: string;
  employeeName: string;
  period: string;
  totalWorkHours: number;
  hourlyRate: number;
  grossPay: number;
  paidLeaveHours: number;
  paidLeaveAmount: number;
  unpaidLeaveHours: number;
  unpaidLeaveDeduction: number;
  netPay: number;
}

export type AppView = 'employee' | 'admin';

export interface ClockStatus {
  isClockedIn: boolean;
  isOnLunch: boolean;
  isOnBreak: boolean;
  currentSessionStart?: string;
  todayEntries: TimeEntry[];
}

export type CorrectionKind = 'add' | 'edit' | 'void';

export interface TimeCorrection {
  id: string;
  employeeId: string;
  kind: CorrectionKind;
  entryId?: string;
  action?: ClockAction;
  requestedTimestamp?: string;
  requestedDate?: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  resolvedAt?: string;
  resolutionNote?: string;
  createdAt: string;
}

export interface AuditEvent {
  id: string;
  actorId?: string;
  event: string;
  entity: string;
  entityId?: string;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface BillingStatus {
  planId: string;
  planName: string;
  status: 'trialing' | 'active' | 'past_due' | 'canceled';
  effective: 'trialing' | 'active' | 'past_due' | 'canceled' | 'expired' | 'suspended';
  trialEndsAt?: string;
  currentPeriodEnd?: string;
  maxEmployees?: number;
  employeeCount: number;
  canAddEmployees: boolean;
}

export interface Department {
  id: string;
  name: string;
  managerEmployeeId?: string;
}

export const isDirectorRole = (r?: Employee['role']) => r === 'director' || r === 'admin';
/** True while the person is waiting for the activation day (dates compared as UTC, like the database). */
export const waitsForActivation = (e?: Pick<Employee, 'activeFrom'>, today = new Date().toISOString().slice(0, 10)) =>
  !!e?.activeFrom && e.activeFrom > today;
/** Role name in the interface language. */
export const roleLabel = (r: Employee['role']) => roleName(r);
