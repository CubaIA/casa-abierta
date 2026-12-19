import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'wouter';
import {
  Sparkles,
  Bot,
  Briefcase,
  Building2,
  CalendarDays,
  Compass,
  Facebook,
  Globe,
  Heart,
  Instagram,
  LogOut,
  Menu,
  MessageCircle,
  MessageSquare,
  Plane,
  Search,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { useAuth, demoMode } from '@/lib/auth';
import { useTranslation } from 'react-i18next';
import { LanguageSelect } from './LanguageSelect';
import { CurrencySelect } from './CurrencySelect';
import { EmergencyButton } from './EmergencyButton';
import { WhatsappFloat } from './WhatsappFloat';
import { SocialsCasaAbierta } from './AdminLayout';
import { NAV_SECTIONS } from '@/lib/sections';
import { hasAllowedRole } from '@/lib/roles';
import { MENSAJE_SOPORTE, SUPPORT_WHATSAPP, whatsappLink } from '@/lib/whatsapp';
import type { LucideIcon } from 'lucide-react';

type NavItem = {
  href: string;
  key: string;
  icon: LucideIcon;
  /** Solo visible con sesión iniciada. */
  auth?: boolean;
  /** Roles que pueden ver el enlace (se comparan ya normalizados). */
  roles?: string[];
  /** Se pinta como botón dorado de acción, no como enlace de la lista. */
  cta?: boolean;
};

/* `roles: ['provider', 'anfitrion', 'admin']`: la BD guarda el rol de
 * anfitrión con ambos nombres, así que aceptamos los dos. La normalización
 * convierte además «Anfitrión»/«host»/«proveedor» en `provider`. */
const NAV: NavItem[] = [
  { href: '/', key: 'nav.explore', icon: Compass },
  { href: '/solicitudes', key: 'nav.my_requests', icon: MessageSquare, auth: true },
  { href: '/favoritos', key: 'nav.favorites', icon: Heart, auth: true },
  { href: '/anfitrion', key: 'nav.host', icon: User, roles: ['provider', 'anfitrion', 'admin'], cta: true },
  { href: '/admin', key: 'nav.admin', icon: ShieldCheck, roles: ['admin'] },
  { href: '/contacto', key: 'nav.contact', icon: MessageSquare },
  { href: '/chat', key: 'nav.chat_ia', icon: Bot, auth: true },
];

export function Layout({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [location] = useLocation();
  const { userId, profile, signOut, loading } = useAuth();
  const { t } = useTranslation();

  // `hasAllowedRole` normaliza el rol que llega de la BD, así que «anfitrion»,
  // «Anfitrión» o «provider» abren igual el panel de anfitrión.
  const visibleNav = NAV.filter((item) => {
    if (item.auth && !userId) return false;
    if (!hasAllowedRole(item.roles, profile?.role)) return false;
    return true;
  });
  const hostCta = visibleNav.find((item) => item.cta);

  /* El menú lateral se cierra al navegar y bloquea el scroll de la página
   * mientras está abierto (además de cerrarse con Escape). */
  useEffect(() => setOpen(false), [location]);

  useEffect(() => {
    if (!open) return;
    const previo = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const alPulsar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', alPulsar);
    return () => {
      document.body.style.overflow = previo;
      window.removeEventListener('keydown', alPulsar);
    };
  }, [open]);

  return (
    <div className="min-h-screen flex flex-col">
      <a href="#contenido" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-white focus:p-2">
        {t('nav.skip')}
      </a>


      {/* Cabecera blanca con sombra suave: el logo se mantiene y los iconos
       *  y enlaces van en el azul de marca. */}
      <header
        className="sticky top-0 z-40 border-b border-borde bg-white text-tinta shadow-[0_2px_12px_rgba(20,56,106,0.08)]"
      >
        {/* flex-wrap: en anchos intermedios los accesos bajan a una segunda
         *  línea en vez de salirse del viewport y quedar invisibles. */}
        <div className="mx-auto max-w-6xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <Link href="/" className="flex min-w-0 shrink-0 items-center" aria-label="Casa Abierta Cuba — inicio">
            {/* El logo oficial ya incluye el nombre, no se repite en HTML. */}
            <img
              src="/img/logo-oficial.png"
              alt="Casa Abierta Cuba"
              width={56}
              height={56}
              className="h-12 w-12 max-w-[50px] shrink-0 rounded-full object-contain md:h-14 md:w-14 md:max-w-[60px]"
              loading="lazy"
              decoding="async"
            />
          </Link>

          {/* Acciones principales dentro de la barra: nunca flotan sobre el
           *  contenido y siguen visibles porque el header es sticky. */}
          <HeaderActions autenticado={Boolean(userId) && !loading} />

          <nav className="hidden md:flex flex-wrap items-center justify-end gap-1" aria-label="Principal">
            {visibleNav
              .filter((item) => !item.cta)
              .map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`rounded-full px-3 py-1.5 text-sm font-semibold transition ${
                    location === item.href ? 'bg-azul text-white' : 'text-texto-suave hover:bg-arena hover:text-azul'
                  }`}
                >
                  {t(item.key)}
                </Link>
              ))}
            {/* Cartelera cultural: enlace propio (no entra en NAV para no
             *  aparecer también en «Mi cuenta» del menú móvil). */}
            <Link
              href="/eventos"
              className={`rounded-full px-3 py-1.5 text-sm font-semibold transition ${
                location === '/eventos' ? 'bg-azul text-white' : 'text-texto-suave hover:bg-arena hover:text-azul'
              }`}
            >
              Eventos
            </Link>
            {/* Enlace B2B para agencias y tour operadores. */}
            <Link
              href="/operadores"
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-sm font-semibold transition ${
                location === '/operadores'
                  ? 'bg-azul text-white'
                  : 'text-texto-suave hover:bg-arena hover:text-azul'
              }`}
            >
              <Building2 size={14} aria-hidden /> Para Agencias
            </Link>
            <LanguageSelect />
            <CurrencySelect onChange={(v) => { try { localStorage.setItem('casa_currency', v); } catch {} }} />
            {!loading && hostCta && (
              <Link
                href={hostCta.href}
                className={`ml-1 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-bold transition ${
                  location === hostCta.href
                    ? 'bg-azul text-white'
                    : 'bg-azul/10 text-azul hover:bg-azul/15'
                }`}
              >
                <User size={14} aria-hidden /> {t(hostCta.key)}
              </Link>
            )}
            {!loading && (userId ? (
              <button
                onClick={() => void signOut()}
                className="ml-2 inline-flex items-center gap-1 rounded-full bg-terracota-600 px-3 py-1.5 text-sm font-bold hover:bg-terracota-700"
              >
                <LogOut size={14} /> {t('nav.logout')}
              </button>
            ) : (
              <Link
                href="/entrar"
                className="ml-2 inline-flex items-center gap-1 rounded-full bg-azul px-3.5 py-1.5 text-sm font-bold text-white hover:bg-azul-600"
              >
                <User size={14} /> {t('nav.login')}
              </Link>
            ))}
          </nav>

          <button
            className="md:hidden rounded-md p-2 text-azul hover:bg-arena"
            aria-label={open ? 'Cerrar menú' : 'Abrir menú'}
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>

      </header>

      {/* ---------------------------------------------------------- */}
      {/* Menú lateral móvil: todas las secciones + cuenta            */}
      {/* ---------------------------------------------------------- */}
      {open && (
        <div
          className="fixed inset-0 z-[60] flex justify-end md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Menú de navegación"
        >
          <button
            type="button"
            aria-label="Cerrar menú"
            onClick={() => setOpen(false)}
            className="absolute inset-0 bg-black/50 backdrop-blur-sm"
          />
          <aside className="relative flex h-full w-[86%] max-w-sm flex-col overflow-y-auto bg-white text-tinta shadow-2xl">
            <div className="flex items-center justify-between gap-3 border-b border-borde px-4 py-3">
              <Link href="/" onClick={() => setOpen(false)} className="flex min-w-0 items-center gap-2">
                <img
                  src="/img/logo-oficial.png"
                  alt=""
                  aria-hidden
                  width={40}
                  height={40}
                  className="h-10 w-10 shrink-0 rounded-full object-contain"
                  loading="lazy"
                  decoding="async"
                />
                <span className="truncate text-sm font-extrabold">Casa Abierta Cuba</span>
              </Link>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Cerrar menú"
                className="shrink-0 rounded-full p-2 text-azul hover:bg-arena"
              >
                <X size={20} aria-hidden />
              </button>
            </div>

            {/* Acción principal para anfitriones: botón dorado a la vista,
             *  fuera de la lista, para que no se pierda entre los enlaces. */}
            {!loading && hostCta && (
              <div className="px-3 pt-4">
                <Link
                  href={hostCta.href}
                  onClick={() => setOpen(false)}
                  aria-current={location === hostCta.href ? 'page' : undefined}
                  className="flex items-center justify-center gap-2 rounded-xl bg-azul px-4 py-3 text-center text-sm font-extrabold text-white shadow-lg transition hover:bg-azul-600"
                >
                  <User size={18} aria-hidden /> {t(hostCta.key)}
                </Link>
              </div>
            )}

            <nav aria-label="Secciones" className="px-3 pb-1 pt-4">
              <p className="px-2 pb-1.5 text-[11px] font-extrabold uppercase tracking-[0.14em] text-azul">
                Secciones
              </p>
              <ul>
                {NAV_SECTIONS.map((section) => {
                  const Icon = section.icon;
                  const activo = location === section.path;
                  return (
                    <li key={section.path}>
                      <Link
                        href={section.path}
                        onClick={() => setOpen(false)}
                        aria-current={activo ? 'page' : undefined}
                        className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-semibold ${
                          activo ? 'bg-azul text-white' : 'text-texto-suave hover:bg-arena hover:text-azul'
                        }`}
                      >
                        <Icon size={18} aria-hidden className="text-azul" />
                        {section.title}
                      </Link>
                    </li>
                  );
                })}
                <li>
                  <Link
                    href="/eventos"
                    onClick={() => setOpen(false)}
                    aria-current={location === '/eventos' ? 'page' : undefined}
                    className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-semibold ${
                      location === '/eventos' ? 'bg-azul text-white' : 'text-texto-suave hover:bg-arena hover:text-azul'
                    }`}
                  >
                    <CalendarDays
                      size={18}
                      aria-hidden
                      className="text-azul"
                    />
                    Eventos
                  </Link>
                </li>
                <li>
                  <Link
                    href="/operadores"
                    onClick={() => setOpen(false)}
                    aria-current={location === '/operadores' ? 'page' : undefined}
                    className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-semibold ${
                      location === '/operadores'
                        ? 'bg-azul text-white'
                        : 'text-texto-suave hover:bg-arena hover:text-azul'
                    }`}
                  >
                    <Building2
                      size={18}
                      aria-hidden
                      className="text-azul"
                    />
                    Para Agencias / Partners B2B
                  </Link>
                </li>
              </ul>
            </nav>

            <nav aria-label="Mi cuenta" className="mt-2 border-t border-borde px-3 pb-1 pt-3">
              <p className="px-2 pb-1.5 text-[11px] font-extrabold uppercase tracking-[0.14em] text-azul">
                Mi cuenta
              </p>
              <ul>
                {visibleNav
                  /* El CTA de anfitrión ya se pinta arriba como botón dorado. */
                  .filter((item) => item.href !== '/' && !item.cta)
                  .map((item) => {
                    const Icon = item.icon;
                    const activo = location === item.href;
                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          onClick={() => setOpen(false)}
                          aria-current={activo ? 'page' : undefined}
                          className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-semibold ${
                            activo ? 'bg-azul text-white' : 'text-texto-suave hover:bg-arena hover:text-azul'
                          }`}
                        >
                          <Icon
                            size={18}
                            aria-hidden
                            className="text-azul"
                          />
                          {t(item.key)}
                        </Link>
                      </li>
                    );
                  })}
                {/* Acceso directo al panel de anfitrión en «Mi cuenta»: misma
                    condición de rol que usa la app para permitir /anfitrion. */}
                {!loading && userId && hasAllowedRole(['provider', 'anfitrion', 'admin'], profile?.role) && (
                  <li>
                    <Link
                      href="/anfitrion"
                      onClick={() => setOpen(false)}
                      aria-current={location === '/anfitrion' ? 'page' : undefined}
                      className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-semibold ${
                        location === '/anfitrion' ? 'bg-azul text-white' : 'text-texto-suave hover:bg-arena hover:text-azul'
                      }`}
                    >
                      <User size={18} aria-hidden className="text-azul" />
                      {t('nav.host_dashboard')}
                    </Link>
                  </li>
                )}
                {/* Nota: el mismo filtro `visibleNav` gobierna este menú y el
                    escritorio: "Publicar mi negocio" aparece con rol
                    provider/anfitrion/admin. */}
              </ul>
            </nav>

            <div className="mt-auto flex flex-col gap-3 border-t border-borde px-4 py-4">
              <div className="flex items-center gap-2">
                <LanguageSelect />
                <CurrencySelect
                  onChange={(v) => {
                    try {
                      localStorage.setItem('casa_currency', v);
                    } catch {}
                  }}
                />
              </div>
              {userId ? (
                <button
                  onClick={() => {
                    setOpen(false);
                    void signOut();
                  }}
                  className="inline-flex items-center justify-center gap-1 rounded-full bg-terracota-600 px-3 py-2 text-sm font-bold hover:bg-terracota-700"
                >
                  <LogOut size={14} aria-hidden /> {t('nav.logout')}
                </button>
              ) : (
                <Link
                  href="/entrar"
                  onClick={() => setOpen(false)}
                  className="inline-flex items-center justify-center gap-1 rounded-full bg-azul px-3 py-2 text-sm font-bold text-white hover:bg-azul-600"
                >
                  <User size={14} aria-hidden /> {t('nav.login')}
                </Link>
              )}
            </div>
          </aside>
        </div>
      )}

      <main id="contenido" className="flex-1">
        {children}
      </main>

      <Footer />
      <WhatsappFloat />
      <BottomNav />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Acciones de la barra superior: Concierge, Asistente IA y Emergencia */
