import React, { useState, useEffect, lazy, Suspense } from 'react';
import { useLocation } from 'react-router-dom';
import { getEmployees, getOrganizationName } from '@/lib/store';
import { AppView, Employee, NotificationLink, isDirectorRole, waitsForActivation } from '@/types/workforce';
import { formatDate } from '@/lib/calculations';
import { useAuth } from '@/lib/auth';
import Login from '@/pages/Login';
import { Landing } from '@/pages/Marketing';
import { hasStoredSession, landingAuth } from '@/lib/supabase';
import ResetPassword from '@/pages/ResetPassword';
import ChangePasswordDialog from '@/components/ChangePasswordDialog';
import NotificationBell from '@/components/NotificationBell';
import TwoFactorDialog from '@/components/TwoFactorDialog';
import SecondStepScreen from '@/components/SecondStepScreen';
import { needsSecondStep } from '@/lib/mfa';
import { getOrgAccess } from '@/lib/provider';
import TermsGate from '@/components/TermsGate';
import { TERMS_VERSION } from '@/lib/legal';
import { Button } from '@/components/ui/button';
import { User, Loader2, LayoutDashboard, LogOut } from 'lucide-react';
import TracklyLogo from '@/components/TracklyLogo';
import LanguageToggle from '@/components/LanguageToggle';
import { CONTACT_EMAIL } from '@/lib/legal';
import { useT } from '@/i18n';

// the dashboards are most of the code: loaded only once someone signs in, so the public pages stay light
const EmployeeDashboard = lazy(() => import('@/components/EmployeeDashboard'));
const AdminDashboard = lazy(() => import('@/components/AdminDashboard'));
const DashboardLoading = () => <div className="flex justify-center py-20 text-muted-foreground"><Loader2 className="h-6 w-6 animate-spin" /></div>;

