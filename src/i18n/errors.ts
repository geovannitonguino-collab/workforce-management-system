import { tr, type MessageKey } from '@/i18n';

/**
 * The database and Supabase answer in English. This turns the messages a person can run into into the
 * chosen language; anything else becomes the generic message (or the one the caller passes).
 * The stored values and the database are not changed.
 */
const RULES: [RegExp, MessageKey][] = [
  [/invalid login credentials/i, 'auth.err.credentials'],
  [/email not confirmed/i, 'auth.err.notConfirmed'],
  [/password should be|weak.?password|password is too/i, 'auth.err.weakPassword'],
  [/should be different from the old password|same.?password/i, 'auth.err.samePassword'],
  [/rate limit|only request this after|too many requests/i, 'auth.err.rateLimit'],
  [/expired|otp_expired|invalid.*(token|link)/i, 'auth.err.linkExpired'],
  [/failed to fetch|networkerror|network request failed|load failed/i, 'err.network'],
  [/account suspended/i, 'err.suspended'],
  [/manager can only set the role/i, 'err.managerRole'],
  [/percentage deduction cannot be above 100/i, 'err.percentOver100'],
  [/allowed address before enabling/i, 'err.allowedAddressFirst'],
  [/keep at least one director/i, 'err.keepDirector'],
  [/at most 20 deduction/i, 'err.maxDeductions'],
  [/billing: cannot add employees/i, 'err.planLimit'],
  [/^busy$/i, 'err.busy'],
  [/only allowed from the workplace network/i, 'err.clockNetwork'],
  [/company name must have/i, 'err.companyName'],
  [/correction not found or already resolved/i, 'err.correctionGone'],
  [/older than 60 days/i, 'err.correction60'],
  [/currency must be a 3-letter/i, 'err.currency'],
  [/days must be between 1 and 90/i, 'err.days90'],
  [/deduction line/i, 'err.deductionValue'],
  [/director email is not valid/i, 'err.directorEmail'],
  [/director name must have/i, 'err.directorName'],
  [/does not belong to this organization/i, 'err.otherOrg'],
  [/shifts_no_overlap|exclusion constraint/i, 'err.shiftOverlap'],
  [/shifts: person is not active/i, 'err.shiftInactive'],
  [/entry not found, already voided/i, 'err.entryGone'],
  [/invalid ip address/i, 'err.invalidIp'],
  [/invalid email/i, 'err.invalidEmail'],
  [/invalid name/i, 'err.invalidName'],
  [/invalid period/i, 'err.invalidPeriod'],
  [/invalid schedule hours/i, 'err.scheduleHours'],
  [/not linked to an employee/i, 'err.notLinked'],
  [/only a director can change the corporate/i, 'err.directorOnlyEmail'],
  [/only a director can move people/i, 'err.directorOnlyMove'],
  [/only companies on a free trial/i, 'err.trialOnly'],
  [/original entry no longer active/i, 'err.entryInactive'],
  [/surcharge/i, 'err.surcharge'],
  [/already belongs to a person in another company/i, 'err.emailTaken'],
  [/department head must be/i, 'err.deptHead'],
  [/stored in the folder of that person/i, 'err.fileFolder'],
  [/no director waiting for an invitation/i, 'err.noDirectorInvite'],
  [/^too long$/i, 'err.tooLong'],
  [/too many addresses/i, 'err.tooManyIps'],
  [/unknown time zone/i, 'err.timeZone'],
  [/write a reason/i, 'err.writeReason'],
  [/duplicate key|already exists/i, 'err.duplicate'],
  [/not allowed|admin only|permission denied|row-level security/i, 'err.notAllowed'],
  [/not found/i, 'err.notFound'],
];

export function messageOf(e: unknown): string {
  if (!e) return '';
  if (typeof e === 'string') return e;
  if (typeof e === 'object' && 'message' in e) return String((e as { message: unknown }).message ?? '');
  return String(e);
}

/** Translated text for an error, or the fallback when the error is not one we know. */
export function errorText(e: unknown, fallback: MessageKey = 'err.generic'): string {
  const msg = messageOf(e);
  const hit = RULES.find(([re]) => re.test(msg));
  return tr(hit ? hit[1] : fallback);
}
