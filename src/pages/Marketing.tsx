import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { CONTACT_EMAIL, Lang } from '@/lib/legal';
import { requestTrial } from '@/lib/provider';
import { Check, Clock, CalendarDays, FileCheck2, Wallet, ShieldCheck, Smartphone, Loader2, CheckCircle2 } from 'lucide-react';
import geovannixLogo from '@/assets/geovannix-logo.png';

/** Same prices as the Paddle catalog and the Terms (section 6). Yearly = base at 65 USD/month billed once a year; the per-person price does not change. */
const PRICE = { base: 79, baseYearlyPerMonth: 65, seat: 6, trialDays: 14 };
const YEAR_SAVING = (PRICE.base - PRICE.baseYearlyPerMonth) * 12;

type Cycle = 'month' | 'year';

const T = {
  es: {
    nav: { pricing: 'Precios', signIn: 'Iniciar sesión' },
    heroA: 'Horas claras.', heroB: 'Nómina sin sorpresas.',
    heroSub: 'Trackly es el control de horas, permisos y nómina para empresas pequeñas y medianas. Tu equipo marca entrada y salida desde el celular, tú apruebas y sabes cuánto pagar.',
    trial: `Pedir prueba gratis de ${PRICE.trialDays} días`, trialNote: 'Sin tarjeta. Te creamos la cuenta y te ayudamos a cargar a tu equipo.',
    featuresTitle: 'Lo que hace Trackly',
    features: [
      { icon: Smartphone, t: 'Marcación desde el celular', d: 'Entrada, salida, almuerzo y pausas desde cualquier teléfono o computador. Se instala como app, sin tiendas.' },
      { icon: CalendarDays, t: 'Permisos y vacaciones', d: 'Las personas piden permisos y vacaciones, suben su incapacidad médica y ven sus saldos. Tú apruebas o rechazas con un clic.' },
      { icon: Clock, t: 'Correcciones con aprobación', d: 'Si alguien olvidó marcar, pide la corrección. Nada se edita a escondidas: cada cambio queda registrado.' },
      { icon: Wallet, t: 'Estimación de nómina', d: 'Horas, horas extra, ajustes y descuentos por persona y por período. Marca lo pagado y exporta para tu contador.' },
      { icon: FileCheck2, t: 'Equipos y contratos', d: 'Departamentos, gerentes que aprueban a su equipo, feriados de la empresa y los contratos de cada persona en un solo lugar.' },
      { icon: ShieldCheck, t: 'Datos separados y seguros', d: 'Cada empresa ve solo sus datos. Verificación en dos pasos, bitácora de cambios y copias de seguridad.' },
    ],
    pricingTitle: 'Un precio simple',
    pricingSub: 'Pagas por tu empresa y por cada persona del equipo. Mes a mes, o por año con ahorro.',
    monthly: 'Mensual', yearly: 'Anual', save: `Ahorras ${YEAR_SAVING} USD al año`,
    perOrg: 'al mes por empresa', perOrgYear: `al mes por empresa, pagando ${PRICE.baseYearlyPerMonth * 12} USD al año`,
    plus: 'más', perSeat: 'al mes por cada persona', perSeatYear: `al mes por cada persona (${PRICE.seat * 12} USD al año)`,
    includes: ['Todas las funciones, sin planes ni módulos aparte', `${PRICE.trialDays} días de prueba gratis, sin tarjeta`, 'Impuestos incluidos', 'Mensual, o anual con ahorro', 'Cancelas cuando quieras desde la app', 'En español e inglés'],
    calc: '¿Cuántas personas tiene tu equipo?', calcTotal: 'Total al mes', calcTotalYear: 'Total al año', people: 'personas',
    calcYearNote: (perMonth: number) => `Equivale a ${perMonth} USD al mes.`,
    faqTitle: 'Preguntas frecuentes',
    faq: [
      { q: '¿Cómo empiezo?', a: `Llena el formulario de prueba gratis. Te escribimos, creamos la cuenta de tu empresa, tú invitas a tu equipo y tienes ${PRICE.trialDays} días gratis para probar.` },
      { q: '¿Cómo se paga?', a: 'Con tarjeta, mes a mes o por año, desde la misma app. El cobro lo procesa Paddle.com, nuestro revendedor, que emite la factura.' },
      { q: '¿Qué pasa si agrego personas en el plan anual?', a: 'Se cobra en ese momento solo la parte proporcional de lo que falta del año. En el plan mensual, el cambio se refleja en el siguiente cobro.' },
      { q: '¿Puedo cancelar?', a: 'Sí, cuando quieras. Conservas el acceso hasta el final del período pagado (mes o año) y no se vuelve a cobrar. Lo ya cobrado no se reembolsa.' },
      { q: '¿Sirve para la nómina legal?', a: 'Trackly calcula estimaciones con las reglas que configuras. No reemplaza a tu contador ni la nómina electrónica oficial de tu país.' },
      { q: '¿Dónde están mis datos?', a: 'En servidores de Estados Unidos, cifrados en tránsito y separados por empresa. Nunca vendemos datos.' },
    ],
    footer: { terms: 'Términos', privacy: 'Privacidad', refunds: 'Reembolsos', contact: 'Contacto' },
    form: {
      title: 'Pide tu prueba gratis', sub: `${PRICE.trialDays} días con todas las funciones, sin tarjeta. Te escribimos en menos de un día hábil para crear tu cuenta.`,
      name: 'Tu nombre', company: 'Empresa', email: 'Correo de trabajo', team: 'Personas en tu equipo', country: 'País (opcional)', message: '¿Algo que debamos saber? (opcional)',
      send: 'Pedir prueba gratis', sentTitle: '¡Listo! Recibimos tu solicitud.', sentBody: (email: string) => `Te escribiremos a ${email} para crear tu cuenta. Revisa también la carpeta de spam.`,
      busy: 'Hay muchas solicitudes en este momento. Intenta de nuevo en unos minutos.',
      error: `No se pudo enviar. Intenta de nuevo o escríbenos a ${CONTACT_EMAIL}.`,
      invalidEmail: 'Revisa el correo.', privacy: 'Usamos estos datos solo para contactarte sobre Trackly.',
    },
  },
  en: {
    nav: { pricing: 'Pricing', signIn: 'Sign in' },
    heroA: 'Clear hours.', heroB: 'No payroll surprises.',
    heroSub: 'Trackly is time tracking, leave and payroll for small and mid-sized businesses. Your team clocks in and out from their phone, you approve and know what to pay.',
    trial: `Request a ${PRICE.trialDays}-day free trial`, trialNote: 'No card needed. We set up your account and help you add your team.',
    featuresTitle: 'What Trackly does',
    features: [
      { icon: Smartphone, t: 'Clock in from any phone', d: 'Clock in, clock out, lunch and breaks from any phone or computer. It installs like an app, no app store needed.' },
      { icon: CalendarDays, t: 'Leave and vacation', d: 'People request leave and vacation, upload their medical notes and see their balances. You approve or reject in one click.' },
      { icon: Clock, t: 'Corrections with approval', d: 'Forgot to clock in? Ask for a correction. Nothing is edited quietly: every change is logged.' },
      { icon: Wallet, t: 'Payroll estimates', d: 'Hours, overtime, adjustments and deductions per person and per period. Mark what is paid and export for your accountant.' },
      { icon: FileCheck2, t: 'Teams and contracts', d: 'Departments, managers who approve their own team, company holidays and each person\'s contracts in one place.' },
      { icon: ShieldCheck, t: 'Separate, secure data', d: 'Each company sees only its own data. Two-step verification, a change log and backups.' },
    ],
    pricingTitle: 'One simple price',
    pricingSub: 'You pay for your company and for each person on your team. Month to month, or yearly and save.',
    monthly: 'Monthly', yearly: 'Yearly', save: `Save ${YEAR_SAVING} USD a year`,
    perOrg: 'per month per company', perOrgYear: `per month per company, billed ${PRICE.baseYearlyPerMonth * 12} USD yearly`,
    plus: 'plus', perSeat: 'per month per person', perSeatYear: `per month per person (${PRICE.seat * 12} USD a year)`,
    includes: ['Every feature, no tiers or add-ons', `${PRICE.trialDays}-day free trial, no card`, 'Taxes included', 'Monthly, or yearly and save', 'Cancel anytime from the app', 'In English and Spanish'],
    calc: 'How many people are on your team?', calcTotal: 'Total per month', calcTotalYear: 'Total per year', people: 'people',
    calcYearNote: (perMonth: number) => `That is ${perMonth} USD a month.`,
    faqTitle: 'Questions',
    faq: [
      { q: 'How do I start?', a: `Fill in the free trial form. We write back, create your company account, you invite your team and get ${PRICE.trialDays} days free to try it.` },
      { q: 'How do I pay?', a: 'By card, monthly or yearly, from inside the app. Payments are processed by Paddle.com, our reseller, which issues the invoice.' },
      { q: 'What if I add people on the yearly plan?', a: 'You are charged right away for just the prorated part of the year that is left. On the monthly plan, the change shows up in the next charge.' },
      { q: 'Can I cancel?', a: 'Yes, anytime. You keep access until the end of the paid period (month or year) and are not charged again. Amounts already charged are not refunded.' },
      { q: 'Is it legal payroll?', a: 'Trackly calculates estimates from the rules you set. It does not replace your accountant or your country\'s official payroll filing.' },
      { q: 'Where is my data?', a: 'On servers in the United States, encrypted in transit and kept separate per company. We never sell data.' },
    ],
    footer: { terms: 'Terms', privacy: 'Privacy', refunds: 'Refunds', contact: 'Contact' },
    form: {
      title: 'Get your free trial', sub: `${PRICE.trialDays} days with every feature, no card. We write back within one business day to set up your account.`,
      name: 'Your name', company: 'Company', email: 'Work email', team: 'People on your team', country: 'Country (optional)', message: 'Anything we should know? (optional)',
      send: 'Request free trial', sentTitle: 'Done! We got your request.', sentBody: (email: string) => `We will write to ${email} to set up your account. Check your spam folder too.`,
      busy: 'We are getting many requests right now. Please try again in a few minutes.',
      error: `It could not be sent. Try again or email us at ${CONTACT_EMAIL}.`,
      invalidEmail: 'Check the email address.', privacy: 'We only use this to contact you about Trackly.',
    },
  },
};

