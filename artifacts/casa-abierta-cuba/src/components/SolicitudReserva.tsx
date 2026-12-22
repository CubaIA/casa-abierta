import { useRef, useState } from 'react';
import { CalendarCheck, CalendarDays, HelpCircle, Shield, X } from 'lucide-react';
import { Link } from 'wouter';
import type { Business } from '@/lib/types';
import { crearLead } from '@/lib/leads';
import { supabase } from '@/lib/supabase';
import { CampoTrampa } from './CampoTrampa';
import {
  MENSAJE_LIMITE,
  esEnvioAutomatico,
  puedeEnviar,
  registrarEnvio,
  validarEnlaces,
  validarNombre,
} from '@/lib/antiSpam';

const MENSAJE_EXITO =
  '¡Gracias! Tu solicitud ha sido enviada. Nos pondremos en contacto contigo muy pronto para confirmar la disponibilidad.';

const CORREO_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Una línea de `partner_links` con los enlaces clickables y el texto tal cual. */
function LineaPartner({ linea }: { linea: string }) {
  const partes = linea.split(/(\s+)/);
  return (
    <p className="break-words">
      {partes.map((parte, i) =>
        /^https?:\/\/\S+$/i.test(parte) ? (
          <a
            key={i}
            href={parte}
            target="_blank"
            rel="noopener noreferrer"
            className="text-link break-all underline"
          >
            {parte}
          </a>
        ) : (
          <span key={i}>{parte}</span>
        ),
      )}
    </p>
  );
}

interface Formulario {
  nombre: string;
  email: string;
  telefono: string;
  llegada: string;
  salida: string;
  huespedes: string;
  presupuesto: string;
  mensaje: string;
}

const FORMULARIO_VACIO: Formulario = {
  nombre: '',
  email: '',
  telefono: '',
  llegada: '',
  salida: '',
  huespedes: '2',
  presupuesto: '',
  mensaje: '',
};

/**
 * Solicitud de reserva de la ficha pública.
 *
 * Sustituye al contacto directo por WhatsApp: el viajero deja sus datos y
 * fechas, la solicitud se guarda en `leads` como `pending` y el anfitrión la
 * atiende desde su panel. No hace falta cuenta ni sesión.
 */
