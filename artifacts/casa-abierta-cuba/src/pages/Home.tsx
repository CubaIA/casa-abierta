import { useEffect, useMemo, useState } from 'react';
import { Link } from 'wouter';
import { useTranslation } from 'react-i18next';
import { BusinessGrid } from '@/components/BusinessGrid';
import { Heart, Menu, Search, Sparkles } from 'lucide-react';
import { CATALOG_IMAGES, FILTROS, filterBusinesses, ordenarPorPremium, resultsTitle } from '@/lib/catalog';
import { resolvePhotos } from '@/lib/images';
import type { Business } from '@/lib/types';
import { useCatalog } from '@/hooks/useCatalog';
import { useFavorites } from '@/hooks/useFavorites';
import { Seo } from '@/components/Seo';
import { SUPPORT_WHATSAPP, whatsappLink } from '@/lib/whatsapp';

/** Mensaje que se escribe solo al abrir el WhatsApp de la portada. */
const MENSAJE_VIAJE = 'Hola, quiero planear mi viaje a Cuba';

/** Icono de WhatsApp (lucide no incluye iconos de marca). */
function IconoWhatsApp() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="h-[18px] w-[18px] shrink-0 fill-current">
      <path d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.07-.15-.67-1.61-.92-2.2-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.21 3.08c.15.2 2.06 3.29 5.02 4.49 2.95 1.19 2.95.79 3.49.74.54-.05 1.73-.71 1.98-1.39.25-.68.25-1.27.17-1.39-.07-.12-.27-.2-.57-.35z" />
      <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.46 1.32 4.96L2 22l5.25-1.38a9.9 9.9 0 0 0 4.79 1.22h.01c5.46 0 9.91-4.45 9.91-9.91C21.96 6.45 17.5 2 12.04 2zm0 18.13a8.2 8.2 0 0 1-4.18-1.14l-.3-.18-3.11.82.83-3.04-.2-.31a8.18 8.18 0 0 1-1.26-4.37c0-4.54 3.7-8.24 8.24-8.24 2.2 0 4.27.86 5.82 2.42a8.18 8.18 0 0 1 2.41 5.83c0 4.54-3.7 8.23-8.25 8.23z" />
    </svg>
  );
}

/** Muestra de la portada: 8 lugares en «Todo» y 12 dentro de cada categoría. */
const LIMITE_INICIO = 8;
const LIMITE_CATEGORIA = 12;

/** ¿Es un alojamiento (casa, hostal, apartamento…)? */
function esAlojamiento(b: Business): boolean {
  return b.service_type === 'alojamiento';
}

/** Precio real y mayor que cero (los vacíos o en cero no cuentan). */
function tienePrecio(b: Business): boolean {
  if (b.price_amount === null || b.price_amount === undefined) return false;
  const precio = Number(b.price_amount);
  return Number.isFinite(precio) && precio > 0;
}

/**
 * Destacados de la portada: primero los alojamientos con precio y al menos 3
 * fotos, y nunca un alojamiento sin precio. El resto conserva su orden (los
 * Premium siguen delante) y el listado general no cambia en ningún caso.
 */
function destacadosPortada(lista: Business[]): Business[] {
  const sinAlojamientosSinPrecio = lista.filter((b) => !esAlojamiento(b) || tienePrecio(b));
  const prioritarios = sinAlojamientosSinPrecio.filter(
    (b) => esAlojamiento(b) && tienePrecio(b) && resolvePhotos(b).length >= 3,
  );
  const idsPrioritarios = new Set(prioritarios.map((b) => b.id));
  return [...prioritarios, ...sinAlojamientosSinPrecio.filter((b) => !idsPrioritarios.has(b.id))];
}

/**
 * Portada minimalista tipo wallpaper.
 *
 * La foto de Varadero es el fondo de toda la pantalla: no hay bloque de imagen
 * aparte. Se funde arriba con el azul marino de la cabecera y abajo con el
 * crema de la página, y encima flotan el mensaje de marca, el buscador (con
 * sus filtros) y el acceso a la IA.
 *
 * Debajo del buscador la portada enseña una muestra corta del catálogo: 8
 * lugares en «Todo» y 12 por categoría, siempre filtrados de forma estricta y
 * con Premium sólo como criterio de orden dentro de la categoría elegida.
 */

