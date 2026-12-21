/**
 * Página pública de solicitud de reserva: /reservar/:id
 *
 * Se abre directo desde un enlace (campañas de WhatsApp, redes o correo) sin
 * pasar por la ficha. Muestra solo los datos públicos del alojamiento: nombre,
 * foto principal, provincia y precio. Nunca la dirección exacta, el teléfono
 * ni el correo del anfitrión.
 *
 * Al enviar guarda la solicitud en `public.leads` como `pending` con el origen
 * de la campaña (`utm_source`) o `reserva_link`. El trigger de notificaciones
 * que ya existe en la tabla avisa al anfitrión por su cuenta.
 */

import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'wouter';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, CalendarCheck, ImageOff, MapPin, ShieldCheck } from 'lucide-react';
import type { Business } from '@/lib/types';
import { getBusiness } from '@/lib/marketplace';
import { crearLead } from '@/lib/leads';
import { origenReservaLink, utmSource } from '@/lib/leadSource';
import { firstPhoto, photoTransform } from '@/lib/images';
import { formatPrice } from '@/components/BusinessCard';
import { CampoTrampa } from '@/components/CampoTrampa';
import { Seo } from '@/components/Seo';
import { AvisoError } from '@/components/AvisoError';
import { SUPPORT_WHATSAPP, whatsappLink } from '@/lib/whatsapp';
import {
  MENSAJE_LIMITE,
  esEnvioAutomatico,
  puedeEnviar,
  registrarEnvio,
  validarEnlaces,
  validarNombre,
} from '@/lib/antiSpam';

const CORREO_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
/** WhatsApp: mínimo 8 dígitos, sin letras ni símbolos raros de más. */
const MIN_DIGITOS_WHATSAPP = 8;

/** Quita los parámetros de seguimiento de una ruta interna y los conserva. */
function conUtm(ruta: string): string {
  if (typeof window === 'undefined') return ruta;
  const busqueda = window.location.search;
  return busqueda && busqueda.length > 1 ? `${ruta}${busqueda}` : ruta;
}

function hoyIso(): string {
  return new Date().toISOString().slice(0, 10);
}

interface Formulario {
  nombre: string;
  whatsapp: string;
  email: string;
  entrada: string;
  salida: string;
  personas: string;
  mensaje: string;
}

const FORMULARIO_INICIAL: Formulario = {
  nombre: '',
  whatsapp: '',
  email: '',
  entrada: '',
  salida: '',
  personas: '2',
  mensaje: '',
};

/** Ocupación de una habitación de la solicitud. */
interface Habitacion {
  adultos: number;
  ninos: number;
}

const MAX_HABITACIONES = 10;
const HABITACION_INICIAL: Habitacion = { adultos: 2, ninos: 0 };

export default function Reservar() {
  return <FormularioReserva />;
}

/**
 * Mismo formulario, con el id ya resuelto por propiedad.
 *
 * Lo usa el enlace corto `/r/:slug`: muestra esta misma página sin cambiar la
 * URL del navegador. En `/reservar/:id` el id se lee de la ruta.
 */
