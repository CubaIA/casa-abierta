/**
 * Página pública de respuesta del anfitrión: /disponibilidad/:token
 *
 * El enlace se comparte por WhatsApp o correo. La página no es indexable.
 * Lee la solicitud con la función `lead_host_info` (que solo devuelve la casa,
 * las fechas, los huéspedes y la respuesta) y guarda la respuesta con
 * `lead_host_respond`. Nunca muestra datos del viajero.
 */

import { useEffect, useState } from 'react';
import { Link, useParams } from 'wouter';
import { ArrowLeft, Check, ImageOff, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';

const WHATSAPP_SOPORTE = '5356289645';

interface InfoDisponibilidad {
  title?: string | null;
  check_in?: string | null;
  check_out?: string | null;
  guests?: number | string | null;
  response?: 'yes' | 'no' | string | null;
}

/** Metadatos de la página: título y noindex mientras la vista está montada. */
function useNoindex(): void {
  useEffect(() => {
    document.title = 'Disponibilidad | Casa Abierta Cuba';
    const previo = document.head.querySelector<HTMLMetaElement>('meta[name="robots"]');
    const valorPrevio = previo ? previo.getAttribute('content') : null;
    const meta = previo ?? document.createElement('meta');
    if (!previo) {
      meta.setAttribute('name', 'robots');
      document.head.appendChild(meta);
    }
    meta.setAttribute('content', 'noindex, nofollow');
    return () => {
      if (!previo) meta.remove();
      else if (valorPrevio !== null) meta.setAttribute('content', valorPrevio);
    };
  }, []);
}

function textoDato(valor: unknown): string {
  if (valor === null || valor === undefined) return '—';
  const texto = String(valor).trim();
  return texto || '—';
}

export default function Disponibilidad() {
  const params = useParams<{ token?: string }>();
  const token = (params?.token ?? '').trim();
  useNoindex();

  const [estado, setEstado] = useState<'cargando' | 'listo' | 'error'>('cargando');
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [info, setInfo] = useState<InfoDisponibilidad | null>(null);
  const [respondiendo, setRespondiendo] = useState(false);
  const [errorAccion, setErrorAccion] = useState<string | null>(null);
  const [gracias, setGracias] = useState(false);

  useEffect(() => {
    let cancelado = false;
    setEstado('cargando');
    setErrorCarga(null);
    setInfo(null);
    setErrorAccion(null);
    setGracias(false);

    if (!token) {
      setEstado('listo');
      setInfo(null);
      return;
    }
    if (!supabase) {
      setEstado('error');
      setErrorCarga('No se pudo cargar la solicitud en este momento.');
      return;
    }

    const client = supabase;
    (async () => {
      try {
        const { data, error: errorRpc } = await client.rpc('lead_host_info', { p_token: token });
        if (cancelado) return;
        if (errorRpc) {
          console.warn('[disponibilidad] No se pudo leer la solicitud:', errorRpc.message);
          setEstado('error');
          setErrorCarga('No se pudo cargar la solicitud. Inténtalo de nuevo más tarde.');
          return;
        }
        const datos = (data ?? null) as InfoDisponibilidad | null;
        setInfo(datos && typeof datos === 'object' ? datos : null);
        setEstado('listo');
      } catch (e: unknown) {
        if (cancelado) return;
        console.warn('[disponibilidad] Error inesperado leyendo la solicitud:', e);
        setEstado('error');
        setErrorCarga('No se pudo cargar la solicitud. Inténtalo de nuevo más tarde.');
      }
    })();

    return () => {
      cancelado = true;
    };
  }, [token]);

  async function responder(disponible: boolean) {
    if (respondiendo) return;
    setErrorAccion(null);
    if (!supabase) {
      setErrorAccion('No se pudo guardar tu respuesta. Inténtalo de nuevo más tarde.');
      return;
    }
    setRespondiendo(true);
    try {
      const { data, error: errorRpc } = await supabase.rpc('lead_host_respond', {
        p_token: token,
        p_available: disponible,
      });
      if (errorRpc) {
        console.warn('[disponibilidad] No se pudo guardar la respuesta:', errorRpc.message);
        setErrorAccion('No se pudo guardar tu respuesta. Inténtalo de nuevo más tarde.');
        return;
      }
      if (data === true) {
        setGracias(true);
        return;
      }
      // La función devuelve false si ya había una respuesta o el enlace no existe.
      const { data: datos, error: errorInfo } = await supabase.rpc('lead_host_info', { p_token: token });
      if (!errorInfo && datos && typeof datos === 'object') {
        setInfo(datos as InfoDisponibilidad);
      } else {
        setErrorAccion('No se pudo guardar tu respuesta. Inténtalo de nuevo más tarde.');
      }
    } catch (err) {
      console.warn('[disponibilidad] Error inesperado guardando la respuesta:', err);
      setErrorAccion('No se pudo guardar tu respuesta. Inténtalo de nuevo más tarde.');
    } finally {
      setRespondiendo(false);
    }
  }

  if (estado === 'cargando') {
    return (
      <div className="page-shell">
        <div className="h-44 animate-pulse rounded-2xl bg-azul/10" />
        <div className="mt-4 h-6 w-2/3 animate-pulse rounded-full bg-azul/10" />
        <div className="mt-3 h-4 w-1/2 animate-pulse rounded-full bg-azul/10" />
        <span className="sr-only">Cargando…</span>
      </div>
    );
  }

  if (estado === 'error') {
    return (
      <div className="mx-auto max-w-3xl px-4 pb-24 pt-4">
        <div className="rounded-2xl border border-borde bg-white p-5 shadow-sm" role="alert">
          <p className="text-sm font-semibold text-terracota-700">
            {errorCarga || 'No se pudo cargar la solicitud. Inténtalo de nuevo más tarde.'}
          </p>
          <p className="mt-2 text-sm text-tinta/70">
            Escríbenos por WhatsApp al +53 5 6289645.
          </p>
        </div>
        <Link href="/" className="button-ghost mt-4 inline-flex">
          <ArrowLeft size={16} aria-hidden /> Volver al inicio
        </Link>
      </div>
    );
  }

  if (!info) {
    return (
      <div className="mx-auto max-w-3xl px-4 pb-24 pt-4">
        <div className="rounded-2xl border border-borde bg-white p-5 shadow-sm text-center">
          <ImageOff size={28} aria-hidden className="mx-auto text-tinta/40" />
          <p className="mt-3 text-base font-semibold text-tinta">Este enlace no es válido.</p>
        </div>
        <Link href="/" className="button-ghost mt-4 inline-flex">
          <ArrowLeft size={16} aria-hidden /> Volver al inicio
        </Link>
      </div>
    );
  }

  const casa = textoDato(info.title);
  const entrada = textoDato(info.check_in);
  const salida = textoDato(info.check_out);
  const personas = textoDato(info.guests);

  if (gracias) {
    return (
      <div className="mx-auto max-w-3xl px-4 pb-24 pt-4">
        <div className="rounded-2xl border border-borde bg-white p-5 shadow-sm text-center" role="status">
          <h1 className="text-xl font-bold text-tinta">Disponibilidad</h1>
          <p className="mt-3 text-base font-semibold text-tinta">
            Gracias. Casa Abierta Cuba recibió tu respuesta.
          </p>
        </div>
        <Link href="/" className="button-ghost mt-4 inline-flex">
          <ArrowLeft size={16} aria-hidden /> Volver al inicio
        </Link>
      </div>
    );
  }

  if (info.response === 'yes' || info.response === 'no') {
    return (
      <div className="mx-auto max-w-3xl px-4 pb-24 pt-4">
        <div className="rounded-2xl border border-borde bg-white p-5 shadow-sm" role="status">
          <p className="text-base font-semibold text-tinta">
            {info.response === 'yes'
              ? 'Ya respondiste: Sí tienes disponibilidad'
              : 'Ya respondiste: No tienes disponibilidad'}
          </p>
        </div>
        <Link href="/" className="button-ghost mt-4 inline-flex">
          <ArrowLeft size={16} aria-hidden /> Volver al inicio
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 pb-24 pt-4">
      <div className="overflow-hidden rounded-2xl border border-borde bg-white shadow-sm">
        <div className="p-4 sm:p-5">
          <h1 className="text-xl font-bold text-tinta sm:text-2xl">¿Tienes disponibilidad?</h1>
          <p className="mt-2 text-base font-bold text-azul">{casa}</p>
          <div className="mt-2 grid gap-1 text-sm text-tinta/80 sm:grid-cols-3">
            <p>Llegada: <strong>{entrada}</strong></p>
            <p>Salida: <strong>{salida}</strong></p>
            <p>Huéspedes: <strong>{personas}</strong></p>
          </div>
        </div>
      </div>

      <div className="mt-5 grid gap-3 rounded-2xl border border-borde bg-white p-4 shadow-sm sm:p-5">
        <button
          type="button"
          disabled={respondiendo}
          onClick={() => responder(true)}
          className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-azul px-6 py-4 text-base font-extrabold text-white shadow-sm transition hover:bg-azul-700 disabled:opacity-60"
        >
          <Check size={20} aria-hidden /> Sí, tengo disponibilidad
        </button>
        <button
          type="button"
          disabled={respondiendo}
          onClick={() => responder(false)}
          className="inline-flex w-full items-center justify-center gap-2 rounded-full border-2 border-azul px-6 py-4 text-base font-extrabold text-azul transition hover:bg-azul/5 disabled:opacity-60"
        >
          <X size={20} aria-hidden /> No tengo disponibilidad
        </button>
        {errorAccion && (
          <p className="text-sm font-semibold text-terracota-700" role="alert">
            {errorAccion}
          </p>
        )}
      </div>
    </div>
  );
}
