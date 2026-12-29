/** Versión vigente. Súbela cuando cambie el texto: todos tendrán que volver a aceptar. */
export const TERMS_VERSION = '2026-12-29.2';
export const CONTACT_EMAIL = 'contacto@geovannix.com';

/**
 * PENDIENTE (lo define Geovannix, no el código): mientras un valor sea null, el texto muestra el marcador
 * [COMPLETAR ...] tal cual. Al completar cualquiera de estos valores, sube TERMS_VERSION para que todos acepten de nuevo.
 */
export const LEGAL_CONFIG: {
  /** Nombre legal completo de la persona natural que presta el servicio bajo el nombre comercial Geovannix. */
  providerName: string | null;
  /** País y jurisdicción de la entidad que presta el servicio, en cada idioma. */
  governingLaw: { es: string | null; en: string | null };
  /** Región donde se alojan los datos (Supabase y Vercel), en cada idioma. */
  hostingRegion: { es: string | null; en: string | null };
} = {
  providerName: 'Geovanni Tonguino',
  governingLaw: { es: 'República de Colombia, ante sus jueces competentes', en: 'the Republic of Colombia, before its competent courts' },
  hostingRegion: {
    es: 'Estados Unidos: la base de datos y los archivos en la región oeste (Oregón) y las funciones del servidor en la región este (Washington D. C.); la página se entrega desde la red global de Vercel',
    en: 'United States: the database and files in the West region (Oregon) and the server functions in the East region (Washington, D.C.); the web page is delivered from Vercel\'s global network',
  },
};

const PROVIDER_ES = `Geovannix, nombre comercial de ${LEGAL_CONFIG.providerName ?? '[COMPLETAR: nombre completo]'}, persona natural domiciliada en Colombia`;
const PROVIDER_EN = `Geovannix, the trade name of ${LEGAL_CONFIG.providerName ?? '[COMPLETE: full name]'}, an individual based in Colombia`;
/** Precio vigente (el mismo configurado en Paddle). */
const PRICE = { base: 79, baseYearly: 780, seat: 6, trialDays: 14, graceDays: 7 };

export type Lang = 'es' | 'en';
export interface LegalSection { title: string; body: string[] }
export interface LegalDoc { title: string; updated: string; intro: string; sections: LegalSection[] }