export function FormularioReserva({ businessId }: { businessId?: string } = {}) {
  const params = useParams<{ id: string }>();
  const id = businessId ?? params?.id ?? '';
  const { t } = useTranslation();

  const [business, setBusiness] = useState<Business | null>(null);
  const [estado, setEstado] = useState<'cargando' | 'listo' | 'error'>('cargando');
  const [errorCarga, setErrorCarga] = useState<string | null>(null);

  const [form, setForm] = useState<Formulario>(FORMULARIO_INICIAL);
  const [habitaciones, setHabitaciones] = useState<Habitacion[]>([{ ...HABITACION_INICIAL }]);
  const [pais, setPais] = useState('');
  const [trampa, setTrampa] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enviada, setEnviada] = useState(false);
  const [leadId, setLeadId] = useState<string | null>(null);
  const abiertoEn = useRef(Date.now());

  /* Ocupación: las habitaciones mandan. El total sigue alimentando
   * `form.personas`, que es la columna `guests` de la solicitud. */
  const totalAdultos = habitaciones.reduce((suma, h) => suma + h.adultos, 0);
  const totalNinos = habitaciones.reduce((suma, h) => suma + h.ninos, 0);
  const totalHuespedes = totalAdultos + totalNinos;

  useEffect(() => {
    const texto = String(totalHuespedes);
    setForm((prev) => (prev.personas === texto ? prev : { ...prev, personas: texto }));
  }, [totalHuespedes]);

  function cambiarNumeroHabitaciones(total: number) {
    const cuantas = Math.min(Math.max(total, 1), MAX_HABITACIONES);
    setHabitaciones((prev) => {
      if (cuantas === prev.length) return prev;
      if (cuantas < prev.length) return prev.slice(0, cuantas);
      return [
        ...prev,
        ...Array.from({ length: cuantas - prev.length }, () => ({ ...HABITACION_INICIAL })),
      ];
    });
  }

  function cambiarOcupacion(indice: number, campo: 'adultos' | 'ninos', valor: number) {
    setHabitaciones((prev) => prev.map((h, i) => (i === indice ? { ...h, [campo]: valor } : h)));
  }

  // Origen de la campaña: se fija al abrir la página y no cambia al escribir.
  const [source] = useState(() => origenReservaLink());
  const [utm] = useState(() => utmSource());

  useEffect(() => {
    let cancelado = false;
    setEstado('cargando');
    getBusiness(id)
      .then((b) => {
        if (cancelado) return;
        if (!b) {
          setEstado('error');
          setErrorCarga('No encontramos ese alojamiento. Puede que ya no esté publicado.');
          return;
        }
        setBusiness(b);
        setEstado('listo');
      })
      .catch((e: unknown) => {
        if (cancelado) return;
        setEstado('error');
        setErrorCarga(e instanceof Error ? e.message : 'No se pudo cargar el alojamiento.');
      });
    return () => {
      cancelado = true;
    };
  }, [id]);

  useEffect(() => {
    if (business?.name) document.title = `${t('reserva.title')} · ${business.name} | Casa Abierta Cuba`;
    else document.title = `${t('reserva.title')} | Casa Abierta Cuba`;
  }, [business?.name, t]);

  const campo = (clave: keyof Formulario) => ({
    value: form[clave],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm((prev) => ({ ...prev, [clave]: e.target.value })),
  });

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (enviando || !business) return;

    if (esEnvioAutomatico(trampa, abiertoEn.current)) {
      // Robot: se muestra el éxito normal sin guardar nada.
      setError(null);
      setEnviada(true);
      return;
    }

    const errorNombre = validarNombre(form.nombre);
    if (errorNombre) return setError(String(t('reserva.err_name')));

    if (!CORREO_VALIDO.test(form.email.trim())) return setError(String(t('reserva.err_email')));

    if (form.whatsapp.replace(/\D/g, '').length < MIN_DIGITOS_WHATSAPP) {
      return setError(String(t('reserva.err_phone')));
    }

    if (!form.entrada || !form.salida) return setError(String(t('reserva.err_dates')));
    if (!(new Date(form.salida) > new Date(form.entrada))) {
      return setError(String(t('reserva.err_order')));
    }

    if (pais.trim().length < 2) return setError(String(t('reserva.err_country')));

    const personas = Number.parseInt(form.personas, 10);
    if (!Number.isFinite(personas) || personas < 1 || personas > 20) {
      return setError(String(t('reserva.err_guests')));
    }

    const errorEnlaces = validarEnlaces(form.mensaje);
    if (errorEnlaces) return setError(errorEnlaces);

    if (!puedeEnviar('solicitudes')) return setError(MENSAJE_LIMITE);

    /* Desglose de habitaciones y país: van dentro de `message`, que es el
     * único campo libre de la tabla `leads`. */
    const desglose = habitaciones
      .map((h, i) => `Hab. ${i + 1}: ${h.adultos} adulto(s), ${h.ninos} niño(s)`)
      .join(' | ');
    const mensajeCompleto = [
      `Habitaciones: ${habitaciones.length} (${desglose})`,
      `País: ${pais.trim()}`,
      form.mensaje.trim(),
    ]
      .filter((linea) => linea.length > 0)
      .join('\n');

    setEnviando(true);
    setError(null);
    try {
      const idCreado = await crearLead({
        businessId: business.id,
        hostId: business.owner_id ?? null,
        fullName: form.nombre,
        email: form.email,
        phone: form.whatsapp,
        checkIn: form.entrada,
        checkOut: form.salida,
        guests: personas,
        budget: '',
        message: mensajeCompleto,
        source,
      });
      setLeadId(idCreado);
      registrarEnvio('solicitudes');
      setEnviada(true);
    } catch (err) {
      // El error llega con texto útil (tabla ausente, RLS, red).
      setError(err instanceof Error ? err.message : String(t('reserva.err_send')));
    } finally {
      setEnviando(false);
    }
  }

  if (estado === 'cargando') {
    return (
      <div className="page-shell">
        <div className="h-44 animate-pulse rounded-2xl bg-azul/10" />
        <div className="mt-4 h-6 w-2/3 animate-pulse rounded-full bg-azul/10" />
        <div className="mt-3 h-4 w-1/2 animate-pulse rounded-full bg-azul/10" />
        <span className="sr-only">{t('common.loading')}</span>
      </div>
    );
  }

  if (estado === 'error' || !business) {
    return (
      <div className="page-shell">
        <AvisoError mensaje={errorCarga} />
        <Link href={conUtm('/alojamientos')} className="button-ghost mt-4 inline-flex">
          <ArrowLeft size={16} aria-hidden /> {t('reserva.back_catalog')}
        </Link>
      </div>
    );
  }

  const foto = firstPhoto(business, { skipFirstLogoWhenAvailable: true });
  const precioVisible = formatPrice(business);
  const precio = precioVisible ?? String(t('reserva.no_price'));
  // Casa completa: el precio es por toda la casa, no por habitación.
  const esCasaCompleta = business.price_unit === 'casa_completa';
  // Solo alojamiento con precio por noche usa "por habitación / noche", igual que en la ficha.
  const esHabitacionPorNoche =
    business.service_type === 'alojamiento' && business.price_unit === 'noche';
  /* Precio estimado: noches x precio por noche x habitaciones. */
  const precioNoche =
    typeof business.price_amount === 'number' && business.price_amount > 0 ? business.price_amount : null;
  const moneda = business.price_currency || 'USD';
  const noches = (() => {
    if (!form.entrada || !form.salida) return 0;
    const entrada = new Date(form.entrada).getTime();
    const salida = new Date(form.salida).getTime();
    return salida > entrada ? Math.round((salida - entrada) / 86_400_000) : 0;
  })();
  /* Casa completa: noches x precio, sin multiplicar por las habitaciones. */
  const totalEstimado =
    precioNoche !== null && noches > 0
      ? precioNoche * noches * (esCasaCompleta ? 1 : habitaciones.length)
      : null;
  const lugar = [business.municipality, business.province].filter(Boolean).join(', ');
  const rutaSeo = `/reservar/${business.id}`;
  const mensajeWhatsapp = String(t('reserva.whatsapp_message', { house: business.name }));
  const enlaceWhatsapp = whatsappLink(SUPPORT_WHATSAPP, mensajeWhatsapp);

  return (
    <div className="mx-auto max-w-3xl px-4 pb-24 pt-4">
      <Seo
        title={`${t('reserva.title')} · ${business.name} | Casa Abierta Cuba`}
        description={String(t('reserva.seo_description', { house: business.name, place: lugar }))}
        path={rutaSeo}
        image={foto ? foto : null}
      />

      <Link
        href={conUtm(`/negocio/${business.id}`)}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-azul hover:underline"
      >
        <ArrowLeft size={16} aria-hidden /> {t('reserva.view_listing')}
      </Link>

      {/* Datos públicos: foto principal, nombre, provincia y precio. */}
      <div className="mt-3 overflow-hidden rounded-2xl border border-borde bg-white shadow-sm">
        <div className="aspect-[4/3] w-full bg-superficie sm:aspect-[16/9]">
          {foto ? (
            <img
              src={photoTransform(foto, 900, 70)}
              alt={`${business.name}`}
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
            <div className="grid h-full w-full place-items-center text-white/60">
              <ImageOff size={34} aria-hidden />
            </div>
          )}
        </div>
        <div className="p-4 sm:p-5">
          <h1 className="text-xl font-bold text-tinta sm:text-2xl">{business.name}</h1>
          <p className="mt-1 inline-flex items-center gap-1.5 text-sm text-tinta/70">
            <MapPin size={15} aria-hidden className="shrink-0 text-verde-700" />
            {lugar || '—'}
          </p>
          <p className="mt-2 text-base font-bold text-tinta">
            {esCasaCompleta && precioVisible ? (
              <>
                {t('reserva.whole_house')}{' '}
                <span className="text-azul">{precio}</span>{' '}
                <span className="ml-1 text-sm font-semibold text-tinta/60">{t('reserva.whole_house_night')}</span>
              </>
            ) : (
              <>
                <span className="text-azul">{precio}</span>
                {precioVisible && (
                  <span className="ml-1 text-sm font-semibold text-tinta/60">
                    {esHabitacionPorNoche ? t('ficha.per_room_night') : t('reserva.per_night')}
                  </span>
                )}
              </>
            )}
          </p>
        </div>
      </div>

      {enviada ? (
        <div className="mt-5 rounded-2xl border border-borde bg-white p-5 shadow-sm" role="status">
          <h2 className="text-lg font-extrabold text-azul">{t('reserva.success_title')}</h2>
          <p className="mt-2 text-sm text-tinta/75">{business.name} · {lugar}</p>
          <p className="mt-2 text-sm text-tinta/75">
            Te escribiremos para confirmar los nombres completos y la hora de llegada. Con esa confirmación guardamos tus fechas 24 horas.
          </p>
          {leadId && (
            <Link
              href={`/confirmar/${leadId}`}
              className="mt-4 inline-flex w-full items-center justify-center rounded-full border border-azul px-6 py-3 text-base font-extrabold text-azul transition hover:bg-azul/5"
            >
              Confirmar mis datos ahora
            </Link>
          )}
          <a
            href={enlaceWhatsapp}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 inline-flex w-full items-center justify-center rounded-full bg-[#25D366] px-6 py-3.5 text-base font-extrabold text-white shadow-lg shadow-[#25D366]/25 transition hover:bg-[#1EBE5A]"
          >
            {t('reserva.whatsapp_button')}
          </a>
          <div className="mt-3 flex flex-wrap gap-3">
            <Link href={conUtm(`/negocio/${business.id}`)} className="button-ghost inline-flex">
              {t('reserva.view_listing')}
            </Link>
            <Link href={conUtm('/alojamientos')} className="button-ghost inline-flex">
              {t('reserva.back_catalog')}
            </Link>
          </div>
        </div>
      ) : (
        <form onSubmit={enviar} className="relative mt-5 grid gap-3 rounded-2xl border border-borde bg-white p-4 shadow-sm sm:grid-cols-2 sm:p-5">
          <CampoTrampa id="reserva-website" valor={trampa} onCambio={setTrampa} />
          {utm && <input type="hidden" name="utm_source" value={utm} readOnly />}
          <p className="sm:col-span-2 text-sm text-tinta/65">{t('reserva.intro')}</p>

          {/* Pasos: Solicitud > Confirmación > Coordinación. */}
          <ol className="sm:col-span-2 mt-1 grid grid-cols-3 gap-2 text-center">
            {[
              String(t('reserva.step_request')),
              String(t('reserva.step_confirm')),
              String(t('reserva.step_coord')),
            ].map((paso, i) => (
              <li key={paso} className="rounded-xl border border-borde bg-superficie/60 px-2 py-3">
                <span className="mx-auto grid h-7 w-7 place-items-center rounded-full bg-azul text-xs font-extrabold text-white">
                  {i + 1}
                </span>
                <span className="mt-1.5 block text-xs font-bold text-tinta">{paso}</span>
              </li>
            ))}
          </ol>

          <label className="sm:col-span-2">
            <span className="field-label">{t('reserva.name')}</span>
            <input className="field-input" type="text" required maxLength={120} autoComplete="name" {...campo('nombre')} />
          </label>

          <label>
            <span className="field-label">{t('reserva.whatsapp')}</span>
            <input
              className="field-input"
              type="tel"
              required
              inputMode="tel"
              maxLength={40}
              autoComplete="tel"
              placeholder="+53 5 1234567"
              {...campo('whatsapp')}
            />
          </label>

          <label>
            <span className="field-label">{t('reserva.email')}</span>
            <input className="field-input" type="email" required maxLength={160} autoComplete="email" {...campo('email')} />
          </label>

          <label>
            <span className="field-label">{t('reserva.check_in')}</span>
            <input className="field-input" type="date" required min={hoyIso()} {...campo('entrada')} />
          </label>

          <label>
            <span className="field-label">{t('reserva.check_out')}</span>
            <input className="field-input" type="date" required min={form.entrada || hoyIso()} {...campo('salida')} />
          </label>

          {/* Habitaciones: cantidad y ocupación de cada una. */}
          <div className="sm:col-span-2">
            <label className="block">
              <span className="field-label">{t('reserva.rooms')}</span>
              <select
                className="field-input"
                value={habitaciones.length}
                onChange={(e) => cambiarNumeroHabitaciones(Number.parseInt(e.target.value, 10))}
              >
                {Array.from({ length: MAX_HABITACIONES }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>

            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {habitaciones.map((h, i) => (
                <div key={i} className="rounded-xl border border-borde bg-white p-3">
                  <p className="text-sm font-bold text-tinta">{t('reserva.room', { n: i + 1 })}</p>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <label>
                      <span className="field-label">{t('reserva.adults')}</span>
                      <select
                        className="field-input"
                        value={h.adultos}
                        onChange={(e) => cambiarOcupacion(i, 'adultos', Number.parseInt(e.target.value, 10))}
                      >
                        {Array.from({ length: 10 }, (_, k) => k + 1).map((n) => (
                          <option key={n} value={n}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      <span className="field-label">{t('reserva.children')}</span>
                      <select
                        className="field-input"
                        value={h.ninos}
                        onChange={(e) => cambiarOcupacion(i, 'ninos', Number.parseInt(e.target.value, 10))}
                      >
                        {Array.from({ length: 11 }, (_, k) => k).map((n) => (
                          <option key={n} value={n}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <label>
            <span className="field-label">{t('reserva.country')}</span>
            <input
              className="field-input"
              type="text"
              required
              maxLength={60}
              autoComplete="country-name"
              value={pais}
              onChange={(e) => setPais(e.target.value)}
            />
          </label>

          <label>
            <span className="field-label">{t('reserva.guests_total')}</span>
            <input className="field-input" type="number" inputMode="numeric" readOnly value={totalHuespedes} />
          </label>

          {/* Resumen de ocupación y precio estimado. */}
          <div className="sm:col-span-2 rounded-2xl border border-borde bg-superficie/70 p-4">
            <p className="text-sm font-extrabold text-tinta">{t('reserva.summary_title')}</p>
            <p className="mt-1 text-sm font-semibold text-tinta/75">
              {noches > 0
                ? String(
                    t('reserva.summary_occupancy', {
                      nights: noches,
                      rooms: habitaciones.length,
                      adults: totalAdultos,
                      children: totalNinos,
                    }),
                  )
                : String(t('reserva.summary_empty'))}
            </p>
            <p className="mt-2 text-lg font-extrabold text-azul">
              {totalEstimado !== null
                ? `${String(t('reserva.estimated_price'))}: ${totalEstimado.toLocaleString()} ${moneda}`
                : String(t('reserva.price_confirm'))}
            </p>
            {totalEstimado !== null && (
              <p className="mt-1 text-xs text-tinta/55">
                {String(
                  t(esCasaCompleta ? 'reserva.estimated_note_whole_house' : 'reserva.estimated_note', {
                    price: precioNoche,
                    nights: noches,
                    rooms: habitaciones.length,
                  }),
                )}
              </p>
            )}
          </div>

          <label className="sm:col-span-2">
            <span className="field-label">{t('reserva.message')}</span>
            <textarea
              className="field-input"
              rows={3}
              maxLength={1000}
              placeholder={String(t('reserva.message_placeholder'))}
              {...campo('mensaje')}
            />
          </label>

          {error && (
            <p className="sm:col-span-2 text-sm font-semibold text-terracota-700" role="alert">
              {error}
            </p>
          )}

          <div className="sm:col-span-2 rounded-2xl border-2 border-verde-700/40 bg-verde/10 px-4 py-4 text-center">
            <p className="text-base font-extrabold text-verde-700">{t('reserva.nothing_to_pay')}</p>
          </div>

          <div className="sm:col-span-2">
            <p className="mb-2 text-xs text-tinta/55">
              Tu solicitud no es una reserva garantizada hasta que la confirmes. Si no confirmas en 24 horas, las fechas se liberan.{' '}
              <Link href="/politica-de-cancelacion" className="font-semibold text-azul underline hover:text-azul-700">
                Política de reserva y cancelación
              </Link>
            </p>
            <button type="submit" className="button-primary w-full" disabled={enviando}>
              <CalendarCheck size={18} aria-hidden /> {enviando ? t('reserva.sending') : t('reserva.submit')}
            </button>
            <p className="mt-2 inline-flex items-start gap-1.5 text-xs text-tinta/55">
              <ShieldCheck size={14} aria-hidden className="mt-0.5 shrink-0 text-verde-700" />
              {t('reserva.privacy')}
            </p>
          </div>
        </form>
      )}
    </div>
  );
}
