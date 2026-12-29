import React, { useCallback, useEffect, useState } from 'react';
import { AppNotification } from '@/types/workforce';
import { getNotifications, markAllNotificationsRead, markNotificationRead } from '@/lib/store';
import { formatDate, formatTime } from '@/lib/calculations';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { AlertTriangle, Bell, CalendarClock, CheckCheck, CheckCircle2, XCircle } from 'lucide-react';
import { useT } from '@/i18n';
import { notificationTitle } from '@/i18n/labels';

const POLL_MS = 30_000;

interface Props { onOpenLink: (link: NonNullable<AppNotification['link']>) => void; }

/** Bell with the signed-in person's own notifications. The database creates them; RLS returns only theirs. */
export default function NotificationBell({ onOpenLink }: Props) {
  const t = useT();
  const [items, setItems] = useState<AppNotification[]>([]);
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => { setItems(await getNotifications()); }, []);

  // refresh on a timer and whenever the window regains focus
  useEffect(() => {
    load();
    const id = window.setInterval(load, POLL_MS);
    const onFocus = () => load();
    window.addEventListener('focus', onFocus);
    return () => { window.clearInterval(id); window.removeEventListener('focus', onFocus); };
  }, [load]);
  useEffect(() => { if (open) load(); }, [open, load]);

  const unread = items.filter(n => !n.readAt).length;

  const markOne = async (n: AppNotification) => {
    if (n.readAt) return;
    setItems(list => list.map(x => (x.id === n.id ? { ...x, readAt: new Date().toISOString() } : x)));
    try { await markNotificationRead(n.id); } catch { await load(); }
  };
  const markAll = async () => {
    const now = new Date().toISOString();
    setItems(list => list.map(x => (x.readAt ? x : { ...x, readAt: now })));
    try { await markAllNotificationsRead(); } catch { await load(); }
  };
  const openItem = async (n: AppNotification) => {
    await markOne(n);
    if (n.link) { setOpen(false); onOpenLink(n.link); }
  };

  const label = unread > 0 ? t('bell.labelUnread', { n: unread }) : t('bell.label');

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm" className="relative" aria-label={label} title={label}>
          <Bell className="h-4 w-4" />
          {unread > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[1.1rem] h-[1.1rem] px-1 rounded-full bg-destructive text-destructive-foreground text-[10px] font-bold leading-[1.1rem] text-center">
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(24rem,calc(100vw-2rem))] p-0">
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-border">
          <p className="text-sm font-semibold">{t('bell.title')}</p>
          <Button variant="ghost" size="sm" className="h-7 text-xs gap-1" disabled={unread === 0} onClick={markAll}>
            <CheckCheck className="h-3.5 w-3.5" /> {t('bell.markAll')}
          </Button>
        </div>
        <div className="max-h-[60vh] overflow-y-auto">
          {items.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center px-4 py-10">{t('bell.empty')}</p>
          ) : items.map(n => {
            const icon = n.type.endsWith('.approved') || n.type === 'payment.paid'
              ? <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0 text-success" />
              : n.type === 'shift.published' || n.type === 'shift.changed'
                ? <CalendarClock className="h-4 w-4 mt-0.5 shrink-0 text-primary" />
              : n.type === 'payment.unmarked' || n.type === 'shift.canceled'
                ? <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0 text-warning" />
                : <XCircle className="h-4 w-4 mt-0.5 shrink-0 text-destructive" />;
            return (
              <div key={n.id} className={`flex gap-3 px-4 py-3 border-b border-border/60 last:border-0 ${n.readAt ? '' : 'bg-accent/40'}`}>
                {icon}
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => openItem(n)}>
                  <p className={`text-sm ${n.readAt ? 'font-medium' : 'font-semibold'}`}>{notificationTitle(n.type) ?? n.title}</p>
                  {n.body && <p className="text-xs text-muted-foreground whitespace-pre-line mt-0.5">{n.body}</p>}
                  <p className="text-[11px] text-muted-foreground mt-1">{formatDate(n.createdAt)} {formatTime(n.createdAt)}</p>
                </button>
                {n.readAt ? (
                  <span className="sr-only">{t('bell.read')}</span>
                ) : (
                  <button type="button" className="h-6 shrink-0 text-[11px] text-primary underline" onClick={() => markOne(n)}
                    aria-label={t('bell.markRead')}>
                    <span className="inline-block h-2 w-2 rounded-full bg-primary mr-1" aria-hidden />{t('bell.read')}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