export const TERMS: Record<Lang, LegalDoc> = {
  es: {
    title: 'Términos de Servicio',
    updated: 'Última actualización: 29 de diciembre de 2026',
    intro: `Estos Términos regulan el uso de Trackly, el servicio de gestión de personal (control de horas, permisos y estimación de nómina) ofrecido por ${PROVIDER_ES} ("nosotros"). Al iniciar sesión y aceptar, tú y la organización a la que perteneces quedan sujetos a ellos.`,
    sections: [
      { title: '1. El servicio', body: [
        'Trackly permite a una organización registrar horas trabajadas, gestionar solicitudes de permiso y vacaciones, corregir registros de tiempo con aprobación y obtener estimaciones de nómina.',
        'El acceso es por invitación. Cada organización es un espacio aislado: sus datos no son visibles para otras organizaciones.',
      ] },
      { title: '2. Cuentas y responsabilidades', body: [
        'Eres responsable de mantener tu contraseña en secreto y de la actividad realizada con tu cuenta. Avísanos de inmediato si sospechas un acceso no autorizado.',
        'El administrador de cada organización decide quién tiene acceso, qué rol tiene y qué datos de sus empleados se cargan, y es responsable de que ese tratamiento sea lícito.',
      ] },
      { title: '3. Uso aceptable', body: [
        'No puedes intentar acceder a datos de otras organizaciones, eludir los controles de seguridad, sobrecargar el servicio, ni usarlo para fines ilícitos.',
        'No puedes registrar horas falsas ni manipular registros. Las correcciones se hacen solo mediante el flujo de solicitud y aprobación, que deja un registro de auditoría.',
      ] },
      { title: '4. Estimaciones de nómina: no son asesoría laboral', body: [
        'Los cálculos de horas, permisos y pagos son estimaciones basadas en las reglas configuradas. No sustituyen la nómina legal ni la asesoría laboral, contable o tributaria.',
        'Las normas laborales cambian entre países (jornada, recargos, prestaciones, vacaciones, retenciones). La organización es la responsable de verificar que los cálculos cumplan la ley que le aplica antes de pagar a nadie.',
      ] },
      { title: '5. Datos de la organización', body: [
        'Los datos que cargas siguen siendo tuyos (de tu organización). Nos autorizas a tratarlos únicamente para prestar el servicio, según la Política de Privacidad.',
        'Puedes pedirnos exportar o eliminar los datos de tu organización escribiendo a ' + CONTACT_EMAIL + '. Algunos registros pueden conservarse por el tiempo que la ley exija.',
      ] },
      { title: '6. Precio, cobro y cancelación', body: [
        `Precio: plan mensual de ${PRICE.base} USD al mes por organización, o plan anual de ${PRICE.baseYearly} USD al año por organización (equivale a ${PRICE.baseYearly / 12} USD al mes); en ambos, ${PRICE.seat} USD al mes por cada persona registrada en la cuenta (${PRICE.seat * 12} USD al año en el plan anual). Los impuestos que correspondan según el país del cliente están incluidos en ese precio. Cada organización nueva tiene ${PRICE.trialDays} días de prueba gratuita, sin tarjeta.`,
        'El cobro es por adelantado, cada mes o cada año según el plan elegido. El plan incluye los cupos que pagas: no puedes tener más personas activas que cupos pagados. Si no te queda un cupo libre al agregar a alguien, eliges si se activa en el siguiente cobro, y hasta entonces no puede usar la app, o de inmediato pagando en ese momento: en el plan mensual, el mes completo de esa persona, sin prorrateo; en el plan anual, la parte proporcional de lo que falta del año. Los cupos pagados que no uses, incluidos los de personas que retires, siguen disponibles hasta la renovación, sin devolución; en la renovación se cobra por las personas que tengas. En el plan anual, si se agregan personas, se cobra en ese momento la parte proporcional de lo que falta del año; si se retiran, no hay devolución y el siguiente cobro anual se hace con el nuevo número.',
        'Nuestro proceso de compra lo realiza nuestro revendedor en línea Paddle.com. Paddle.com es el comerciante registrado (Merchant of Record) de todos nuestros pedidos: emite la factura, cobra los impuestos que correspondan y atiende las consultas sobre el cobro y las devoluciones. Al pagar también aceptas los términos para compradores de Paddle (paddle.com/legal/checkout-buyer-terms). Algunas organizaciones pueden contratar por acuerdo y factura aparte; en ese caso aplican las condiciones de ese acuerdo.',
        'Puedes cancelar en cualquier momento desde "Administrar pago". La cancelación aplica al final del período ya pagado (mes o año): hasta esa fecha conservas el acceso y después no se vuelve a cobrar.',
        `Si un pago falla, tienes ${PRICE.graceDays} días para actualizar la tarjeta. Pasado ese plazo la cuenta queda como plan vencido: las personas siguen registrando horas y pidiendo permisos, pero no se pueden agregar personas nuevas hasta que se pague.`,
        'Si cambiamos el precio, te avisaremos con al menos 30 días de anticipación; el nuevo precio aplica desde el siguiente cobro después de ese aviso.',
        'Reembolsos: consulta la Política de Reembolsos (trackly.geovannix.com/refunds).',
      ] },
      { title: '7. Disponibilidad', body: [
        'Procuramos que el servicio esté disponible, pero no garantizamos que funcione siempre ni sin errores. Puede detenerse por mantenimiento o por fallas de los proveedores que usamos.',
      ] },
      { title: '8. Limitación de responsabilidad', body: [
        'En la medida que la ley lo permita, no somos responsables por daños indirectos, lucro cesante, ni por decisiones de pago o contratación tomadas con base en las estimaciones del servicio.',
        'Nuestra responsabilidad total frente a una organización se limita a lo que haya pagado por el servicio en los 12 meses anteriores al hecho que originó el reclamo.',
      ] },
      { title: '9. Suspensión y terminación', body: [
        'Podemos suspender cuentas que incumplan estos Términos o pongan en riesgo la seguridad. Puedes dejar de usar el servicio en cualquier momento; al terminar, eliminaremos o devolveremos los datos de tu organización conforme a la sección 5.',
      ] },
      { title: '10. Cambios', body: [
        'Podemos actualizar estos Términos. Cuando el cambio sea relevante, tendrás que aceptar la nueva versión para seguir usando el servicio.',
      ] },
      { title: '11. Ley aplicable', body: [
        `Estos Términos se rigen por las leyes de la ${LEGAL_CONFIG.governingLaw.es ?? '[COMPLETAR: país y jurisdicción]'}. Los derechos irrenunciables que tengas como consumidor o titular de datos según la ley de tu país no se ven afectados.`,
      ] },
      { title: '12. Contacto', body: ['Escríbenos a ' + CONTACT_EMAIL + '.'] },
    ],
  },
  en: {
    title: 'Terms of Service',
    updated: 'Last updated: December 29, 2026',
    intro: `These Terms govern the use of Trackly, the workforce management service (time tracking, leave and payroll estimates) provided by ${PROVIDER_EN} ("we"). By signing in and accepting, you and the organization you belong to are bound by them.`,
    sections: [
      { title: '1. The service', body: [
        'Trackly lets an organization record hours worked, manage leave and vacation requests, correct time records through an approval flow and obtain payroll estimates.',
        'Access is by invitation. Each organization is an isolated space: its data is not visible to other organizations.',
      ] },
      { title: '2. Accounts and responsibilities', body: [
        'You are responsible for keeping your password secret and for activity under your account. Tell us immediately if you suspect unauthorized access.',
        'Each organization\'s administrator decides who has access, their role, and which employee data is uploaded, and is responsible for that processing being lawful.',
      ] },
      { title: '3. Acceptable use', body: [
        'You may not try to access other organizations\' data, bypass security controls, overload the service, or use it for unlawful purposes.',
        'You may not record false hours or tamper with records. Corrections are made only through the request-and-approval flow, which leaves an audit trail.',
      ] },
      { title: '4. Payroll estimates are not labor advice', body: [
        'Calculations of hours, leave and pay are estimates based on the configured rules. They do not replace legal payroll or labor, accounting or tax advice.',
        'Labor rules differ across countries (working time, overtime, benefits, vacation, withholdings). The organization is responsible for verifying that calculations comply with the law that applies to it before paying anyone.',
      ] },
      { title: '5. Organization data', body: [
        'The data you upload remains yours (your organization\'s). You authorize us to process it only to provide the service, as described in the Privacy Policy.',
        'You can ask us to export or delete your organization\'s data by writing to ' + CONTACT_EMAIL + '. Some records may be kept for as long as the law requires.',
      ] },
      { title: '6. Pricing, billing and cancellation', body: [
        `Price: monthly plan at ${PRICE.base} USD per month per organization, or yearly plan at ${PRICE.baseYearly} USD per year per organization (the same as ${PRICE.baseYearly / 12} USD a month); on both, ${PRICE.seat} USD per month for each person registered in the account (${PRICE.seat * 12} USD a year on the yearly plan). Any taxes due in the customer's country are included in that price. Each new organization gets a ${PRICE.trialDays}-day free trial, with no card required.`,
        'Billing is in advance, every month or every year depending on the plan chosen. The plan includes the seats you pay for: you cannot have more active people than paid seats. If no seat is free when you add someone, you choose whether they are activated on the next charge, and until then they cannot use the app, or right away by paying at that moment: on the monthly plan, the full month for that person, without proration; on the yearly plan, the prorated part of the year that is left. Paid seats you do not use, including those of people you remove, stay available until the renewal, with no refund; the renewal charges for the people you have. On the yearly plan, people added are charged right away for the prorated part of the year that is left; people removed are not refunded and the next yearly charge uses the new number.',
        'Our order process is conducted by our online reseller Paddle.com. Paddle.com is the Merchant of Record for all our orders: it issues the invoice, collects any applicable taxes and handles billing and refund inquiries. By paying you also accept Paddle\'s buyer terms (paddle.com/legal/checkout-buyer-terms). Some organizations may contract under a separate agreement and invoice; in that case the terms of that agreement apply.',
        'You can cancel at any time from "Manage billing". Cancellation takes effect at the end of the period already paid (month or year): you keep access until then and are not charged again.',
        `If a payment fails, you have ${PRICE.graceDays} days to update your card. After that the account is treated as an expired plan: people can still record hours and request leave, but no new people can be added until payment is made.`,
        'If we change the price, we will notify you at least 30 days in advance; the new price applies from the next charge after that notice.',
        'Refunds: see the Refund Policy (trackly.geovannix.com/refunds).',
      ] },
      { title: '7. Availability', body: [
        'We try to keep the service available, but we do not guarantee it will always work or be free of errors. It may stop for maintenance or because a provider we rely on has an outage.',
      ] },
      { title: '8. Limitation of liability', body: [
        'To the extent permitted by law, we are not liable for indirect damages, lost profits, or for payment or hiring decisions made on the basis of the service\'s estimates.',
        'Our total liability to an organization is limited to the amount it paid for the service in the 12 months before the event giving rise to the claim.',
      ] },
      { title: '9. Suspension and termination', body: [
        'We may suspend accounts that breach these Terms or put security at risk. You may stop using the service at any time; on termination we will delete or return your organization\'s data as described in section 5.',
      ] },
      { title: '10. Changes', body: [
        'We may update these Terms. When a change is material, you will need to accept the new version to keep using the service.',
      ] },
      { title: '11. Governing law', body: [
        `These Terms are governed by the laws of ${LEGAL_CONFIG.governingLaw.en ?? '[COMPLETE: country and jurisdiction]'}. Non-waivable rights you hold as a consumer or data subject under your country's law are unaffected.`,
      ] },
      { title: '12. Contact', body: ['Write to us at ' + CONTACT_EMAIL + '.'] },
    ],
  },
};