/* ------------------------------------------------------------------ */
function HeaderActions({ autenticado }: { autenticado: boolean }) {
  return (
    <div className="ml-auto flex shrink-0 items-center gap-1.5 md:ml-4 md:gap-2">
      <Link
        href="/concierge"
        aria-label="Diseña tu viaje a medida con el Concierge"
        title="Diseña tu viaje a medida"
        className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-terracota-600 px-2.5 py-2 text-sm font-extrabold text-white shadow-lg ring-1 ring-white/25 transition hover:bg-terracota-700 md:px-3.5"
      >
        <Plane size={18} aria-hidden className="text-[#F2B33D]" />
        <span className="hidden md:inline">Concierge</span>
      </Link>

      {autenticado && (
        <Link
          href="/chat"
          aria-label="Preguntar al Asistente IA de Casa Abierta"
          title="Asistente IA"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-azul px-2.5 py-2 text-sm font-bold text-white ring-1 ring-azul/20 transition hover:bg-azul-600 md:px-3.5"
        >
          <Sparkles size={18} className="text-dorado" aria-hidden />
          <span className="hidden md:inline">Asistente IA</span>
        </Link>
      )}

      <EmergencyButton />
    </div>
  );
}
/* ------------------------------------------------------------------ */
/* Menú de navegación inferior (solo móvil, estilo Airbnb)             */
/* ------------------------------------------------------------------ */
const BOTTOM_NAV = [
  { href: '/', label: 'Explora', icon: Search },
  { href: '/eventos', label: 'Eventos', icon: CalendarDays },
  { href: '/favoritos', label: 'Favoritos', icon: Heart },
  { href: '/solicitudes', label: 'Viajes', icon: Briefcase },
  { href: '/contacto', label: 'Mensajes', icon: MessageCircle },
  { href: '/perfil', label: 'Perfil', icon: User },
];

