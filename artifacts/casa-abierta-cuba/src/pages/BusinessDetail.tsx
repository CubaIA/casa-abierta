import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'wouter';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  Bath,
  BedDouble,
  CalendarCheck,
  Bike,
  Car,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Flag,
  Heart,
  ImageOff,
  Images,
  Info,
  Languages,
  MapPin,
  Pencil,
  Share2,
  ShieldCheck,
  Sparkles,
  Star,
  Users,
  UtensilsCrossed,
  Wifi,
  X,
} from 'lucide-react';
import type { Business, Review } from '@/lib/types';
import { useAuth } from '@/lib/auth';
import { firstPhoto, photoTransform, resolvePhotos } from '@/lib/images';
import { formatPrice } from '@/components/BusinessCard';
import { ProfileAvatar } from '@/components/ProfileAvatar';
import { AvisoError } from '@/components/AvisoError';
import { FormularioResena } from '@/components/FormularioResena';
import { SolicitudReserva } from '@/components/SolicitudReserva';
import { SelloVerificado } from '@/components/SelloVerificado';
import { IconosServicios } from '@/components/IconosServicios';
import { adminGetUserAvatarUrl } from '@/lib/avatars';
import { supabase } from '@/lib/supabase';
import { Seo } from '@/components/Seo';
import { absoluteUrl, businessPath, DEFAULT_OG_IMAGE } from '@/lib/site';

import {
  createReport,
  getBusiness,
  getBusinessOwnerId,
  listFavoriteIds,
  listReviews,
  toggleFavorite,
  SERVICE_TYPES,
} from '@/lib/marketplace';

/* Cada amenidad lleva su propio icono según lo que dice el texto: los idiomas
 * nunca deben heredar iconos de camas, baños o coches por el orden del array. */
type AmenidadTipo = 'idioma' | 'recomendado' | 'detalle';
interface Amenidad {
  texto: string;
  tipo: AmenidadTipo;
}