function useLang() {
  return useState<Lang>(typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('es') ? 'es' : 'en');
}

function Header({ lang, setLang }: { lang: Lang; setLang: (l: Lang) => void }) {
  const t = T[lang];
  return (
    <header className="border-b border-border bg-background/90 backdrop-blur sticky top-0 z-10">
      <div className="container flex h-16 items-center justify-between gap-3">
        <Link to="/" className="flex items-center gap-2 shrink-0">
          <img src={geovannixLogo} alt="Geovannix" className="h-8" />
          <span className="font-serif text-lg font-semibold">Trackly</span>
        </Link>
        <nav className="flex items-center gap-1 sm:gap-2">
          <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex"><Link to="/pricing">{t.nav.pricing}</Link></Button>
          <div className="flex items-center gap-0.5 bg-muted rounded-lg p-0.5">
            <Button size="sm" className="h-7 px-2" variant={lang === 'es' ? 'default' : 'ghost'} onClick={() => setLang('es')}>ES</Button>
            <Button size="sm" className="h-7 px-2" variant={lang === 'en' ? 'default' : 'ghost'} onClick={() => setLang('en')}>EN</Button>
          </div>
          <Button asChild size="sm"><Link to="/login">{t.nav.signIn}</Link></Button>
        </nav>
      </div>
    </header>
  );
}