export const PRIVACY: Record<Lang, LegalDoc> = {
  es: {
    title: 'Política de Privacidad',
    updated: 'Última actualización: 29 de diciembre de 2026',
    intro: 'Aquí explicamos qué datos guarda Trackly, para qué los usa, con quién los comparte y cómo puedes ejercer tus derechos sobre ellos. Trackly se ofrece en todo el continente americano, así que esta política sigue los principios que tienen en común las leyes de protección de datos de la región y no limita los derechos que te da la ley de tu país.',
    sections: [
      { title: '1. Quién es responsable', body: [
        'Tu empleador (la organización) decide qué datos de su personal se registran y para qué: es el responsable del tratamiento. Geovannix es el encargado del tratamiento: usa esos datos por cuenta de la organización y solo para prestar Trackly.',
        'Geovannix es responsable directo de los datos de cuenta y de seguridad del servicio (inicio de sesión, registros técnicos). Contacto: ' + CONTACT_EMAIL + '.',
      ] },
      { title: '2. Qué datos tratamos', body: [
        'Cuenta y perfil: nombre, correo, cargo o departamento, fecha de ingreso y rol (empleado o administrador).',
        'Datos laborales: registros de entrada y salida, almuerzos y pausas, solicitudes de permiso o vacaciones, tarifa por hora y estimaciones de nómina.',
        'Datos sensibles de salud: constancias médicas (PDF) que el empleado sube para justificar incapacidades. Se almacenan en un espacio privado y solo las ven el propio empleado y el administrador de su organización.',
        'Bitácora de auditoría: quién creó, cambió o aprobó qué y cuándo (por ejemplo, correcciones de tiempo o cambios de rol y tarifa).',
        'Datos técnicos mínimos para el funcionamiento y la seguridad (sesión, dirección IP y registros del proveedor de infraestructura).',
      ] },
      { title: '3. Para qué los usamos y base jurídica', body: [
        'Para prestar el servicio (registrar horas, gestionar permisos, calcular estimaciones), para la seguridad y la prevención de fraude, y para cumplir obligaciones legales. La base jurídica depende de tu país: la relación laboral o el contrato, interés legítimo de la organización, cumplimiento legal y, para datos de salud, tu autorización explícita al subir la constancia.',
        'No vendemos datos personales ni los usamos para publicidad ni para perfilar a las personas.',
      ] },
      { title: '4. Con quién los compartimos', body: [
        `Usamos proveedores de infraestructura que tratan datos por nuestra cuenta: Supabase (base de datos, autenticación y almacenamiento de archivos) y Vercel (alojamiento de la aplicación). Los pagos con tarjeta los procesa Paddle.com como comerciante registrado: los datos de la tarjeta los recibe y guarda Paddle, nunca Trackly; nosotros solo recibimos el estado de la suscripción y el correo de facturación. Región de alojamiento: ${LEGAL_CONFIG.hostingRegion.es ?? '[COMPLETAR: región de Supabase/Vercel]'}.`,
        'Los datos de una organización no son visibles para otras. Podemos divulgar datos si una autoridad competente lo exige conforme a la ley.',
      ] },
      { title: '5. Transferencias internacionales', body: [
        'Los proveedores pueden almacenar o tratar datos fuera de tu país. Cuando esto ocurra, exigimos garantías contractuales y técnicas razonables y, donde tu ley lo requiera, la organización debe contar con la base legal para la transferencia.',
      ] },
      { title: '6. Cuánto tiempo los conservamos', body: [
        'Mientras la organización use el servicio y, después, solo el tiempo que la ley laboral o contable aplicable obligue. Al terminar el contrato, los datos se eliminan o devuelven a la organización según los Términos. Las copias de seguridad se van reemplazando por otras más recientes, así que los datos borrados no permanecen en ellas indefinidamente.',
      ] },
      { title: '7. Cómo los protegemos', body: [
        'Conexión cifrada (HTTPS), autenticación individual, aislamiento por organización y por empleado a nivel de base de datos, archivos médicos en almacenamiento privado con enlaces temporales, registros de tiempo que no se editan ni borran (las correcciones los anulan y quedan auditadas) y bitácora de auditoría.',
        'Ningún sistema es 100% seguro. Si ocurre una brecha que te afecte, la notificaremos a la organización y a las autoridades cuando la ley lo exija.',
      ] },
      { title: '8. Tus derechos', body: [
        'Según tu país, puedes solicitar acceso, rectificación, actualización, eliminación, oposición, portabilidad, limitación o revocar tu autorización. Para ejercerlos escribe a ' + CONTACT_EMAIL + ' indicando tu organización; si la solicitud corresponde a tu empleador, la trasladaremos o te indicaremos cómo dirigirla.',
        'Puedes reclamar ante la autoridad de protección de datos de tu país. En Colombia es la Superintendencia de Industria y Comercio (SIC).',
      ] },
      { title: '9. Menores', body: ['El servicio está dirigido a personal en edad laboral. No lo ofrecemos a menores de edad que no puedan trabajar legalmente.'] },
      { title: '10. Cambios', body: ['Podemos actualizar esta política. Si el cambio es relevante, te pediremos aceptar la nueva versión.'] },
      { title: '11. Contacto', body: [`Responsable del contacto de privacidad: ${PROVIDER_ES}, ${CONTACT_EMAIL}.`] },
    ],
  },
  en: {
    title: 'Privacy Policy',
    updated: 'Last updated: December 29, 2026',
    intro: 'This page explains what data Trackly keeps, what it is used for, who it is shared with and how you can exercise your rights over it. Trackly is offered across the Americas, so this policy follows the principles shared by the region\'s data protection laws and does not limit the rights the law of your country gives you.',
    sections: [
      { title: '1. Who is responsible', body: [
        'Your employer (the organization) decides which staff data is recorded and why: it is the controller. Geovannix is the processor: it uses that data on the organization\'s behalf and only to provide Trackly.',
        'Geovannix is directly responsible for account data and the service\'s security (sign-in, technical logs). Contact: ' + CONTACT_EMAIL + '.',
      ] },
      { title: '2. Data we process', body: [
        'Account and profile: name, email, job title or department, hire date and role (employee or administrator).',
        'Work data: clock-in and clock-out records, lunches and breaks, leave or vacation requests, hourly rate and payroll estimates.',
        'Sensitive health data: medical certificates (PDF) uploaded by employees to justify sick leave. They are stored in private storage and are visible only to the employee and their organization\'s administrator.',
        'Audit log: who created, changed or approved what and when (for example time corrections or role and rate changes).',
        'Minimal technical data for operation and security (session, IP address and infrastructure provider logs).',
      ] },
      { title: '3. Purposes and legal basis', body: [
        'To provide the service (record hours, manage leave, compute estimates), for security and fraud prevention, and to meet legal obligations. The legal basis depends on your country: the employment relationship or contract, the organization\'s legitimate interest, legal compliance and, for health data, your explicit authorization when uploading the certificate.',
        'We do not sell personal data nor use it for advertising or profiling people.',
      ] },
      { title: '4. Who we share it with', body: [
        `We use infrastructure providers that process data on our behalf: Supabase (database, authentication and file storage) and Vercel (application hosting). Card payments are processed by Paddle.com as Merchant of Record: card details are received and stored by Paddle, never by Trackly; we only receive the subscription status and the billing email. Hosting region: ${LEGAL_CONFIG.hostingRegion.en ?? '[COMPLETE: Supabase/Vercel region]'}.`,
        'One organization\'s data is not visible to others. We may disclose data if a competent authority requires it by law.',
      ] },
      { title: '5. International transfers', body: [
        'Providers may store or process data outside your country. When this happens we require reasonable contractual and technical safeguards and, where your law requires it, the organization must have the legal basis for the transfer.',
      ] },
      { title: '6. Retention', body: [
        'While the organization uses the service and, afterwards, only as long as the applicable labor or accounting law requires. When the contract ends, data is deleted or returned to the organization per the Terms. Backups are replaced by newer ones over time, so deleted data does not stay in them indefinitely.',
      ] },
      { title: '7. How we protect it', body: [
        'Encrypted connection (HTTPS), individual authentication, isolation per organization and per employee at the database level, medical files in private storage with temporary links, time records that are never edited or deleted (corrections void them and are audited) and an audit log.',
        'No system is 100% secure. If a breach affects you, we will notify the organization and authorities where the law requires.',
      ] },
      { title: '8. Your rights', body: [
        'Depending on your country, you may request access, rectification, update, deletion, objection, portability, restriction, or withdraw your consent. To exercise them write to ' + CONTACT_EMAIL + ' naming your organization; if the request belongs to your employer we will forward it or tell you how to direct it.',
        'You may complain to your country\'s data protection authority. In Colombia it is the Superintendence of Industry and Commerce (SIC).',
      ] },
      { title: '9. Minors', body: ['The service is aimed at working-age staff. We do not offer it to minors who cannot legally work.'] },
      { title: '10. Changes', body: ['We may update this policy. If the change is material, we will ask you to accept the new version.'] },
      { title: '11. Contact', body: [`Privacy contact: ${PROVIDER_EN}, ${CONTACT_EMAIL}.`] },
    ],
  },
};

