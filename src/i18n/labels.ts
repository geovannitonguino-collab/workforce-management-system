import { messages } from './messages';
import { tr, type MessageKey } from '@/i18n';

/** Name of a stored value in the current language; unknown values are shown as they are. */
function label(prefix: string, value: string | undefined | null): string {
  if (!value) return '';
  const key = `${prefix}.${value}`;
  return key in messages.en ? tr(key as MessageKey) : value;
}

export const roleName = (r?: string) => label('role', r === 'admin' ? 'director' : r);
export const clockActionName = (a: string) => label('clock', a);
export const leaveCategoryName = (c: string) => label('leave', c);
export const statusName = (s: string) => label('status', s);
export const correctionKindName = (k: string) => label('corr', k);
export const payTypeName = (p: string) => label('payType', p);
export const payPeriodName = (p: string) => label('period', p);
export const perUnitName = (payType: string, period: string) => (payType === 'hourly' ? tr('per.hour') : label('per', period));
export const relationshipName = (r: string) => label('rel', r);
export const overtimeBasisName = (b: string) => label('ot', b);
export const adjustmentKindName = (k: string) => label('adj', k);
export const auditEventName = (e: string) => label('audit', e);
/** Notification title by its type; null when the type is unknown (then the stored title is shown). */
export const notificationTitle = (type: string): string | null => {
  const key = `notif.${type}`;
  return key in messages.en ? tr(key as MessageKey) : null;
};
