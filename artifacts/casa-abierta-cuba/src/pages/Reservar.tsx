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
  const [trampa, setTrampa] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enviada, setEnviada] = useState(false);
  const abiertoEn = useRef(Date.now());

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

    const personas = Number.parseInt(form.personas, 10);
    if (!Number.isFinite(personas) || personas < 1 || personas > 20) {
      return setError(String(t('reserva.err_guests')));
    }

    const errorEnlaces = validarEnlaces(form.mensaje);
    if (errorEnlaces) return setError(errorEnlaces);

    if (!puedeEnviar('solicitudes')) return setError(MENSAJE_LIMITE);

    setEnviando(true);
    setError(null);
    try {
      await crearLead({
        businessId: business.id,
        hostId: business.owner_id ?? null,
        fullName: form.nombre,
        email: form.email,
        phone: form.whatsapp,
        checkIn: form.entrada,
        checkOut: form.salida,
        guests: personas,
        budget: '',
        message: form.mensaje,
        source,
      });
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
  const precio = formatPrice(business) ?? String(t('reserva.no_price'));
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
            <span className="text-azul">{precio}</span>
            {formatPrice(business) && <span className="ml-1 text-sm font-semibold text-tinta/60">{t('reserva.per_night')}</span>}
          </p>
        </div>
      </div>

      {enviada ? (
        <div className="mt-5 rounded-2xl border border-borde bg-white p-5 shadow-sm" role="status">
          <h2 className="text-lg font-extrabold text-azul">{t('reserva.success_title')}</h2>
          <p className="mt-2 text-sm text-tinta/75">{business.name} · {lugar}</p>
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

          <label>
            <span className="field-label">{t('reserva.guests')}</span>
            <input className="field-input" type="number" inputMode="numeric" required min={1} max={20} {...campo('personas')} />
          </label>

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

          <div className="sm:col-span-2">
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