export const REFUNDS: Record<Lang, LegalDoc> = {
  es: {
    title: 'Política de Reembolsos',
    updated: 'Última actualización: 29 de diciembre de 2026',
    intro: `Esta política aplica a las suscripciones de Trackly pagadas con tarjeta a través de Paddle.com, nuestro revendedor y comerciante registrado. Trackly es ofrecido por ${PROVIDER_ES}.`,
    sections: [
      { title: '1. Prueba gratuita antes de pagar', body: [
        `Cada organización nueva tiene ${PRICE.trialDays} días de prueba gratuita, sin tarjeta, para comprobar que Trackly le sirve antes del primer cobro.`,
      ] },
      { title: '2. Sin reembolso por períodos ya cobrados', body: [
        'La suscripción se cobra por adelantado, cada mes o cada año según el plan. No reembolsamos los períodos ya cobrados, ni total ni parcialmente, incluido el mes o el año en curso cuando se cancela. Tampoco se reembolsa el cobro proporcional por personas agregadas en el plan anual, ni el mes completo cobrado por personas activadas de inmediato en el plan mensual.',
        'Puedes cancelar en cualquier momento desde "Administrar pago": conservas el acceso hasta el final del período pagado y no se vuelve a cobrar.',
      ] },
      { title: '3. Excepciones', body: [
        'Revisaremos y, si corresponde, devolveremos el dinero en caso de un cobro duplicado o un cobro hecho por error nuestro.',
        'Esta política no limita los derechos irrenunciables que la ley de tu país te reconozca como consumidor.',
      ] },
      { title: '4. Cómo solicitarlo', body: [
        'Escribe a ' + CONTACT_EMAIL + ' con el nombre de tu organización y el correo de facturación. También puedes usar el enlace de ayuda del recibo de Paddle; los reembolsos aprobados los procesa Paddle al mismo medio de pago.',
      ] },
    ],
  },
  en: {
    title: 'Refund Policy',
    updated: 'Last updated: December 29, 2026',
    intro: `This policy applies to Trackly subscriptions paid by card through Paddle.com, our reseller and Merchant of Record. Trackly is provided by ${PROVIDER_EN}.`,
    sections: [
      { title: '1. Free trial before paying', body: [
        `Every new organization gets a ${PRICE.trialDays}-day free trial, with no card required, to check that Trackly works for it before the first charge.`,
      ] },
      { title: '2. No refunds for periods already charged', body: [
        'The subscription is charged in advance, every month or every year depending on the plan. We do not refund periods already charged, in full or in part, including the current month or year when you cancel. The prorated charge for people added on the yearly plan is not refunded either, nor is the full month charged for people activated right away on the monthly plan.',
        'You can cancel at any time from "Manage billing": you keep access until the end of the paid period and are not charged again.',
      ] },
      { title: '3. Exceptions', body: [
        'We will review and, where appropriate, refund a duplicate charge or a charge made in error on our side.',
        'This policy does not limit any non-waivable consumer rights you have under the law of your country.',
      ] },
      { title: '4. How to ask', body: [
        'Write to ' + CONTACT_EMAIL + ' with your organization name and billing email. You can also use the help link on your Paddle receipt; approved refunds are processed by Paddle to the original payment method.',
      ] },
    ],
  },
};