function PricingBlock({ lang }: { lang: Lang }) {
  const t = T[lang];
  const [people, setPeople] = useState(10);
  const [cycle, setCycle] = useState<Cycle>('year');
  const n = Math.max(1, Math.min(500, Math.round(people) || 1));
  const base = cycle === 'year' ? PRICE.baseYearlyPerMonth : PRICE.base;
  const perMonth = base + PRICE.seat * n;
  return (
    <section id="pricing" className="container max-w-4xl py-16">
      <h2 className="font-serif text-3xl font-semibold text-center">{t.pricingTitle}</h2>
      <p className="text-muted-foreground text-center mt-2">{t.pricingSub}</p>
      <div className="mt-6 flex flex-col items-center gap-2">
        <div role="group" aria-label={`${t.monthly} / ${t.yearly}`} className="flex items-center gap-1 bg-muted rounded-full p-1">
          <Button size="sm" className="rounded-full" variant={cycle === 'month' ? 'default' : 'ghost'} aria-pressed={cycle === 'month'} onClick={() => setCycle('month')}>{t.monthly}</Button>
          <Button size="sm" className="rounded-full" variant={cycle === 'year' ? 'default' : 'ghost'} aria-pressed={cycle === 'year'} onClick={() => setCycle('year')}>{t.yearly}</Button>
        </div>
        <p className={`text-sm font-medium ${cycle === 'year' ? 'text-success' : 'text-muted-foreground'}`}>{t.save}</p>
      </div>
      <div className="mt-8 grid md:grid-cols-2 gap-6">
        <div className="stat-card space-y-4">
          <div>
            <p className="display-num text-5xl font-medium">
              {cycle === 'year' && <span className="text-2xl text-muted-foreground line-through mr-2">{PRICE.base}</span>}
              {base} <span className="text-lg font-sans text-muted-foreground">USD</span>
            </p>
            <p className="text-sm text-muted-foreground">{cycle === 'year' ? t.perOrgYear : t.perOrg}</p>
          </div>
          <p className="text-sm text-muted-foreground">{t.plus}</p>
          <div>
            <p className="display-num text-4xl font-medium">{PRICE.seat} <span className="text-lg font-sans text-muted-foreground">USD</span></p>
            <p className="text-sm text-muted-foreground">{cycle === 'year' ? t.perSeatYear : t.perSeat}</p>
          </div>
          <ul className="space-y-2 pt-2">
            {t.includes.map(i => <li key={i} className="flex gap-2 text-sm"><Check className="h-4 w-4 text-primary shrink-0 mt-0.5" />{i}</li>)}
          </ul>
        </div>
        <div className="stat-card flex flex-col justify-between gap-6">
          <div className="space-y-2">
            <label htmlFor="people" className="text-sm font-medium">{t.calc}</label>
            <Input id="people" type="number" min={1} max={500} value={people} onChange={e => setPeople(Number(e.target.value))} />
          </div>
          <div>
            <p className="text-sm text-muted-foreground">{cycle === 'year' ? t.calcTotalYear : t.calcTotal} · {n} {t.people}</p>
            <p className="display-num text-5xl font-medium" data-testid="total">{cycle === 'year' ? perMonth * 12 : perMonth} <span className="text-lg font-sans text-muted-foreground">USD</span></p>
            <p className="text-xs text-muted-foreground mt-1">
              {cycle === 'year' ? `(${PRICE.baseYearlyPerMonth} + ${n} × ${PRICE.seat}) × 12 · ${t.calcYearNote(perMonth)}` : `${PRICE.base} + ${n} × ${PRICE.seat}`}
            </p>
          </div>
          <Button asChild size="lg"><a href="#trial">{t.trial}</a></Button>
        </div>
      </div>
    </section>
  );
}