/** Minúsculas y sin tildes, para comparar y deduplicar textos. */
function normalizarTexto(valor: string): string {
  return valor
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Reduce las categorías reales de la BD (service_type, tourism_category,
 * category) a las cuatro familias que usa la ficha. Lo que no sea
 * alojamiento, gastronomía o transporte (guías, tours, servicios) se trata
 * como experiencia: nunca recibe reglas de check-in de una casa.
 */
function familiaDeServicio(business: Business): 'alojamiento' | 'gastronomia' | 'transporte' | 'experiencia' {
  const crudo = normalizarTexto(
    [business.service_type, business.tourism_category, business.category].filter(Boolean).join(' '),
  );
  if (/gastronom|restaurant|paladar|cafeteria|comida|cocina/.test(crudo)) return 'gastronomia';
  if (/transport|taxi|traslado|chofer|alquiler de auto|renta de auto|renta de carro/.test(crudo)) return 'transporte';
  if (/alojamiento|hostal|hospedaje|villa|apartamento|habitacion|casa/.test(crudo)) return 'alojamiento';
  return 'experiencia';
}

/** Texto de una sola línea, sin espacios repetidos y acotado para SEO. */
function recortarTexto(texto: string, maximo: number): string {
  const limpio = texto.replace(/\s+/g, ' ').trim();
  if (limpio.length <= maximo) return limpio;
  const corte = limpio.slice(0, maximo);
  const ultimoEspacio = corte.lastIndexOf(' ');
  return `${(ultimoEspacio > 0 ? corte.slice(0, ultimoEspacio) : corte).replace(/[.,;:]$/, '')}…`;
}

function iconoDeAmenidad(amenidad: Amenidad) {
  if (amenidad.tipo === 'idioma') return Languages;
  if (amenidad.tipo === 'recomendado') return Users;
  const t = normalizarTexto(amenidad.texto);
  if (/\bwifi\b|\binternet\b|\bwi-fi\b/.test(t)) return Wifi;
  if (/\bbanos?\b|\bduchas?\b|agua caliente|\baseo\b/.test(t)) return Bath;
  if (/\bcamas?\b|\bhabitacion|\bdormitorio\b|\bsuite\b|\blitera\b/.test(t)) return BedDouble;
  if (/desayuno|\bcomidas?\b|\bcenas?\b|almuerzo|\bmenu\b|cocina|restaurant|cafeteria/.test(t)) return UtensilsCrossed;
  if (/\btaxis?\b|traslado|\btransporte\b|recogida|\bautos?\b|\bcarros?\b|\bvehiculo\b|chofer/.test(t)) return Car;
  if (/bici/.test(t)) return Bike;
  if (/terraza|jardin|playa|piscina|vista|aire acondicionado|ubicaci|malecon|parqueo|estacionamiento/.test(t)) return MapPin;
  if (/familia|grupo|pareja|ninos|capacidad|huesped/.test(t)) return Users;
  return Check;
}

export default function BusinessDetail() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? '';
  const [, navigate] = useLocation();
  const { userId } = useAuth();
  const { t } = useTranslation();

  const [business, setBusiness] = useState<Business | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [reviewerAvatars, setReviewerAvatars] = useState<Record<string, string | null>>({});
  const [favorite, setFavorite] = useState(false);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [avatarLoadError, setAvatarLoadError] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);
  /** Dueño del negocio (solo con sesión): habilita «Editar mi ficha». */
  const [ownerId, setOwnerId] = useState<string | null>(null);

  const [reportOpen, setReportOpen] = useState(false);

  const [reportReason, setReportReason] = useState('');
  const [reportSent, setReportSent] = useState(false);

  /* Hooks de la galería SIEMPRE en la parte superior: nunca después de un
   * early return. Si se declaran tras `if (status...) return`, React lanza
   * el error #310 ("Rendered more hooks than during the previous render")
   * y la página queda en blanco. */
  const [galeriaAbierta, setGaleriaAbierta] = useState(false);
  const [fotoActual, setFotoActual] = useState<number | null>(null);

  const load = useCallback(async () => {
    setStatus('loading');
    try {
      const b = await getBusiness(id);
      if (!b) {
        setStatus('error');
        setErrorMessage('No encontramos ese negocio. Puede que haya sido retirado del catálogo.');
        return;
      }
      setBusiness(b);
      const reviewsList = await listReviews(id);
      setReviews(reviewsList);
      if (userId && reviewsList.length > 0) {
        const owners = new Set<string>(
          reviewsList.map((r) => r.reviewer_id ?? r.user_id ?? '').filter(Boolean),
        );
        const fetched: Record<string, string | null> = {};
        if (supabase) {
          for (const ownerId of owners) {
            try {
              fetched[ownerId] = await adminGetUserAvatarUrl(ownerId);
            } catch {
              fetched[ownerId] = null;
            }
          }
        }
        setReviewerAvatars(fetched);
        setAvatarLoadError(null);
      }
      if (userId) {
        const ids = await listFavoriteIds(userId);
        setFavorite(ids.includes(id));
      }
      setStatus('ready');
    } catch (e) {
      setStatus('error');
      setErrorMessage(e instanceof Error ? e.message : 'Error cargando el negocio');
    }
  }, [id, userId]);

  useEffect(() => {
    if (!id) return;
    void load();
  }, [id, load]);

  /* Solo con sesión se consulta el dueño (`owner_id` es privado para anon). */
  useEffect(() => {
    if (!userId || !id) {
      setOwnerId(null);
      return;
    }
    let vivo = true;
    getBusinessOwnerId(id)
      .then((owner) => {
        if (vivo) setOwnerId(owner);
      })
      .catch(() => {
        if (vivo) setOwnerId(null);
      });
    return () => {
      vivo = false;
    };
  }, [id, userId]);

  /** Recarga solo las reseñas tras publicar una: evita el parpadeo de `load`. */
  const recargarResenas = useCallback(async () => {
    try {
      setReviews(await listReviews(id));
    } catch (e) {
      setErrorMessage(e instanceof Error ? e.message : 'No se pudieron recargar las reseñas');
    }
  }, [id]);

  useEffect(() => {
    if (!business?.name) return;
    // Título único por ficha: nombre del negocio + ciudad cuando existe.
    document.title = `${business.name}${business.municipality ? ` en ${business.municipality}` : ''} | Casa Abierta Cuba`;
  }, [business?.name, business?.municipality]);

  async function onFavorite() {
    if (!userId) {
      navigate('/entrar');
      return;
    }
    try {
      const next = await toggleFavorite(userId, id);
      setFavorite(next);
    } catch (e) {
      setErrorMessage(e instanceof Error ? e.message : 'No se pudo actualizar el favorito');
    } finally {
      // Consistencia local rápida aunque el servidor falle en algún entorno:
      // volvemos a calcular el estado desde el backend cuando hay sesión.
      if (userId && business) {
        try {
          const ids = await listFavoriteIds(userId);
          setFavorite(ids.includes(id));
        } catch {
          /* sin efecto */
        }
      }
    }
  }

  async function onShare() {
    const url = typeof window !== 'undefined' ? window.location.href : '';
    try {
      if (navigator.share) {
        await navigator.share({ title: business?.name ?? 'Casa Abierta Cuba', url });
      } else {
        await navigator.clipboard.writeText(url);
      }
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2200);
    } catch {
      /* el usuario canceló el diálogo o el portapapeles no está disponible */
    }
  }

  async function onReport(e: React.FormEvent) {
    e.preventDefault();
    if (!userId) {
      navigate('/entrar');
      return;
    }
    try {
      await createReport({ reporterId: userId, targetType: 'business', targetId: id, reason: reportReason.trim() });
      setReportSent(true);
      setReportReason('');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'No se pudo enviar el reporte');
    }
  }

  if (status === 'loading') {
    return (
      <div className="mx-auto max-w-5xl px-4 py-6">
        <div className="h-[280px] animate-pulse rounded-2xl bg-azul/10 sm:h-[420px]" />
        <div className="mt-6 h-8 w-2/3 animate-pulse rounded-full bg-azul/10" />
        <div className="mt-3 h-4 w-1/2 animate-pulse rounded-full bg-azul/10" />
        <span className="sr-only">Cargando ficha…</span>
      </div>
    );
  }

  if (status === 'error' || !business) {
    return (
      <div className="page-shell">
        <AvisoError mensaje={errorMessage} />
        <button className="button-ghost mt-4" onClick={() => navigate('/')}>
          <ArrowLeft size={16} /> Volver al catálogo
        </button>
      </div>
    );
  }

  const avg = reviews.length > 0 ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length : null;
  const favoritoEntreHuespedes = avg !== null && avg >= 4.8;
  const tipoLabel =
    SERVICE_TYPES.find((s) => s.value === business?.service_type)?.label ??
    (business?.service_type ?? '').charAt(0).toUpperCase() + (business?.service_type ?? '').slice(1);
  const precioNumero = formatPrice(business);
  const precio = precioNumero ?? String(t('ficha.price_on_request'));
  const esAlojamiento = business.service_type === 'alojamiento';
  // Casa completa: el precio es por toda la casa, no por habitación.
  const esCasaCompleta = business.price_unit === 'casa_completa';
  // Solo el dueño del negocio ve el botón para editar su ficha.
  const esPropietario = Boolean(userId && ownerId && ownerId === userId);
  const unidad = business.service_type === 'alojamiento' ? 'por noche' : 'precio orientativo';
  const foto = firstPhoto(business, { skipFirstLogoWhenAvailable: true });
  const fotosValidas = resolvePhotos(business);

  /* --- Metadatos de la ficha: descripción, canonical, Open Graph y JSON-LD --- */
  const ciudadSeo = [business.municipality, business.province].filter(Boolean).join(', ');
  const precioSeo = formatPrice(business);
  const descripcionSeo = recortarTexto(
    [
      `${tipoLabel}${ciudadSeo ? ` en ${ciudadSeo}` : ''}.`,
      String(business.description ?? '').trim(),
      precioSeo ? `${precioSeo}${unidad ? ` ${unidad}` : ''}.` : '',
      'Solicita tu reserva directo con el anfitrión en Casa Abierta Cuba.',
    ]
      .filter(Boolean)
      .join(' '),
    300,
  );
  const rutaSeo = businessPath(business.id);
  const imagenSeo = foto ? absoluteUrl(foto) : null;

  /* Datos de Supabase blindados: cualquier campo puede venir null/vacío.
   * Todos los split/join trabajan sobre strings o arrays ya validados. */
  /* El anfitrión es el dueño del negocio, nunca la persona con sesión: si el
   * anuncio no publica `host_name` se usa un texto genérico. */
  const nombreAnfitrion = String(business?.host_name ?? '').trim();
  const historiaAnfitrion = String(business?.host_story ?? '').trim();
  const nombreCompuesto = nombreAnfitrion || String(business?.name ?? '');
  const iniciales = nombreCompuesto
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  const detalles = String(business?.experience_details ?? '');
  const idiomas = Array.isArray(business?.languages) ? business.languages : [];
  const recomendados = Array.isArray(business?.recommended_for) ? business.recommended_for : [];
  /* El horario puede ser texto libre o JSON ({check_in, check_out}). */
  const schedule = (() => {
    const bruto = typeof business?.schedule === 'string' ? business.schedule.trim() : '';
    if (!bruto.startsWith('{')) return bruto;
    try {
      const h = JSON.parse(bruto) as { check_in?: unknown; check_out?: unknown };
      const hora = (v: unknown) => (typeof v === 'string' ? v.slice(0, 5) : '');
      const entrada = hora(h.check_in);
      const salida = hora(h.check_out);
      if (entrada && salida) return `Check-in ${entrada} · Check-out ${salida}`;
      if (entrada) return `Check-in ${entrada}`;
      if (salida) return `Check-out ${salida}`;
      return '';
    } catch {
      return bruto;
    }
  })();

  /* Idiomas sin duplicados («Español» y «español» son el mismo idioma). */
  const idiomasUnicos = (() => {
    const vistos = new Set<string>();
    const lista: string[] = [];
    for (const idioma of idiomas) {
      const limpio = String(idioma ?? '').trim();
      if (!limpio) continue;
      const clave = normalizarTexto(limpio);
      if (vistos.has(clave)) continue;
      vistos.add(clave);
      lista.push(limpio);
    }
    return lista;
  })();

  /* «Habla X» / «Idiomas: X» escritos dentro de los detalles no se repiten:
   * los idiomas ya salen de `languages` con su icono propio. */
  const esLineaDeIdioma = (texto: string) => /^(habla\b|idiomas?\s*:)/i.test(texto);

  const amenidades: Amenidad[] = (() => {
    const vistos = new Set<string>();
    const lista: Amenidad[] = [];
    const agregar = (texto: string, tipo: AmenidadTipo) => {
      const limpio = texto.replace(/\s+/g, ' ').trim();
      if (!limpio) return;
      const clave = normalizarTexto(limpio);
      if (vistos.has(clave)) return;
      vistos.add(clave);
      lista.push({ texto: limpio, tipo });
    };
    detalles
      .split('·')
      .map((s) => s.trim())
      .filter((s) => s && !esLineaDeIdioma(s))
      .forEach((s) => agregar(s, 'detalle'));
    idiomasUnicos.forEach((idioma) => agregar(`Habla ${idioma}`, 'idioma'));
    recomendados.forEach((r) => agregar(`Ideal para ${r}`, 'recomendado'));
    return lista;
  })();

  /* Datos de la ficha: solo lo que existe en la BD. */
  const lugar = [business.municipality, business.province].filter(Boolean).join(', ');
  const descripcionFicha = String(business?.description ?? '').trim();
  const datosClave: Amenidad[] = (() => {
    const lista: Amenidad[] = [];
    const busca = (re: RegExp) =>
      amenidades.find((a) => a.tipo === 'detalle' && re.test(a.texto))?.texto?.trim() ?? '';
    const capacidad = busca(/capacidad|hu[eé]sped|personas?\b/i);
    const aire = busca(/aire acondicionado|\ba\/c\b/i);
    const bano = busca(/ba[ñn]o privado/i);
    if (capacidad) lista.push({ texto: capacidad, tipo: 'detalle' });
    else {
      /* Respaldo: la capacidad suele estar escrita en la descripción. */
      const m = descripcionFicha.match(/(?:hasta\s+)?(\d{1,2})\s*(hu[eé]sped(?:es)?|personas)/i);
      if (m) lista.push({ texto: `${m[1]} ${/personas/i.test(m[2]) ? 'personas' : 'huéspedes'}`, tipo: 'detalle' });
    }
    if (aire) lista.push({ texto: aire, tipo: 'detalle' });
    else if (/aire acondicionado|\ba\/c\b/i.test(descripcionFicha)) {
      lista.push({ texto: 'Aire acondicionado', tipo: 'detalle' });
    }
    if (bano) lista.push({ texto: bano, tipo: 'detalle' });
    else if (/ba[ñn]o privado/i.test(descripcionFicha)) {
      lista.push({ texto: 'Baño privado', tipo: 'detalle' });
    }
    if (idiomasUnicos.length > 0) {
      lista.push({ texto: `${t('ficha.languages')}: ${idiomasUnicos.join(', ')}`, tipo: 'idioma' });
    }
    return lista;
  })();

  /* Reglas de visita según la familia de servicio: solo el alojamiento tiene
   * check-in y check-out. Taxis, guías y experiencias muestran su horario o
   * un texto de coordinación con el anfitrión. */
  const familia = familiaDeServicio(business);

  /* Datos estructurados: los alojamientos se anuncian como LodgingBusiness. */
  const jsonLdSeo =
    familia === 'alojamiento'
      ? {
          '@context': 'https://schema.org',
          '@type': 'LodgingBusiness',
          name: business.name,
          description: descripcionSeo,
          url: absoluteUrl(rutaSeo),
          image: imagenSeo ?? absoluteUrl(DEFAULT_OG_IMAGE),
          address: {
            '@type': 'PostalAddress',
            ...(business.municipality ? { addressLocality: business.municipality } : {}),
            ...(business.province ? { addressRegion: business.province } : {}),
            addressCountry: 'CU',
          },
          ...(precioSeo ? { priceRange: precioSeo } : {}),
        }
      : null;
  const bloquesLoQueDebesSaber: string[] = (() => {
    switch (familia) {
      case 'alojamiento':
        /* Solo el horario real: si la ficha no lo tiene, no se muestra nada. */
        return schedule ? [schedule] : [];
      case 'transporte':
        return [
          schedule ||
            'Servicio de transporte privado. Coordina la recogida y el horario directamente con el anfitrión.',
        ];
      case 'gastronomia':
        return [schedule || 'Horario: Consultar directamente con el anfitrión'];
      default:
        return [
          schedule ||
            'Experiencia guiada. Coordina el punto de encuentro y los detalles directamente con el anfitrión.',
        ];
    }
  })();

  const subtitulo = [
    `${tipoLabel} en ${business.municipality || '—'}, ${business.province || '—'}`,
    (recomendados.length > 0 ? `Ideal para ${recomendados.join(', ')}` : null) ?? null,
  ]
    .filter(Boolean)
    .join(' · ');

  function abrirGaleriaEn(indice: number) {
    setFotoActual(indice);
    setGaleriaAbierta(true);
  }

  function cerrarGaleria() {
    setGaleriaAbierta(false);
    setFotoActual(null);
  }

  function fotoPrevia() {
    if (fotoActual === null) return;
    setFotoActual((fotoActual > 0 ? fotoActual - 1 : fotosValidas.length - 1));
  }

  function fotoSiguiente() {
    if (fotoActual === null) return;
    setFotoActual((fotoActual < fotosValidas.length - 1 ? fotoActual + 1 : 0));
  }  return (
    <div className="mx-auto max-w-5xl px-4 pb-24 pt-3">
      <Seo
        title={`${business.name}${business.municipality ? ` en ${business.municipality}` : ''} | Casa Abierta Cuba`}
        description={descripcionSeo}
        path={rutaSeo}
        image={imagenSeo}
        type="article"
        jsonLd={jsonLdSeo}
      />
      {/* ---------------------------------------------------------- */}
      {/* Galería superior                                            */}
      {/* ---------------------------------------------------------- */}
      <div className="relative overflow-hidden rounded-2xl bg-white shadow-sm">
        <div className="aspect-[4/3] w-full bg-superficie sm:aspect-[16/9]">
          {foto ? (
            <img
              src={photoTransform(foto, 1200, 70)}
              alt={`Foto de ${business.name}`}
              loading="eager"
              decoding="async"
              className="h-full w-full object-cover"
              onError={(e) => {
                const el = e.currentTarget as HTMLImageElement;
                if (el.dataset.originalFallback === '1') return;
                el.dataset.originalFallback = '1';
                el.src = foto;
              }}
            />
          ) : (
            <div className="grid h-full w-full place-items-center bg-superficie text-azul/45">
              <ImageOff size={44} aria-hidden />
            </div>
          )}
        </div>
        {fotosValidas.length > 0 && (
          <button
            type="button"
            onClick={() => abrirGaleriaEn(0)}
            className="absolute bottom-3 right-3 z-10 inline-flex items-center gap-2 rounded-full bg-white/95 px-4 py-2 text-sm font-bold text-azul shadow-sm ring-1 ring-borde transition hover:bg-white"
          >
            <Images size={16} aria-hidden /> {t('ficha.view_all_photos', { count: fotosValidas.length })}
          </button>
        )}

        <button
          type="button"
          onClick={() => navigate('/')}
          className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-2 text-sm font-semibold text-azul shadow transition hover:bg-white"
        >
          <ArrowLeft size={17} aria-hidden /> Volver
        </button>

        <div className="absolute right-3 top-3 flex items-center gap-2">
          <button
            type="button"
            onClick={() => void onShare()}
            aria-label="Compartir esta publicación"
            className="grid h-10 w-10 place-items-center rounded-full bg-white/95 text-azul shadow transition hover:bg-white"
          >
            {copiado ? <Check size={18} aria-hidden /> : <Share2 size={18} aria-hidden />}
          </button>
          <button
            type="button"
            onClick={() => void onFavorite()}
            aria-pressed={favorite}
            aria-label={favorite ? 'Quitar de favoritos' : 'Guardar en favoritos'}
            className="grid h-10 w-10 place-items-center rounded-full bg-white/95 text-azul shadow transition hover:bg-white"
          >
            <Heart size={18} aria-hidden className={favorite ? 'fill-[#FF385C] text-[#FF385C]' : ''} />
          </button>
        </div>
        {copiado && (
          <p className="absolute bottom-16 left-1/2 z-20 -translate-x-1/2 rounded-full bg-black/75 px-3 py-1 text-xs font-semibold text-white">
            Enlace copiado
          </p>
        )}
      </div>

      {/* ---------------------------------------------------------- */}
      {/* Información principal                                       */}
      {/* ---------------------------------------------------------- */}
      <div className="mt-5">
        <h1 className="text-2xl font-bold text-marino sm:text-3xl">{business.name || 'Negocio'}</h1>
        {lugar && (
          <p className="mt-1 inline-flex items-center gap-1.5 text-sm font-bold text-[#334155]">
            <MapPin size={15} aria-hidden className="shrink-0 text-verde-700" />
            {lugar}
          </p>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-2 text-sm">
          {/* Sello de calidad de la plataforma: solo si el admin verificó el negocio. */}
          <SelloVerificado verified={business?.verified === true} variant="full" />
          {/* Solo con sello Y documentación legal validada por el admin. */}
          {business?.verified === true && business?.legal_validated === true && (
            <p className="w-full text-xs font-semibold text-verde-700">
              ✓ Documentación legal y permisos revisados por el equipo de Casa Abierta Cuba
            </p>
          )}
          {/* Sin reseñas no se anuncia «Nuevo»: solo se pinta la puntuación. */}
          {avg !== null && (
            <span className="inline-flex items-center gap-1 font-bold text-marino">
              <Star size={14} className="fill-yellow-400 text-yellow-400" aria-hidden />
              {avg.toFixed(2)}
            </span>
          )}
          {avg !== null && (
            <span className="flex items-center gap-0.5 text-dorado" aria-hidden>
              {Array.from({ length: 5 }, (_, i) => (
                <Star key={i} size={13} className={i < Math.round(avg) ? 'fill-dorado' : 'opacity-25'} />
              ))}
            </span>
          )}
          {reviews.length > 0 && (
            <span className="text-tinta/60">
              · {reviews.length} reseña{reviews.length === 1 ? '' : 's'}
            </span>
          )}
          {favoritoEntreHuespedes && (
            <span className="inline-flex items-center gap-1 rounded-full bg-arena px-2.5 py-1 text-xs font-bold text-azul-700">
              <Sparkles size={12} aria-hidden /> Favorito entre huéspedes
            </span>
          )}
          {(business?.lgbt_friendly ?? false) && (
            <span className="rounded-full bg-verde/10 px-2.5 py-1 text-xs font-bold text-verde-700">
              LGBTQ+ friendly
            </span>
          )}
        </div>
      </div>

      {/* Datos clave: solo los que existen. */}
      {datosClave.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 rounded-xl border border-[#EEF2F7] bg-white px-4 py-3 text-sm shadow-sm">
          {datosClave.map((d, i) => {
            const Icon = iconoDeAmenidad(d);
            return (
              <li key={`dato-${i}`} className="inline-flex items-center gap-2 font-bold text-tinta">
                <Icon size={16} aria-hidden className="shrink-0 text-azul-600" />
                {d.texto}
              </li>
            );
          })}
        </ul>
      )}

      {/* Precio y solicitud de reserva. */}
      <div className="mt-4 rounded-xl border border-[#EEF2F7] bg-white p-4 shadow-sm sm:p-5">
        <p className="text-lg font-bold text-tinta">
          {precioNumero ? (
            esCasaCompleta ? (
              <>
                {t('ficha.whole_house')} <span className="text-marino">{precioNumero}</span>{' '}
                {t('ficha.whole_house_night')}
              </>
            ) : (
              <>
                {t('ficha.price_from')} <span className="text-marino">{precioNumero}</span>{' '}
                {esAlojamiento ? t('ficha.per_room_night') : ''}
              </>
            )
          ) : (
            precio
          )}
        </p>
        <Link
          href={`/reservar/${business.id}`}
          className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-azul px-6 py-3 text-base font-bold text-white transition hover:bg-azul-700 sm:w-auto"
        >
          <CalendarCheck size={18} aria-hidden /> {t('ficha.request_booking')}
        </Link>
        {esPropietario && (
          <Link
            href={`/anfitrion?editar=${encodeURIComponent(business.id)}`}
            className="button-ghost mt-3 inline-flex w-full justify-center gap-2 font-bold sm:ml-2 sm:w-auto"
          >
            <Pencil size={16} aria-hidden /> Editar mi ficha
          </Link>
        )}
        <p className="mt-2 text-xs text-tinta/60">{t('ficha.privacy')}</p>
      </div>

      {/* Descripción. */}
      {descripcionFicha && (
        <section className="mt-6">
          <h2 className="text-lg font-bold text-marino">{t('ficha.about')}</h2>
          <p className="mt-2 whitespace-pre-line text-base font-medium leading-relaxed text-[#334155]">
            {descripcionFicha}
          </p>
        </section>
      )}

      {/* Lo que ofrece: cuadrícula de dos columnas, sin duplicados. */}
      {amenidades.length > 0 && (
        <section className="mt-6">
          <h2 className="text-lg font-bold text-marino">{t('ficha.what_it_offers')}</h2>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {amenidades.map((a, i) => {
              const Icon = iconoDeAmenidad(a);
              return (
                <li
                  key={`ofrece-${i}`}
                  className="flex items-start gap-3 rounded-xl border border-[#EEF2F7] bg-white px-3 py-2.5 text-sm font-medium text-[#334155] shadow-sm"
                >
                  <Icon size={18} aria-hidden className="mt-0.5 shrink-0 text-azul-600" />
                  <span>{a.texto}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Información práctica: tarjetas con icono y solo los datos reales. */}
      {(schedule || Number(business.capacity ?? 0) > 0) && (
        <section className="mt-6">
          <h2 className="text-lg font-bold text-marino">{t('ficha.practical_info')}</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {schedule && (
              <div className="flex items-start gap-3 rounded-xl border border-[#EEF2F7] bg-white p-4 shadow-sm">
                <CalendarCheck size={20} aria-hidden className="mt-0.5 shrink-0 text-azul" />
                <div>
                  <p className="text-[11px] font-extrabold uppercase tracking-wide text-[#334155]">
                    {t('ficha.check_in_out')}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-marino">{schedule}</p>
                </div>
              </div>
            )}
            {Number(business.capacity ?? 0) > 0 && (
              <div className="flex items-start gap-3 rounded-xl border border-[#EEF2F7] bg-white p-4 shadow-sm">
                <Users size={20} aria-hidden className="mt-0.5 shrink-0 text-azul" />
                <div>
                  <p className="text-[11px] font-extrabold uppercase tracking-wide text-[#334155]">
                    {t('ficha.capacity')}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-marino">
                    {business.capacity} {t('ficha.guests')}
                  </p>
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      <hr className="my-6 border-borde" />

      {/* Anfitrión */}
      <div className="flex items-center gap-4">
        <div
          aria-hidden
          className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-azul text-lg font-bold text-white"
        >
          {iniciales || 'CA'}
        </div>
        <div className="min-w-0">
          <p className="font-bold text-tinta">
            Anfitrión: {nombreAnfitrion || 'Anfitrión de Casa Abierta'}
          </p>
          <p className="text-sm text-tinta/70">
            {(business?.verified ?? false) || favoritoEntreHuespedes ? 'SuperAnfitrión' : 'Anfitrión local'} · Casa Abierta Cuba
          </p>
          <p className="text-xs text-tinta/55">
            Índice de respuesta: rápido · Responde por la plataforma
          </p>
        </div>
      </div>

      {/* ---------------------------------------------------------- */}
      {/* Secciones desplegables                                      */}
      {/* ---------------------------------------------------------- */}
      <div className="mt-8 divide-y divide-borde border-y border-borde">
        <Desplegable titulo="Conoce al anfitrión" abierto>
          {/* La biografía sale de `host_story` (o su alias `host_bio`), nunca de
              `description` ni de las amenidades: mezclar ambas era el cruce que
              mostraba la descripción de la habitación como historia. */}
          {historiaAnfitrion ? (
            <p className="leading-relaxed text-tinta/85">{historiaAnfitrion}</p>
          ) : (
            <p className="text-tinta/60">Este anfitrión todavía no ha escrito su historia.</p>
          )}
          {detalles && (
            <>
              <p className="mt-4 text-xs font-extrabold uppercase tracking-wide text-[#334155]">
                Detalles de la experiencia
              </p>
              <p className="mt-1 leading-relaxed text-tinta/75">{detalles}</p>
            </>
          )}
          <p className="mt-3 text-sm text-tinta/60">
            <Languages size={14} aria-hidden className="mr-1 inline" />
            {idiomasUnicos.length > 0 ? `Idiomas: ${idiomasUnicos.join(', ')}` : 'Idiomas: español'}
          </p>
        </Desplegable>

        {bloquesLoQueDebesSaber.length > 0 && (
          <Desplegable titulo="Lo que debes saber">
            <div className="rounded-xl border border-borde bg-white p-4 shadow-sm">
              <div className="space-y-3 text-sm text-tinta/85">
                {bloquesLoQueDebesSaber.map((bloque) => (
                  <p key={bloque} className="leading-relaxed text-tinta/70">
                    {bloque}
                  </p>
                ))}
              </div>
            </div>
          </Desplegable>
        )}

        <Desplegable titulo="A dónde irás">
          <div className="relative h-52 overflow-hidden rounded-xl border border-arena-2 bg-[#e8eef2]">
            <div
              aria-hidden
              className="absolute inset-0 opacity-60"
              style={{
                backgroundImage:
                  'linear-gradient(#c9d8e2 1px, transparent 1px), linear-gradient(90deg, #c9d8e2 1px, transparent 1px)',
                backgroundSize: '32px 32px',
              }}
            />
            <div className="absolute inset-0 grid place-items-center">
              <div className="flex flex-col items-center gap-1 rounded-xl bg-white/90 px-4 py-3 text-center shadow">
                <MapPin size={22} aria-hidden className="text-azul" />
                <p className="text-sm font-bold text-marino">
                  {business.municipality}, {business.province}
                </p>
                <p className="text-xs text-tinta/60">La ubicación exacta se comparte al confirmar la solicitud</p>
              </div>
            </div>
          </div>
        </Desplegable>
      </div>

      {/* ---------------------------------------------------------- */}
      {/* Reseñas                                                     */}
      {/* ---------------------------------------------------------- */}
      <section className="mt-8" aria-label="Reseñas">
        {avatarLoadError && (
          <p className="mb-2 text-xs text-red-600" role="status">
            No se pudieron cargar algunas fotos de los reseñantes.
          </p>
        )}
        <h2 className="inline-flex items-center gap-2 text-lg font-bold text-tinta">
          <Star size={18} className="fill-yellow-400 text-yellow-400" aria-hidden />
          {reviews.length > 0
            ? `${avg !== null ? `${avg.toFixed(2)} · ` : ''}${reviews.length} reseña${reviews.length === 1 ? '' : 's'}`
            : 'Reseñas'}
        </h2>
        {reviews.length === 0 ? (
          <p className="mt-2 text-sm text-tinta/60">Aún no hay reseñas para este negocio.</p>
        ) : (
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {reviews.map((r) => {
              const autorId = r.reviewer_id ?? r.user_id ?? '';
              /* El nombre sale siempre de la columna de la reseña, sin joins. */
              const nombre = (r.author_name ?? '').trim();
              return (
              <li key={r.id} className="rounded-2xl border border-[#EEF2F7] bg-white p-4 shadow-sm">
                <div className="flex items-center gap-3">
                  <ProfileAvatar
                    avatarUrl={autorId ? reviewerAvatars[autorId] ?? null : null}
                    userId={autorId}
                    size={36}
                    upload={false}
                  />
                  <div>
                    <p className="text-sm font-bold text-marino">{nombre || 'Visitante'}</p>
                    <div className="flex items-center gap-0.5 text-dorado" aria-label={`${r.rating} de 5`}>
                      {Array.from({ length: 5 }, (_, i) => (
                        <Star key={i} size={13} className={i < r.rating ? 'fill-dorado' : 'opacity-25'} />
                      ))}
                    </div>
                    <p className="mt-1.5 text-sm font-medium text-[#334155]">{r.comment || 'Reseña breve'}</p>
                  </div>
                </div>
              </li>
              );
            })}
          </ul>
        )}

        <FormularioResena businessId={id} onEnviada={recargarResenas} />
      </section>

      {/* Contacto directo con el anfitrión (se mantiene igual). */}
      <div className="mt-8">
        <SolicitudReserva business={business} />
      </div>

      {/* Reportar */}
      <div className="mt-6">
        <button
          className="inline-flex items-center gap-1 text-sm font-semibold text-terracota-600 hover:underline"
          onClick={() => setReportOpen((v) => !v)}
        >
          <Flag size={14} /> Reportar esta publicación
        </button>
        {reportOpen &&
          (reportSent ? (
            <p className="form-success">Reporte enviado. El equipo de Casa Abierta lo revisará.</p>
          ) : (
            <form onSubmit={onReport} className="panel mt-3">
              <label className="field-label" htmlFor="report-reason">¿Qué está mal en esta publicación?</label>
              <textarea
                id="report-reason"
                className="field-input"
                rows={3}
                required
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                placeholder="Describe el problema (fotos engañosas, datos falsos, etc.)"
              />
              <button className="button-primary mt-3" type="submit">Enviar reporte</button>
            </form>
          ))}
      </div>

      {errorMessage && status === 'ready' && <AvisoError mensaje={errorMessage} className="mt-4" />}

      {/* Galería modal ligera */}
      {galeriaAbierta && fotoActual !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Galería de fotos de ${business?.name ?? ''}`}
          className="fixed inset-0 z-50 bg-black/90 p-4 backdrop-blur-sm"
          onClick={cerrarGaleria}
        >
          <button
            type="button"
            onClick={cerrarGaleria}
            className="absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-2 text-sm font-semibold text-azul shadow transition hover:bg-white"
            aria-label="Cerrar galería"
          >
            <X size={16} />
            Cerrar
          </button>

          <div
            className="relative mx-auto w-full max-w-4xl"
            onClick={(e) => e.stopPropagation()}
          >
            {fotosValidas.length === 0 ? (
              <div className="mx-auto h-[70vh] flex items-center justify-center text-white/70">
                <ImageOff size={40} className="mb-3" />
                <p className="text-sm">Sin fotos disponibles</p>
              </div>
            ) : (
              <>
                <div className="overflow-hidden rounded-xl bg-azul-900">
                  {fotoActual > 0 && (
                    <button
                      type="button"
                      onClick={fotoPrevia}
                      className="absolute left-2 top-1/2 -translate-y-1/2 z-10 grid h-10 w-10 place-items-center rounded-full bg-white/80 text-azul shadow transition hover:bg-white"
                      aria-label="Foto anterior"
                    >
                      <ChevronLeft size={20} />
                    </button>
                  )}

                  <img
                    src={fotosValidas[fotoActual]}
                    alt={`Foto ${fotoActual + 1} de ${business?.name ?? ''}`}
                    loading="lazy"
                    decoding="async"
                    className="h-[70vh] w-full object-contain"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).style.opacity = '0.3';
                    }}
                  />

                  {fotoActual < fotosValidas.length - 1 && (
                    <button
                      type="button"
                      onClick={fotoSiguiente}
                      className="absolute right-2 top-1/2 -translate-y-1/2 z-10 grid h-10 w-10 place-items-center rounded-full bg-white/80 text-azul shadow transition hover:bg-white"
                      aria-label="Foto siguiente"
                    >
                      <ChevronRight size={20} />
                    </button>
                  )}
                </div>

                <div className="mt-3 flex items-center justify-between text-sm">
                  <p className="text-tinta/70">
                    Foto {fotoActual + 1} de {fotosValidas.length}
                  </p>
                  <button
                    type="button"
                    onClick={cerrarGaleria}
                    className="rounded-full bg-white/90 px-4 py-1.5 text-azul font-semibold shadow transition hover:bg-white"
                  >
                    <X size={14} />
                    Cerrar
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Sección desplegable                                                 */
/* ------------------------------------------------------------------ */

function Desplegable({
  titulo,
  abierto = false,
  children,
}: {
  titulo: string;
  abierto?: boolean;
  children: React.ReactNode;
}) {
  return (
    <details className="group py-4" open={abierto}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-base font-extrabold text-marino">
        <span className="inline-flex items-center gap-2">
          <ShieldCheck size={17} aria-hidden className="text-azul-600" />
          {titulo}
        </span>
        <ChevronDown
          size={20}
          aria-hidden
          className="shrink-0 text-tinta/50 transition-transform group-open:rotate-180"
        />
      </summary>
      <div className="mt-3 text-sm">{children}</div>
    </details>
  );
}