export default function Home() {
  const { t } = useTranslation();
  const { businesses, error: catalogError } = useCatalog();
  const { favoritos, error: favoritesError, toggle: onToggleFavorite } = useFavorites();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('todo');
  const [inclusivo, setInclusivo] = useState(false);
  /** En Inicio la portada muestra 8 lugares; "Ver todo el catálogo" despliega el resto. */
  const [verTodo, setVerTodo] = useState(false);

  useEffect(() => {
    document.title = 'Casa Abierta Cuba | Descubre Cuba con quienes la viven';
  }, []);

  // Al cambiar de pestaña o búsqueda se vuelve al límite corto de la portada.
  useEffect(() => {
    setVerTodo(false);
  }, [q, cat, inclusivo]);

  const error = catalogError ?? favoritesError;
  const hayFiltro = cat !== 'todo' || inclusivo || q.trim().length > 0;

  const filtros = { q, cat, inclusivo };
  const lista = businesses ?? [];
  // Primero se filtra ESTRICTAMENTE por categoría y después se ordena Premium.
  const filtrados = useMemo(
    () => ordenarPorPremium(filterBusinesses(lista, { q, cat, inclusivo })),
    [businesses, q, cat, inclusivo],
  );
  // En «Destacados» (portada sin filtros) manda el orden de destacadosPortada;
  // al buscar o filtrar se respeta exactamente el resultado de siempre.
  const destacados = useMemo(
    () => (hayFiltro ? filtrados : destacadosPortada(filtrados)),
    [filtrados, hayFiltro],
  );
  const limite = verTodo ? destacados.length : cat === 'todo' && !inclusivo ? LIMITE_INICIO : LIMITE_CATEGORIA;
  const visibles = destacados.slice(0, limite);

  /* Destinos populares: provincias con alojamientos reales. El número sale
     del catálogo cargado, nunca de un texto fijo. */
  const destinos = useMemo(() => {
    const mapa = new Map<string, { province: string; count: number; foto: string | null }>();
    for (const b of lista) {
      if (!esAlojamiento(b)) continue;
      const province = String(b.province ?? '').trim();
      if (!province) continue;
      const actual = mapa.get(province) ?? { province, count: 0, foto: null };
      actual.count += 1;
      if (!actual.foto) actual.foto = resolvePhotos(b)[0] ?? null;
      mapa.set(province, actual);
    }
    return [...mapa.values()].sort((a, b) => b.count - a.count).slice(0, 6);
  }, [lista]);

  function irAlCatalogo() {
    document.getElementById('catalogo')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  return (
    <div className="bg-white">
      {/* Metadatos únicos de la portada (canonical, Open Graph). */}
      <Seo
        title="Casa Abierta Cuba | Descubre Cuba con quienes la viven"
        description="Alojamientos, guías y taxis en Cuba. Habla directo con el anfitrión por WhatsApp."
        path="/"
      />
      {/* ---------------------------------------------------------- */}
      {/* Portada wallpaper: la foto de Varadero ocupa toda la        */}
      {/* pantalla y se funde con la cabecera (azul marino) y con el */}
      {/* crema de la página. Un solo lienzo, sin bloques de imagen. */}
      {/* ---------------------------------------------------------- */}
      <section className="home-wallpaper relative isolate flex min-h-[calc(100svh-7.5rem)] flex-col justify-center overflow-hidden text-white md:min-h-[calc(100svh-8.5rem)]">
        <img
          src={CATALOG_IMAGES.hero}
          alt=""
          aria-hidden
          className="home-wallpaper__photo"
          fetchPriority="high"
          loading="lazy"
          decoding="async"
        />
        {/* Velo tenue para que el texto blanco respire sobre el agua. */}
        <div aria-hidden className="home-wallpaper__scrim absolute inset-0" />
        {/* Azul marino de la cabecera disuelto en el cielo. */}
        <div aria-hidden className="home-wallpaper__blend-top absolute inset-x-0 top-0 h-[58%]" />
        {/* Arena de la foto fundida con el crema de la página. */}
        <div aria-hidden className="home-wallpaper__blend-bottom absolute inset-x-0 bottom-0 h-80 sm:h-96" />

        <div className="relative mx-auto w-full max-w-5xl px-5 pt-8 sm:pt-12">
          <p className="wallpaper-ink text-[0.72rem] font-extrabold uppercase tracking-[0.18em] text-texto-suave">
            Una puerta abierta a Cuba
          </p>
          <h1 className="wallpaper-ink mt-3 max-w-3xl text-4xl font-extrabold leading-[1.05] text-marino sm:text-5xl lg:text-6xl">
            Descubre Cuba con quienes la viven.
          </h1>
          <p className="wallpaper-ink mt-4 max-w-xl text-base text-tinta sm:text-lg">
            Alojamientos, gastronomía, experiencias y taxis revisados uno a uno. Habla directamente con los
            anfitriones desde la plataforma.
          </p>

          {/* Llamado a la acción: catálogo de alojamientos. Va arriba del
              buscador para que se vea sin hacer scroll en móvil. */}
          <div className="mt-6 max-w-2xl">
            <Link
              href="/alojamientos?utm_source=portada&utm_medium=boton"
              className="wallpaper-ink button-primary w-full justify-center !bg-white !px-7 !py-4 !font-extrabold text-base !text-azul shadow-[0_14px_36px_rgba(9,25,45,0.45)] transition hover:!bg-[#F1F5FF] sm:w-auto"
            >
              Ver casas verificadas
              <span aria-hidden>→</span>
            </Link>
            {/* Segundo llamado a la acción: asesoría directa por WhatsApp. */}
            <a
              href={whatsappLink(SUPPORT_WHATSAPP, MENSAJE_VIAJE)}
              target="_blank"
              rel="noopener noreferrer"
              className="wallpaper-ink mt-3 inline-flex w-full items-center justify-center gap-2 rounded-full border-2 border-azul bg-[#25D366] px-7 py-4 text-base font-extrabold text-white shadow-[0_14px_36px_rgba(9,25,45,0.28)] transition hover:bg-[#1EBE5A] sm:w-auto"
            >
              <IconoWhatsApp />
              Cuéntanos tu viaje por WhatsApp
            </a>
            <p className="wallpaper-ink mt-2 text-[12.5px] leading-snug text-texto-suave sm:text-sm">
              Te orientamos con alojamiento, traslados y excursiones.
            </p>
            <p className="wallpaper-ink mt-2.5 text-[12.5px] leading-snug text-texto-suave sm:text-sm">
              Solicita tu reserva directo con el anfitrión. Sin cuenta, sin pagos por adelantado.
            </p>
          </div>

          {/* Buscador protagonista */}
          <form
            role="search"
            className="mt-8 sm:mt-9"
            onSubmit={(e) => {
              e.preventDefault();
              irAlCatalogo();
            }}
          >
            <div className="flex max-w-2xl items-center gap-2 rounded-full bg-white/95 p-2 pl-5 shadow-[0_18px_50px_rgba(9,25,45,0.45)] ring-1 ring-white/70 backdrop-blur-sm">
              <Search size={20} aria-hidden className="shrink-0 text-tinta/50" />
              <label htmlFor="busqueda" className="sr-only">
                Busca alojamientos, gastronomía y experiencias
              </label>
              <input
                id="busqueda"
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Empieza la búsqueda"
                className="min-w-0 flex-1 bg-transparent py-2 text-base text-tinta placeholder:text-tinta/45 focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Buscar"
                className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-azul text-white transition hover:bg-azul-600"
              >
                <Search size={18} aria-hidden />
              </button>
            </div>
          </form>

          {/* Aviso del menú: registro, sesión y todas las categorías */}
          <p className="wallpaper-ink mt-3 flex max-w-2xl items-start gap-2 px-2 text-[12.5px] leading-snug text-texto-suave sm:px-0">
            <Menu size={14} aria-hidden className="mt-0.5 shrink-0 text-azul" />
            <span>
              Abre el menú para registrarte, iniciar sesión o explorar todas las categorías.
            </span>
          </p>

          {/* Filtros píldora deslizables */}
          <div
            className="no-scrollbar mt-5 flex snap-x gap-2 overflow-x-auto pb-1"
            role="tablist"
            aria-label="Filtrar por categoría"
          >
            {FILTROS.map((f) => {
              const Icon = f.icon;
              const activo = cat === f.key && !inclusivo;
              return (
                <button
                  key={f.key}
                  type="button"
                  role="tab"
                  aria-selected={activo}
                  onClick={() => {
                    setCat(f.key);
                    setInclusivo(false);
                    irAlCatalogo();
                  }}
                  className={`inline-flex shrink-0 snap-start items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition ${
                    activo
                      ? 'bg-azul text-white shadow-md'
                      : 'bg-white text-azul ring-1 ring-borde hover:bg-arena'
                  }`}
                >
                  <Icon size={15} aria-hidden />
                  {f.label}
                </button>
              );
            })}
            <button
              type="button"
              role="tab"
              aria-selected={inclusivo}
              onClick={() => {
                setInclusivo((v) => !v);
                setCat('todo');
                irAlCatalogo();
              }}
              className={`inline-flex shrink-0 snap-start items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition ${
                inclusivo
                  ? 'bg-azul text-white shadow-md'
                  : 'bg-white text-azul ring-1 ring-borde hover:bg-arena'
              }`}
            >
              <Heart size={15} aria-hidden />
              LGBTQ+ friendly
            </button>
          </div>

          {/* Acceso a la IA */}
          <div className="mt-7">
            <Link
              href="/chat"
              className="wallpaper-ink inline-flex items-center gap-2 rounded-full border border-borde bg-white px-4 py-2 text-sm font-semibold text-azul shadow-sm transition hover:bg-arena"
            >
              <Sparkles size={16} aria-hidden className="text-azul" />
              Pregunta al Asistente IA de Casa Abierta
            </Link>
          </div>
        </div>
      </section>

      {/* ---------------------------------------------------------- */}
      {/* Destinos populares: una tarjeta por provincia con el número   */}
      {/* real de casas publicadas.                                    */}
      {/* ---------------------------------------------------------- */}
      {destinos.length > 0 && (
        <section className="mx-auto w-full max-w-6xl px-4 pb-2 pt-12 sm:pt-16">
          <p className="section-kicker">{t('home.popular_kicker')}</p>
          <h2 className="text-2xl font-extrabold text-marino sm:text-3xl">{t('home.popular_title')}</h2>
          <p className="mt-2 text-sm text-texto-suave">{t('home.popular_subtitle')}</p>
          <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {destinos.map((destino) => (
              <li key={destino.province}>
                <button
                  type="button"
                  onClick={() => {
                    setQ(destino.province);
                    setCat('todo');
                    setInclusivo(false);
                    irAlCatalogo();
                  }}
                  className="group relative block h-44 w-full overflow-hidden rounded-2xl border border-borde bg-azul-200 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
                >
                  {destino.foto ? (
                    <img
                      src={destino.foto}
                      alt=""
                      aria-hidden
                      loading="lazy"
                      decoding="async"
                      className="absolute inset-0 h-full w-full object-cover transition duration-300 group-hover:scale-105"
                    />
                  ) : null}
                  <span
                    aria-hidden
                    className="absolute inset-0 bg-gradient-to-t from-[#0F2A4A]/85 via-[#0F2A4A]/25 to-transparent"
                  />
                  <span className="absolute inset-x-0 bottom-0 p-4">
                    <span className="block text-lg font-extrabold text-white">{destino.province}</span>
                    <span className="mt-0.5 block text-xs font-semibold text-white/85">
                      {t('home.popular_houses', { count: destino.count })}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* ---------------------------------------------------------- */}
      {/* Resultados: como mucho 8 lugares en "Todo" y 12 por categoría */}
      {/* ---------------------------------------------------------- */}
      <section
        id="catalogo"
        className="mx-auto w-full max-w-6xl scroll-mt-20 px-4 pb-20 md:pb-24"
      >
        <div className="mb-6 flex flex-wrap items-end justify-between gap-2">
          <div className="min-w-0">
            <p className="section-kicker">{hayFiltro ? 'Catálogo' : 'Alojamientos y servicios'}</p>
            <h2 className="text-2xl font-extrabold text-marino sm:text-3xl">
              {hayFiltro ? resultsTitle(filtros) : 'Destacados en Cuba'}
            </h2>
            <p className="mt-1 text-sm text-texto-suave">
              {businesses === null
                ? 'Cargando publicaciones…'
                : `${filtrados.length} ${filtrados.length === 1 ? 'lugar disponible' : 'lugares disponibles'}`}
            </p>
          </div>
        </div>

        <BusinessGrid
          items={businesses === null ? null : visibles}
          favoritos={favoritos}
          onToggleFavorite={onToggleFavorite}
          error={error}
          emptyTitle="Aún no hay publicaciones en esta categoría"
          emptyBody="Las propuestas nuevas pasan por revisión antes de aparecer aquí. Prueba con otra categoría o explora el catálogo completo."
          emptyCta={{ href: '/alojamientos', label: 'Ver todo el catálogo' }}
        />

        {businesses !== null && visibles.length < destacados.length && (
          <div className="mt-9 flex justify-center">
            <button
              type="button"
              onClick={() => {
                setVerTodo(true);
                irAlCatalogo();
              }}
              className="inline-flex items-center gap-2 rounded-full bg-azul px-6 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-azul-700"
            >
              Ver todo el catálogo
              <span aria-hidden>→</span>
            </button>
          </div>
        )}

        {businesses !== null && (
          <div className="mt-8 flex justify-center">
            <Link href="/alojamientos" className="text-link text-sm">
              Ver todas las casas
              <span aria-hidden>→</span>
            </Link>
          </div>
        )}
      </section>
    </div>
  );
}