function BottomNav() {
  const [location] = useLocation();

  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 border-t border-borde bg-white md:hidden"
      aria-label="Navegación inferior"
    >
      <ul className="mx-auto flex max-w-lg items-stretch justify-between px-2 pb-[max(0.25rem,env(safe-area-inset-bottom))] pt-1">
        {BOTTOM_NAV.map((item) => {
          const Icon = item.icon;
          const activo = item.href === '/' ? location === '/' : location.startsWith(item.href);
          return (
            <li key={item.href} className="flex-1">
              <Link
                href={item.href}
                aria-current={activo ? 'page' : undefined}
                className={`flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[11px] font-semibold transition ${
                  activo ? 'text-azul' : 'text-texto-suave hover:text-azul'
                }`}
              >
                <Icon size={21} strokeWidth={activo ? 2.4 : 1.9} aria-hidden />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/* Texto de «Una idea que nace en Cuba»: se muestra literal, sin recortes. */
const NUESTRA_HISTORIA: string[] = [
  'Casa Abierta Cuba nació de una idea personal: crear algo propio que también abriera nuevas oportunidades a quienes ofrecen sus servicios en nuestra isla.',
  'Soy Yoanny Guillén, creador de este proyecto. Estoy construyendo Casa Abierta paso a paso, aprendiendo por el camino y trabajando para conectar a quienes visitan Cuba con alojamientos, restaurantes, transportistas, guías y otros negocios locales.',
  'Sé que detrás de cada servicio hay personas que se esfuerzan por sacar adelante su trabajo. Quiero que tengan una oportunidad más de darse a conocer y que los viajeros puedan encontrar opciones, comparar propuestas y contactar directamente con quienes las ofrecen.',
  'Todavía queda mucho por hacer. Por eso me comprometo a seguir mejorando la plataforma, a ofrecer información lo más clara y actualizada posible y a construir relaciones basadas en la confianza y el respeto.',
  'Casa Abierta Cuba es un proyecto independiente que crece con cada negocio que se suma y con cada persona que decide confiar en él.',
];

function Footer() {
  return (
    <footer className="border-t border-borde bg-white text-texto-suave mt-[-1px]">
      {/* Nuestra Historia: banda cálida a ancho completo, antes de las columnas. */}
      <section
        aria-labelledby="nuestra-historia"
        className="border-b border-borde bg-superficie"
      >
        <div className="mx-auto max-w-6xl px-4 py-8 sm:py-10">
          <div className="relative overflow-hidden rounded-3xl border border-borde bg-white p-5 shadow-sm sm:p-7">
            <span
              aria-hidden
              className="absolute inset-y-0 left-0 w-1.5 bg-gradient-to-b from-azul-300 via-azul to-azul-700"
            />
            <p className="pl-2 text-[11px] font-extrabold uppercase tracking-[0.18em] text-azul">
              Nuestra Historia
            </p>
            <h2
              id="nuestra-historia"
              className="mt-1 flex items-center gap-2 pl-2 text-2xl font-extrabold text-marino sm:text-3xl"
            >
              <Heart size={22} aria-hidden className="fill-[#DC2626] text-[#DC2626]" />
              Una idea que nace en Cuba
            </h2>
            <div className="mt-3 max-w-3xl space-y-3 pl-2 text-sm leading-relaxed text-texto-suave sm:text-base">
              {NUESTRA_HISTORIA.map((parrafo) => (
                <p key={parrafo}>{parrafo}</p>
              ))}
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-4 py-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <div className="flex items-center gap-2.5 font-extrabold text-azul text-lg">
            <img
              src="/img/logo-oficial.png"
              alt="Casa Abierta Cuba"
              width={64}
              height={64}
              className="h-16 w-16 max-w-[64px] shrink-0 rounded-full object-contain"
              loading="lazy"
              decoding="async"
            />
            <span>
              Casa Abierta Cuba
              <span className="block text-[11px] font-medium text-texto-suave">Una puerta abierta a Cuba</span>
            </span>
          </div>
          <p className="mt-3 text-sm leading-relaxed">
            Plataforma intermediaria de conexión turística con alojamientos, gastronomía, experiencias y servicios
            locales. Consulta la información de cada proveedor y confirma las condiciones directamente antes de
            contratar.
          </p>
        </div>
        <div>
          <h3 className="text-azul font-bold text-sm uppercase tracking-wider mb-3">Explorar</h3>
          <ul className="space-y-2 text-sm">
            <li><Link href="/" className="font-bold text-marino hover:underline">Catálogo</Link></li>
            <li><Link href="/eventos" className="font-bold text-marino hover:underline">Eventos</Link></li>
            <li><Link href="/blog" className="font-bold text-marino hover:underline">Blog de viajes</Link></li>
            <li><Link href="/anfitrion" className="font-bold text-marino hover:underline">Publicar mi negocio</Link></li>
            <li><Link href="/operadores" className="font-bold text-marino hover:underline">Para Agencias / Partners B2B</Link></li>
            <li><Link href="/providers" className="font-bold text-marino hover:underline">Normas para proveedores</Link></li>
            <li><Link href="/contacto" className="font-bold text-marino hover:underline">Contacto</Link></li>
            <li>
              <a
                href={whatsappLink(SUPPORT_WHATSAPP, MENSAJE_SOPORTE)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-bold text-marino hover:underline"
              >
                <MessageCircle size={14} aria-hidden /> Soporte Casa Abierta
              </a>
            </li>
          </ul>
        </div>
        <div>
          <h3 className="text-azul font-bold text-sm uppercase tracking-wider mb-3">Confianza</h3>
          <ul className="space-y-2 text-sm">
            <li><Link href="/como-funciona" className="font-bold text-marino hover:underline">Cómo funciona</Link></li>
            <li><Link href="/about" className="font-bold text-marino hover:underline">Sobre el proyecto</Link></li>
            <li><Link href="/status" className="font-bold text-marino hover:underline">Estado de la plataforma</Link></li>
            <li><Link href="/faq" className="font-bold text-marino hover:underline">Preguntas frecuentes</Link></li>
            <li><Link href="/politica-de-cancelacion" className="font-bold text-marino hover:underline">Política de reserva y cancelación</Link></li>
            <li><Link href="/seguridad" className="font-bold text-marino hover:underline">Seguridad y sello Verificado</Link></li>
            <li><Link href="/antifraud" className="font-bold text-marino hover:underline">Política antifraude</Link></li>
            <li><Link href="/privacy" className="font-bold text-marino hover:underline">Privacidad</Link></li>
            <li><Link href="/terms" className="font-bold text-marino hover:underline">Términos</Link></li>
          </ul>
        </div>
        <div>
          <h3 className="text-azul font-bold text-sm uppercase tracking-wider mb-3">Redes</h3>
          <p className="text-sm font-bold text-marino">
            Casa Abierta Cuba —{' '}
            <span className="text-azul hover:underline">@casaabiertacuba</span>
          </p>
          <div className="mt-1.5">
            <SocialsCasaAbierta />
          </div>
          <p className="mt-4 text-sm leading-relaxed">
            <span className="font-semibold text-tinta">Fundador y responsable:</span> Yoanny Guillén Vargas, técnico
            en Programación, Control y Supervisión de Operaciones Turísticas.
          </p>
        </div>
      </div>
      <div className="border-t border-borde">
        <div className="mx-auto max-w-6xl px-4 py-4 text-xs flex flex-wrap items-center justify-center gap-2">
          <span>© 2026 Casa Abierta Cuba. Todos los derechos reservados.</span>
          <span className="ml-2">Hecho en Cuba 🇨🇺</span>
        </div>
      </div>
    </footer>
  );
}

