/**
 * Página pública de confirmación de una solicitud: /confirmar/:id
 *
 * El enlace se comparte por WhatsApp o correo. La página no es indexable.
 * Lee la solicitud con la función `lead_confirm_info` y guarda los nombres,
 * la llegada y la aceptación de la política con `lead_confirm`.
 * No muestra datos privados del anfitrión.
 */

import { useEffect, useState } from 'react';
import { Link, useParams } from 'wouter';
import { ArrowLeft, CalendarCheck, ImageOff } from 'lucide-react';
import { supabase } from '@/lib/supabase';

const WHATSAPP_SOPORTE = '5356289645';

interface InfoConfirmacion {
  title?: string | null;
  check_in?: string | null;
  check_out?: string | null;
  guests?: number | string | null;
  confirmed_at?: string | null;
}

/** Metadatos de la página: título y noindex mientras la vista está montada. */
function useNoindex(): void {
  useEffect(() => {
    document.title = 'Confirmar solicitud | Casa Abierta Cuba';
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

export default function Confirmar() {
  const params = useParams<{ id?: string }>();
  const id = (params?.id ?? '').trim();
  useNoindex();

  const [estado, setEstado] = useState<'cargando' | 'listo' | 'error'>('cargando');
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [info, setInfo] = useState<InfoConfirmacion | null>(null);

  const [nombres, setNombres] = useState('');
  const [llegada, setLlegada] = useState('');
  const [acepto, setAcepto] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmada, setConfirmada] = useState(false);

  useEffect(() => {
    let cancelado = false;
    setEstado('cargando');
    setErrorCarga(null);
    setInfo(null);

    if (!id) {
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
        const { data, error: errorRpc } = await client.rpc('lead_confirm_info', { p_lead_id: id });
        if (cancelado) return;
        if (errorRpc) {
          console.warn('[confirmar] No se pudo leer la solicitud:', errorRpc.message);
          setEstado('error');
          setErrorCarga('No se pudo cargar la solicitud. Inténtalo de nuevo más tarde.');
          return;
        }
        const datos = (data ?? null) as InfoConfirmacion | null;
        setInfo(datos && typeof datos === 'object' ? datos : null);
        setEstado('listo');
      } catch (e: unknown) {
        if (cancelado) return;
        console.warn('[confirmar] Error inesperado leyendo la solicitud:', e);
        setEstado('error');
        setErrorCarga('No se pudo cargar la solicitud. Inténtalo de nuevo más tarde.');
      }
    })();

    return () => {
      cancelado = true;
    };
  }, [id]);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (enviando) return;

    setError(null);
    if (!nombres.trim()) {
      setError('Escribe los nombres completos de quienes viajan.');
      return;
    }
    if (!llegada.trim()) {
      setError('Escribe la fecha y hora de llegada o el número de vuelo.');
      return;
    }
    if (!acepto) {
      setError('Debes aceptar la política de reserva y cancelación.');
      return;
    }
    if (!supabase) {
      setError('No se pudo confirmar la solicitud en este momento. Inténtalo de nuevo más tarde.');
      return;
    }

    setEnviando(true);
    try {
      const { data, error: errorRpc } = await supabase.rpc('lead_confirm', {
        p_lead_id: id,
        p_names: nombres.trim(),
        p_arrival: llegada.trim(),
        p_accept: true,
      });
      if (errorRpc) {
        console.warn('[confirmar] No se pudo guardar la confirmación:', errorRpc.message);
        setError('No se pudo confirmar la solicitud. Revisa los datos e inténtalo de nuevo.');
        return;
      }
      if (data === true) {
        setConfirmada(true);
      } else {
        setError(
          'No se pudo confirmar la solicitud. Puede que ya esté confirmada o que falten datos. Revisa lo escrito e inténtalo de nuevo.',
        );
      }
    } catch (err) {
      console.warn('[confirmar] Error inesperado guardando la confirmación:', err);
      setError('No se pudo confirmar la solicitud. Revisa los datos e inténtalo de nuevo.');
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
          <p className="mt-3 text-base font-semibold text-tinta">
            No encontramos esta solicitud. Escríbenos por WhatsApp al +53 5 6289645.
          </p>
          <a
            href={`https://wa.me/${WHATSAPP_SOPORTE}`}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 inline-flex w-full items-center justify-center rounded-full bg-[#25D366] px-6 py-3 text-base font-extrabold text-white shadow-sm transition hover:bg-[#1EBE5A]"
          >
            Escribir por WhatsApp
          </a>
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

  if (info.confirmed_at) {
    return (
      <div className="mx-auto max-w-3xl px-4 pb-24 pt-4">
        <div className="rounded-2xl border border-borde bg-white p-5 shadow-sm text-center" role="status">
          <h1 className="text-xl font-bold text-tinta">Confirmación de solicitud</h1>
          <p className="mt-3 text-base font-semibold text-tinta">
            Esta solicitud ya está confirmada. Gracias.
          </p>
        </div>
        <Link href="/" className="button-ghost mt-4 inline-flex">
          <ArrowLeft size={16} aria-hidden /> Volver al inicio
        </Link>
      </div>
    );
  }

  if (confirmada) {
    const mensajeWhatsapp =
      `Hola, confirmé mi solicitud en Casa Abierta Cuba. Casa: ${casa}. ` +
      `Entrada: ${entrada}. Salida: ${salida}. Personas: ${personas}. ` +
      `Nombres: ${nombres.trim()}. Llegada: ${llegada.trim()}`;
    const enlaceWhatsapp = `https://wa.me/${WHATSAPP_SOPORTE}?text=${encodeURIComponent(mensajeWhatsapp)}`;

    return (
      <div className="mx-auto max-w-3xl px-4 pb-24 pt-4">
        <div className="rounded-2xl border border-borde bg-white p-5 shadow-sm" role="status">
          <h1 className="text-lg font-extrabold text-azul">Solicitud confirmada</h1>
          <p className="mt-2 text-sm text-tinta/75">
            {casa} · Entrada: {entrada} · Salida: {salida} · Personas: {personas}
          </p>
          <p className="mt-3 text-base font-semibold text-tinta">
            Gracias. Guardamos tus fechas 24 horas mientras la casa responde. Te escribiremos para el siguiente paso.
          </p>
          <a
            href={enlaceWhatsapp}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 inline-flex w-full items-center justify-center rounded-full bg-[#25D366] px-6 py-3.5 text-base font-extrabold text-white shadow-lg shadow-[#25D366]/25 transition hover:bg-[#1EBE5A]"
          >
            Avisar por WhatsApp
          </a>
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
          <h1 className="text-xl font-bold text-tinta sm:text-2xl">Confirma los datos de tu solicitud</h1>
          <p className="mt-2 text-base font-bold text-azul">{casa}</p>
          <div className="mt-2 grid gap-1 text-sm text-tinta/80 sm:grid-cols-3">
            <p>Entrada: <strong>{entrada}</strong></p>
            <p>Salida: <strong>{salida}</strong></p>
            <p>Personas: <strong>{personas}</strong></p>
          </div>
        </div>
      </div>

      <form onSubmit={enviar} className="relative mt-5 grid gap-3 rounded-2xl border border-borde bg-white p-4 shadow-sm sm:p-5">
        <label className="block">
          <span className="field-label">Nombres completos de quienes viajan</span>
          <textarea
            className="field-input"
            rows={3}
            required
            maxLength={500}
            value={nombres}
            onChange={(e) => setNombres(e.target.value)}
          />
        </label>

        <label className="block">
          <span className="field-label">Fecha y hora de llegada o número de vuelo</span>
          <input
            className="field-input"
            type="text"
            required
            maxLength={160}
            value={llegada}
            onChange={(e) => setLlegada(e.target.value)}
          />
        </label>

        <label className="flex items-start gap-2 text-sm text-tinta/80">
          <input
            type="checkbox"
            required
            checked={acepto}
            onChange={(e) => setAcepto(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0"
          />
          <span>
            Acepto la{' '}
            <Link href="/politica-de-cancelacion" className="font-semibold text-azul underline hover:text-azul-700">
              política de reserva y cancelación
            </Link>
          </span>
        </label>

        {error && (
          <p className="text-sm font-semibold text-terracota-700" role="alert">
            {error}
          </p>
        )}

        <div className="rounded-2xl border-2 border-verde-700/40 bg-verde/10 px-4 py-4 text-center">
          <p className="text-sm font-semibold text-verde-700">
            Tu solicitud no es una reserva garantizada hasta que la confirmes. Si no confirmas en 24 horas, las fechas se liberan.
          </p>
        </div>

        <div>
          <button type="submit" className="button-primary w-full" disabled={enviando}>
            <CalendarCheck size={18} aria-hidden /> {enviando ? 'Confirmando…' : 'Confirmar mi solicitud'}
          </button>
        </div>
      </form>
    </div>
  );
}