export default function Index() {
  const { session, loading: authLoading, recovering, signOut, linkError } = useAuth();
  const { pathname } = useLocation();
  const t = useT();
  const [view, setView] = useState<AppView>('employee');
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [orgName, setOrgName] = useState<string | null>(null);

  const userId = session?.user.id;
  // null while checking; true when the person turned on two-step verification and still has to enter the code
  const [secondStep, setSecondStep] = useState<boolean | null>(null);
  useEffect(() => {
    if (!userId) { setSecondStep(null); return; }
    let alive = true;
    needsSecondStep().then(v => { if (alive) setSecondStep(v); });
    return () => { alive = false; };
  }, [userId]);

  // support can lock a company completely (security or abuse); the database then returns no data at all
  const [locked, setLocked] = useState(false);
  useEffect(() => {
    if (secondStep !== false) { setLocked(false); return; }
    getOrgAccess().then(a => setLocked(a === 'locked'));
  }, [secondStep, userId]);

  useEffect(() => {
    if (!userId) { setEmployees([]); setLoading(false); return; }
    if (secondStep !== false) return;
    setLoading(true);
    setError(false);
    (async () => {
      try {
        setEmployees(await getEmployees());
        setOrgName(await getOrganizationName());
      } catch {
        setError(true);
      } finally {
        setLoading(false);
      }
    })();
  }, [userId, secondStep]);

  // RLS decides what each role receives: an employee gets their own row, a manager their team, a director everyone.
  const currentEmployee = employees.find(e => e.userId === userId);
  const isDirector = isDirectorRole(currentEmployee?.role);
  const canManage = isDirector || currentEmployee?.role === 'manager';

  useEffect(() => {
    if (canManage) setView('admin');
    else setView('employee');
  }, [canManage]);

  // a notification opens the person's own view and scrolls to the related section
  const openLink = (link: NotificationLink) => {
    setView('employee');
    window.setTimeout(() => document.getElementById(link)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150);
  };

  // nobody signed in on this browser: show the landing page at once instead of a blank screen while auth answers
  if (authLoading) return pathname === '/' && !landingAuth.emailLink && !hasStoredSession() ? <Landing /> : null;
  if (recovering && session) return <ResetPassword />;
  // signed-out visitors on the home page see the public landing page; /login and email links go straight to sign-in
  if (!session) return pathname === '/' && !landingAuth.emailLink && !linkError ? <Landing /> : <Login />;
  if (secondStep === null) return null;
  if (secondStep) return <SecondStepScreen onVerified={() => setSecondStep(false)} onSignOut={signOut} />;
  if (locked) {
    return (
      <div className="min-h-dvh flex items-center justify-center p-4">
        <div className="stat-card max-w-md space-y-3 text-sm">
          <div className="flex items-center gap-2">
            <TracklyLogo size={28} />
            <span className="font-serif text-base font-semibold">Trackly</span>
          </div>
          <h1 className="font-serif text-xl font-semibold">{t('shell.lockedTitle')}</h1>
          <p>{t('shell.lockedBody', { email: CONTACT_EMAIL })}</p>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={signOut}>{t('common.signOut')}</Button>
            <LanguageToggle />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="app-header sticky top-0 z-50">
        <div className="container flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-2 min-h-16">
          <div className="flex items-center gap-2">
            <TracklyLogo size={34} label="Trackly" />
            <div className="min-w-0">
              <h1 className="font-serif text-lg font-semibold text-foreground leading-none truncate max-w-[10rem] sm:max-w-none">{orgName ?? 'Trackly'}</h1>
              <p className="text-xs text-muted-foreground hidden sm:block">{t('shell.subtitle')}</p>
            </div>
          </div>

          <div className="flex gap-1 bg-muted/70 border border-border/60 rounded-full p-1 order-3 sm:order-none w-full sm:w-auto justify-center">
            <Button variant={view === 'employee' ? 'default' : 'ghost'} size="sm" onClick={() => setView('employee')}>
              <User className="h-4 w-4" /> {t('shell.viewEmployee')}
            </Button>
            {canManage && (
              <Button variant={view === 'admin' ? 'default' : 'ghost'} size="sm" onClick={() => setView('admin')}>
                <LayoutDashboard className="h-4 w-4" /> {isDirector ? t('shell.viewAdmin') : t('shell.viewTeam')}
              </Button>
            )}
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <span className="text-sm text-muted-foreground hidden sm:inline">{currentEmployee?.name ?? session.user.email}</span>
            <LanguageToggle />
            {currentEmployee && <NotificationBell onOpenLink={openLink} />}
            {currentEmployee && <TwoFactorDialog recommended={isDirector} />}
            <ChangePasswordDialog />
            <Button variant="outline" size="sm" onClick={signOut} aria-label={t('common.signOut')}><LogOut className="h-4 w-4" /><span className="hidden sm:inline"> {t('common.signOut')}</span></Button>
          </div>
        </div>
      </header>

      <main className="container py-4 sm:py-6">
        {loading ? (
          <div className="flex items-center justify-center py-32 gap-3 text-muted-foreground">
            <Loader2 className="h-6 w-6 animate-spin" />
            <span>{t('common.loading')}</span>
          </div>
        ) : error ? (
          <div className="flex items-center justify-center py-32">
            <p className="text-destructive">{t('shell.loadFailed')}</p>
          </div>
        ) : currentEmployee && waitsForActivation(currentEmployee) ? (
          <div className="max-w-md mx-auto stat-card space-y-3 mt-10 text-center">
            <h2 className="text-lg font-semibold">{t('gate.title', { date: formatDate(currentEmployee.activeFrom!) })}</h2>
            <p className="text-sm text-muted-foreground">{t('gate.body')}</p>
            <Button variant="outline" onClick={signOut}>{t('common.signOut')}</Button>
          </div>
        ) : currentEmployee && currentEmployee.termsVersion !== TERMS_VERSION ? (
          <TermsGate
            onAccepted={async () => setEmployees(await getEmployees())}
            onSignOut={signOut}
          />
        ) : view === 'employee' && currentEmployee ? (
          <Suspense fallback={<DashboardLoading />}><EmployeeDashboard employee={currentEmployee} onEmployeeUpdate={async () => setEmployees(await getEmployees())} /></Suspense>
        ) : view === 'admin' ? (
          <Suspense fallback={<DashboardLoading />}><AdminDashboard currentEmployee={currentEmployee} onEmployeeChange={async () => setEmployees(await getEmployees())} /></Suspense>
        ) : (
          <p className="text-muted-foreground text-center py-20">{t('shell.notLinked')}</p>
        )}
      </main>
    </div>
  );
}