function TrialForm({ lang }: { lang: Lang }) {
  const t = T[lang].form;
  const [f, setF] = useState({ name: '', company: '', email: '', team: '10', country: '', message: '', website: '' });
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF(p => ({ ...p, [k]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email.trim())) { setError(t.invalidEmail); return; }
    // bots fill the hidden "website" field: show success and send nothing
    if (f.website) { setState('sent'); return; }
    setState('sending');
    const r = await requestTrial({
      name: f.name.trim(), company: f.company.trim(), email: f.email.trim(),
      teamSize: Math.max(1, Math.min(10000, Math.round(Number(f.team)) || 1)),
      country: f.country.trim() || undefined, message: f.message.trim() || undefined, lang,
    });
    if (r === 'sent') { setState('sent'); return; }
    setState('idle');
    setError(r === 'busy' ? t.busy : t.error);
  };

  return (
    <section id="trial" className="container max-w-2xl py-16 scroll-mt-20">
      <div className="stat-card">
        {state === 'sent' ? (
          <div className="text-center space-y-3 py-6" role="status">
            <CheckCircle2 className="h-10 w-10 text-success mx-auto" />
            <h2 className="font-serif text-2xl font-semibold">{t.sentTitle}</h2>
            <p className="text-sm text-muted-foreground">{t.sentBody(f.email.trim())}</p>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4" noValidate>
            <div>
              <h2 className="font-serif text-2xl font-semibold">{t.title}</h2>
              <p className="text-sm text-muted-foreground mt-1">{t.sub}</p>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5"><Label htmlFor="tr-name">{t.name}</Label><Input id="tr-name" required maxLength={100} autoComplete="name" value={f.name} onChange={set('name')} /></div>
              <div className="space-y-1.5"><Label htmlFor="tr-company">{t.company}</Label><Input id="tr-company" required maxLength={120} autoComplete="organization" value={f.company} onChange={set('company')} /></div>
              <div className="space-y-1.5"><Label htmlFor="tr-email">{t.email}</Label><Input id="tr-email" type="email" required maxLength={200} autoComplete="email" value={f.email} onChange={set('email')} /></div>
              <div className="space-y-1.5"><Label htmlFor="tr-team">{t.team}</Label><Input id="tr-team" type="number" min={1} max={10000} required value={f.team} onChange={set('team')} /></div>
              <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="tr-country">{t.country}</Label><Input id="tr-country" maxLength={60} autoComplete="country-name" value={f.country} onChange={set('country')} /></div>
              <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="tr-message">{t.message}</Label><Textarea id="tr-message" maxLength={1000} rows={3} value={f.message} onChange={set('message')} /></div>
            </div>
            <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" value={f.website} onChange={set('website')} />
            {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
            <Button type="submit" size="lg" className="w-full" disabled={state === 'sending' || !f.name.trim() || !f.company.trim() || !f.email.trim() || !f.team}>
              {state === 'sending' ? <Loader2 className="h-4 w-4 animate-spin" /> : t.send}
            </Button>
            <p className="text-xs text-muted-foreground text-center">{t.privacy} <Link className="underline" to="/privacy">{T[lang].footer.privacy}</Link></p>
          </form>
        )}
      </div>
    </section>
  );
}

function Faq({ lang }: { lang: Lang }) {
  const t = T[lang];
  return (
    <section className="container max-w-3xl py-16">
      <h2 className="font-serif text-3xl font-semibold text-center">{t.faqTitle}</h2>
      <div className="mt-8 divide-y divide-border">
        {t.faq.map(f => (
          <div key={f.q} className="py-4">
            <h3 className="font-semibold">{f.q}</h3>
            <p className="text-sm text-muted-foreground mt-1 leading-relaxed">{f.a}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

function Footer({ lang }: { lang: Lang }) {
  const t = T[lang].footer;
  return (
    <footer className="border-t border-border">
      <div className="container py-8 flex flex-col sm:flex-row gap-4 items-center justify-between text-sm text-muted-foreground">
        <p>Trackly · by Geovannix</p>
        <nav className="flex flex-wrap gap-4">
          <Link className="hover:underline" to="/terms">{t.terms}</Link>
          <Link className="hover:underline" to="/privacy">{t.privacy}</Link>
          <Link className="hover:underline" to="/refunds">{t.refunds}</Link>
          <a className="hover:underline" href="#trial">{t.contact}</a>
        </nav>
      </div>
    </footer>
  );
}

export function Landing() {
  const [lang, setLang] = useLang();
  const t = T[lang];
  return (
    <div className="min-h-dvh bg-background">
      <Header lang={lang} setLang={setLang} />
      <main>
        <section className="relative overflow-hidden bg-primary text-primary-foreground">
          <svg aria-hidden className="absolute inset-0 h-full w-full opacity-[0.18]" viewBox="0 0 800 500" preserveAspectRatio="xMidYMid slice">
            <defs><pattern id="ledger-l" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M0 40H40M40 0V40" stroke="currentColor" strokeWidth=".5" fill="none" /></pattern></defs>
            <rect width="800" height="500" fill="url(#ledger-l)" />
            <circle cx="660" cy="120" r="140" fill="none" stroke="hsl(36 94% 56%)" strokeWidth="1.2" />
            <circle cx="660" cy="120" r="90" fill="none" stroke="hsl(36 94% 56%)" strokeWidth=".8" />
            <path d="M0 420C140 360 260 470 420 390S640 330 800 350" fill="none" stroke="hsl(36 94% 56%)" strokeWidth="1.6" />
          </svg>
          <div className="container relative py-20 md:py-28 max-w-3xl">
            <h1 className="display-num text-5xl md:text-6xl leading-[1.02] font-medium rise">{t.heroA}<br /><span className="text-secondary">{t.heroB}</span></h1>
            <p className="mt-6 text-lg text-primary-foreground/80 leading-relaxed max-w-2xl">{t.heroSub}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild size="lg" variant="secondary"><a href="#trial">{t.trial}</a></Button>
              <Button asChild size="lg" variant="outline" className="bg-transparent text-primary-foreground border-primary-foreground/40 hover:bg-primary-foreground/10 hover:text-primary-foreground"><Link to="/pricing">{t.nav.pricing}</Link></Button>
            </div>
            <p className="mt-3 text-sm text-primary-foreground/65">{t.trialNote}</p>
          </div>
        </section>

        <section className="container py-16">
          <h2 className="font-serif text-3xl font-semibold text-center">{t.featuresTitle}</h2>
          <div className="mt-10 grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {t.features.map(f => (
              <div key={f.t} className="stat-card space-y-2">
                <f.icon className="h-6 w-6 text-primary" />
                <h3 className="font-semibold">{f.t}</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">{f.d}</p>
              </div>
            ))}
          </div>
        </section>

        <div className="bg-muted/40"><PricingBlock lang={lang} /></div>
        <TrialForm lang={lang} />
        <Faq lang={lang} />
      </main>
      <Footer lang={lang} />
    </div>
  );
}

export function Pricing() {
  const [lang, setLang] = useLang();
  return (
    <div className="min-h-dvh bg-background flex flex-col">
      <Header lang={lang} setLang={setLang} />
      <main className="flex-1">
        <PricingBlock lang={lang} />
        <div className="bg-muted/40"><TrialForm lang={lang} /></div>
        <Faq lang={lang} />
      </main>
      <Footer lang={lang} />
    </div>
  );
}
