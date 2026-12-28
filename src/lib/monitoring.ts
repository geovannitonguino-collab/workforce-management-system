/**
 * Browser error reporting (Sentry). Off unless VITE_SENTRY_DSN is set at build time; the SDK is then
 * loaded on demand, so without the variable nothing is downloaded or sent.
 *
 * Privacy: no personal or pay data leaves the browser. No user, no request data, no breadcrumbs
 * (they would carry clicked text, typed values and URLs), and error messages are scrubbed of
 * emails, numbers and quoted text.
 */
import type { ErrorEvent } from '@sentry/react';

const EMAIL = /[^\s@"'<>]+@[^\s@"'<>]+\.[^\s@"'<>]+/g;
const QUOTED = /(["'`])(?:(?!\1).){1,200}\1/g;
const NUMBER = /\d[\d.,:/-]*\d|\d/g;

export function scrubText(text: string): string {
  return text.replace(EMAIL, '[email]').replace(QUOTED, '[text]').replace(NUMBER, '[n]');
}

export function scrubEvent(event: ErrorEvent): ErrorEvent {
  delete event.user;
  delete event.request;
  delete event.extra;
  delete event.contexts?.state;
  event.breadcrumbs = [];
  if (event.message) event.message = scrubText(event.message);
  for (const ex of event.exception?.values ?? []) {
    if (ex.value) ex.value = scrubText(ex.value);
  }
  // keep only the path of the page; query strings and fragments can carry tokens or ids
  if (event.transaction) event.transaction = event.transaction.split(/[?#]/)[0];
  return event;
}

export async function initMonitoring(): Promise<void> {
  const dsn = import.meta.env.VITE_SENTRY_DSN as string | undefined;
  if (!dsn) return;
  try {
    const Sentry = await import('@sentry/react');
    Sentry.init({
      dsn,
      environment: import.meta.env.MODE,
      sendDefaultPii: false,
      tracesSampleRate: 0,
      defaultIntegrations: false,
      integrations: [
        Sentry.globalHandlersIntegration(),
        Sentry.linkedErrorsIntegration(),
        Sentry.dedupeIntegration(),
        Sentry.functionToStringIntegration(),
      ],
      beforeBreadcrumb: () => null,
      beforeSend: scrubEvent,
    });
  } catch {
    // monitoring must never break the app
  }
}