export function SolicitudReserva({ business }: { business: Business }) {
  const [abierto, setAbierto] = useState(false);
  const [form, setForm] = useState<Formulario>(FORMULARIO_VACIO);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enviada, setEnviada] = useState(false);
  const [leadId, setLeadId] = useState<string | null>(null);
  // Antispam: campo trampa oculto y momento en que se abrió el formulario.
  const [trampa, setTrampa] = useState('');
  const abiertoEn = useRef(Date.now());
  // Enlaces privados del partner: llegan por RPC tras crear la solicitud.
  const [partnerLinks, setPartnerLinks] = useState('');
  const enlacesPartner = partnerLinks.trim();

  const campo = (clave: keyof Formulario) => ({
    value: form[clave],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm((prev) => ({ ...prev, [clave]: e.target.value })),
  });

  function abrir() {
    setError(null);
    setEnviada(false);
    setPartnerLinks('');
    setTrampa('');
    abiertoEn.current = Date.now();
    setAbierto(true);
  }

  /** Pide los enlaces privados del partner con el id de la solicitud recién creada.
   *  La columna no viaja en la ficha: solo esta RPC la entrega. Si falla, no
   *  se muestra el bloque. */
  async function cargarEnlacesPartner(lead: string) {
    if (!supabase) return;
    try {
      const { data, error } = await supabase.rpc('get_partner_links', { p_lead_id: lead });
      if (error) {
        console.warn('[leads] No se pudieron leer los enlaces del partner:', error.message);
        return;
      }
      if (typeof data === 'string') setPartnerLinks(data);
    } catch (err) {
      console.warn('[leads] Error inesperado leyendo los enlaces del partner:', err);
    }
  }

  function cerrar() {
    setAbierto(false);
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (enviando) return;

    // Envío automático (trampa rellena o menos de 4 s): se ignora en silencio
    // y se muestra el éxito normal, sin guardar nada en la base de datos.
    if (esEnvioAutomatico(trampa, abiertoEn.current)) {
      setForm(FORMULARIO_VACIO);
      setTrampa('');
      setLeadId(null);
      setError(null);
      setEnviada(true);
      return;
    }

    const errorNombre = validarNombre(form.nombre);
    if (errorNombre) return setError(errorNombre);
    if (!CORREO_VALIDO.test(form.email.trim())) return setError('Escribe un correo electrónico válido.');
    const errorEnlaces = validarEnlaces(form.mensaje);
    if (errorEnlaces) return setError(errorEnlaces);
    if (form.telefono.replace(/\D/g, '').length < 6) return setError('Escribe un teléfono o WhatsApp de contacto.');
    if (!form.llegada || !form.salida) return setError('Indica la fecha de llegada y la de salida.');
    if (form.salida < form.llegada) return setError('La fecha de salida no puede ser anterior a la de llegada.');
    const huespedes = Number.parseInt(form.huespedes, 10);
    if (!Number.isFinite(huespedes) || huespedes < 1) return setError('Indica cuántos huéspedes viajan.');
    if (!puedeEnviar('solicitudes')) return setError(MENSAJE_LIMITE);

    setEnviando(true);
    setError(null);
    try {
      const nuevoLead = await crearLead({
        businessId: business.id,
        hostId: business.owner_id ?? null,
        fullName: form.nombre,
        email: form.email,
        phone: form.telefono,
        checkIn: form.llegada,
        checkOut: form.salida,
        guests: huespedes,
        budget: form.presupuesto,
        message: form.mensaje,
      });
      registrarEnvio('solicitudes');
      setLeadId(nuevoLead);
      setForm(FORMULARIO_VACIO);
      setTrampa('');
      setEnviada(true);
      void cargarEnlacesPartner(nuevoLead);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo enviar la solicitud.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <section id="contacto" className="mt-8 scroll-mt-24 rounded-2xl border border-arena-2 bg-white p-5 sm:p-6">
      <h2 className="inline-flex items-center gap-2 text-lg font-extrabold text-azul">
        <CalendarCheck size={18} aria-hidden /> Reserva directo con el anfitrión
      </h2>
      <p className="mt-1 text-sm text-tinta/65">
        Cuéntanos tus fechas y cuántos viajan. El anfitrión recibe tu solicitud y te escribe para confirmar la
        disponibilidad y el precio. No necesitas cuenta.
      </p>

      <button
        type="button"
        onClick={abrir}
        className="mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-azul px-6 py-4 text-base font-extrabold text-white shadow-lg shadow-azul/25 transition hover:bg-azul-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-azul"
      >
        <CalendarCheck size={20} aria-hidden /> Solicitar Reserva
      </button>

      <p className="mt-2 text-xs text-tinta/55">
        Tu solicitud no es una reserva garantizada hasta que la confirmes. Si no confirmas en 24 horas, las fechas se liberan.
      </p>

      {/* Bloque de confianza: enlaces rápidos a las páginas de ayuda. */}
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <Link
          href="/seguridad"
          className="inline-flex items-center gap-1.5 font-semibold text-verde-700 hover:underline"
        >
          <Shield size={15} aria-hidden /> Verificado CA
        </Link>
        <Link
          href="/politica-de-cancelacion"
          className="inline-flex items-center gap-1.5 font-semibold text-tinta/80 hover:underline"
        >
          <CalendarDays size={15} aria-hidden /> Política de reserva
        </Link>
        <Link
          href="/faq"
          className="inline-flex items-center gap-1.5 font-semibold text-tinta/80 hover:underline"
        >
          <HelpCircle size={15} aria-hidden /> Preguntas frecuentes
        </Link>
      </div>

      <p className="mt-2 text-xs text-tinta/55">
        Te contactamos por correo o WhatsApp para confirmar fechas y condiciones.
      </p>

      {abierto && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Solicitud de reserva"
          className="fixed inset-0 z-50 overflow-y-auto bg-tinta/60 p-4"
          onClick={cerrar}
        >
          <div
            className="mx-auto my-6 w-full max-w-xl rounded-2xl bg-white p-5 shadow-xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-extrabold text-azul">Solicitud de reserva</h3>
                <p className="mt-1 text-sm text-tinta/65">{business.name}</p>
              </div>
              <button
                type="button"
                onClick={cerrar}
                aria-label="Cerrar formulario"
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-arena text-azul transition hover:bg-arena-2"
              >
                <X size={18} aria-hidden />
              </button>
            </div>

            {enviada ? (
              <div className="mt-4">
                <p className="form-success" role="status">
                  {MENSAJE_EXITO}
                </p>
                <p className="mt-2 text-sm text-tinta/75">
                  Te escribiremos para confirmar los nombres completos y la hora de llegada. Con esa confirmación guardamos tus fechas 24 horas.
                </p>
                {leadId && enlacesPartner && (
                  <div className="mt-3 rounded-xl border border-arena-2 bg-crema/70 p-3 text-sm text-tinta/80">
                    <p className="font-semibold text-azul">
                      Aquí tienes los enlaces directos de reserva de este partner:
                    </p>
                    <div className="mt-1 whitespace-pre-line">
                      {enlacesPartner.split(/\r?\n/).map((linea, i) =>
                        linea.trim() ? <LineaPartner key={i} linea={linea} /> : <span key={i} className="block h-2" />,
                      )}
                    </div>
                  </div>
                )}
                {leadId && (
                  <Link
                    href={`/chat/${leadId}`}
                    className="button-primary mt-3 mr-2 inline-flex"
                  >
                    Ir al chat con el anfitrión
                  </Link>
                )}
                {leadId && (
                  <Link
                    href={`/confirmar/${leadId}`}
                    className="mt-4 inline-flex w-full items-center justify-center rounded-full border border-azul px-6 py-3 text-base font-extrabold text-azul transition hover:bg-azul/5"
                  >
                    Confirmar mis datos ahora
                  </Link>
                )}
                <button type="button" className="button-ghost mt-3" onClick={cerrar}>
                  Cerrar
                </button>
              </div>
            ) : (
              <form onSubmit={enviar} className="relative mt-4 grid gap-3 sm:grid-cols-2">
                <CampoTrampa id="lead-website" valor={trampa} onCambio={setTrampa} />
                <label className="sm:col-span-2">
                  <span className="field-label">Nombre completo</span>
                  <input className="field-input" type="text" required maxLength={120} autoComplete="name" {...campo('nombre')} />
                </label>

                <label>
                  <span className="field-label">Correo electrónico</span>
                  <input className="field-input" type="email" required maxLength={160} autoComplete="email" {...campo('email')} />
                </label>

                <label>
                  <span className="field-label">Teléfono / WhatsApp</span>
                  <input className="field-input" type="tel" required maxLength={40} autoComplete="tel" {...campo('telefono')} />
                </label>

                <label>
                  <span className="field-label">Fecha de llegada</span>
                  <input className="field-input" type="date" required {...campo('llegada')} />
                </label>

                <label>
                  <span className="field-label">Fecha de salida</span>
                  <input className="field-input" type="date" required {...campo('salida')} />
                </label>

                <label>
                  <span className="field-label">Número de huéspedes</span>
                  <input className="field-input" type="number" min={1} max={50} required {...campo('huespedes')} />
                </label>

                <label>
                  <span className="field-label">Presupuesto aproximado</span>
                  <input className="field-input" type="text" maxLength={80} placeholder="Ej. 40 USD por noche" {...campo('presupuesto')} />
                </label>

                <label className="sm:col-span-2">
                  <span className="field-label">Mensaje (opcional)</span>
                  <textarea className="field-input" rows={3} maxLength={1000} {...campo('mensaje')} />
                </label>

                {error && (
                  <p className="sm:col-span-2 text-sm font-semibold text-terracota-700" role="alert">
                    {error}
                  </p>
                )}

                <div className="sm:col-span-2">
                  <button type="submit" className="button-primary w-full" disabled={enviando}>
                    {enviando ? 'Enviando…' : 'Enviar solicitud'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
