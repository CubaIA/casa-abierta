import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useParams } from 'wouter';
import { ArrowLeft, CalendarDays, Check, Minus, Plus, ShieldCheck, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { Business } from '@/lib/types';
import { useAuth } from '@/lib/auth';
import { createRequest, getBusiness } from '@/lib/marketplace';
import { formatPrice } from '@/components/BusinessCard';

/** Una habitación sólo guarda cuántos adultos y niños lleva. */
interface Habitacion {
  adultos: number;
  ninos: number;
}

const MAX_HABITACIONES = 10;
const MAX_ADULTOS = 10;
const MAX_NINOS = 10;

/** Días entre dos fechas `yyyy-mm-dd`; 0 si el rango no es válido. */
function nochesEntre(entrada: string, salida: string): number {
  if (!entrada || !salida) return 0;
  const a = Date.parse(`${entrada}T00:00:00Z`);
  const b = Date.parse(`${salida}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) return 0;
  return Math.round((b - a) / 86_400_000);
}

/** Hoy en `yyyy-mm-dd`, para no dejar elegir fechas pasadas. */
function hoyISO(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Suma un valor al contador dentro de los límites. */
function limitar(valor: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, valor));
}

export default function Reservar() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? '';
  const { userId, profile, loading } = useAuth();
  const { i18n } = useTranslation();
  const en = (i18n.language ?? 'es').toLowerCase().startsWith('en');
  /** Texto bilingüe: siempre se define en español e inglés. */
  const t = (es: string, ingles: string) => (en ? ingles : es);

  const [business, setBusiness] = useState<Business | null>(null);
  const [cargando, setCargando] = useState(true);
  const [noEncontrado, setNoEncontrado] = useState(false);

  const [entrada, setEntrada] = useState('');
  const [salida, setSalida] = useState('');
  const [habitaciones, setHabitaciones] = useState<Habitacion[]>([{ adultos: 2, ninos: 0 }]);

  const [nombre, setNombre] = useState('');
  const [email, setEmail] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [pais, setPais] = useState('');

  const [estado, setEstado] = useState<'idle' | 'enviando' | 'enviado'>('idle');
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      const b = await getBusiness(id);
      if (!b) {
        setNoEncontrado(true);
        return;
      }
      setBusiness(b);
    } catch (e) {
      setError(e instanceof Error ? e.message : t('No se pudo cargar el negocio.', 'Could not load the business.'));
    } finally {
      setCargando(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  useEffect(() => {
    document.title = t('Solicitar reserva | Casa Abierta Cuba', 'Booking request | Casa Abierta Cuba');
  }, [en]);

  /* Rellena los datos del viajero con su perfil, sin pisar lo que ya escribió. */
  useEffect(() => {
    if (!profile) return;
    setNombre((v) => v || profile.full_name || '');
    setEmail((v) => v || profile.email || '');
    setWhatsapp((v) => v || profile.phone || '');
    setPais((v) => v || profile.country || '');
  }, [profile]);

  const noches = useMemo(() => nochesEntre(entrada, salida), [entrada, salida]);
  const adultos = habitaciones.reduce((s, h) => s + h.adultos, 0);
  const ninos = habitaciones.reduce((s, h) => s + h.ninos, 0);
  const huespedes = adultos + ninos;

  const precioNoche = typeof business?.price_amount === 'number' ? business.price_amount : null;
  const total = precioNoche !== null && noches > 0 ? precioNoche * noches * habitaciones.length : null;
  const moneda = (business?.price_currency || 'USD').toUpperCase();
  const precioMostrado = business ? formatPrice(business) : null;

  function cambiarHabitacion(indice: number, campo: keyof Habitacion, delta: number) {
    setHabitaciones((prev) =>
      prev.map((h, i) => {
        if (i !== indice) return h;
        const min = campo === 'adultos' ? 1 : 0;
        return { ...h, [campo]: limitar(h[campo] + delta, min, campo === 'adultos' ? MAX_ADULTOS : MAX_NINOS) };
      }),
    );
  }

  function agregarHabitacion() {
    setHabitaciones((prev) => (prev.length >= MAX_HABITACIONES ? prev : [...prev, { adultos: 2, ninos: 0 }]));
  }

  function quitarHabitacion(indice: number) {
    setHabitaciones((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== indice)));
  }

  /** El desglose y el país viajan dentro de `message`: la BD no cambia. */
  function construirMensaje(): string {
    const lineas = [
      `${t('Solicitud de reserva', 'Booking request')} — ${business?.name ?? ''}`,
      `${t('Entrada', 'Check-in')}: ${entrada}`,
      `${t('Salida', 'Check-out')}: ${salida}`,
      `${t('Noches', 'Nights')}: ${noches}`,
      `${t('Habitaciones', 'Rooms')}: ${habitaciones.length}`,
      ...habitaciones.map(
        (h, i) =>
          `${t('Habitación', 'Room')} ${i + 1}: ${h.adultos} ${t('adultos', 'adults')}${
            h.ninos > 0 ? `, ${h.ninos} ${t('niños', 'children')}` : ''
          }`,
      ),
      `${t('Huéspedes', 'Guests')}: ${huespedes}`,
      `${t('Precio estimado', 'Estimated price')}: ${
        total !== null
          ? `$${total} ${moneda}`
          : t('Te confirmaremos el precio por WhatsApp', 'We will confirm the price on WhatsApp')
      }`,
      `${t('Nombre', 'Name')}: ${nombre}`,
      `Email: ${email}`,
      `WhatsApp: ${whatsapp}`,
      `${t('País', 'Country')}: ${pais}`,
    ];
    return lineas.join('\n');
  }

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!userId || !business) return;
    if (noches <= 0) {
      setError(t('La salida debe ser posterior a la entrada.', 'Check-out must be after check-in.'));
      return;
    }
    setEstado('enviando');
    try {
      await createRequest({
        requesterId: userId,
        businessId: business.id,
        message: construirMensaje(),
        serviceRequested: business.service_type || 'reserva',
        contactEmail: email,
      });
      setEstado('enviado');
    } catch (err) {
      setEstado('idle');
      setError(err instanceof Error ? err.message : t('No se pudo enviar la solicitud.', 'Could not send the request.'));
    }
  }

  /* Pasos visuales: el 0 es el formulario, el 1 la confirmación. */
  const pasoActivo = estado === 'enviado' ? 1 : 0;
  const pasos = [
    t('Solicitud', 'Request'),
    t('Confirmación', 'Confirmation'),
    t('Coordinación', 'Coordination'),
  ];

  if (cargando || loading) {
    return (
      <div className="page-shell">
        <div className="rounded-2xl bg-white p-8 text-center font-extrabold text-azul">
          {t('Cargando…', 'Loading…')}
        </div>
      </div>
    );
  }

  if (noEncontrado || !business) {
    return (
      <div className="page-shell">
        <div className="rounded-2xl bg-white p-6 text-center">
          <p className="font-extrabold text-azul">
            {t('No encontramos ese negocio.', 'We could not find that business.')}
          </p>
          <Link href="/" className="mt-4 inline-block font-extrabold text-azul underline">
            {t('Volver al catálogo', 'Back to the catalogue')}
          </Link>
        </div>
      </div>
    );
  }

  if (!userId) {
    return (
      <div className="page-shell">
        <div className="rounded-2xl bg-white p-6 text-center">
          <h1 className="text-2xl font-extrabold text-azul">
            {t('Inicia sesión para reservar', 'Sign in to book')}
          </h1>
          <p className="mt-2 text-sm font-semibold text-tinta/70">
            {t(
              'Solo necesitamos tu cuenta para enviar la solicitud al anfitrión.',
              'We only need your account to send the request to the host.',
            )}
          </p>
          <Link
            href="/entrar"
            className="mt-4 inline-block rounded-full bg-azul px-6 py-3 font-extrabold text-white"
          >
            {t('Entrar', 'Sign in')}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="page-shell bg-white">
      <Link
        href={`/negocio/${business.id}`}
        className="inline-flex items-center gap-1 text-sm font-extrabold text-azul hover:underline"
      >
        <ArrowLeft size={15} aria-hidden /> {t('Volver a la ficha', 'Back to the listing')}
      </Link>

      <header className="mt-4">
        <h1 className="text-3xl font-extrabold text-azul">{t('Solicitar reserva', 'Booking request')}</h1>
        <p className="mt-1 text-sm font-semibold text-tinta/70">{business.name}</p>
      </header>

      {/* Pasos: Solicitud > Confirmación > Coordinación */}
      <ol className="mt-5 flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-wide">
        {pasos.map((paso, i) => (
          <li key={paso} className="flex flex-1 items-center gap-2">
            <span
              className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${
                i <= pasoActivo ? 'bg-azul text-white' : 'bg-arena-2 text-tinta/60'
              }`}
            >
              {i < pasoActivo ? <Check size={14} aria-hidden /> : i + 1}
            </span>
            <span className={i <= pasoActivo ? 'text-azul' : 'text-tinta/50'}>{paso}</span>
            {i < pasos.length - 1 && <span aria-hidden className="h-px flex-1 bg-arena-2" />}
          </li>
        ))}
      </ol>

      {estado === 'enviado' ? (
        <section className="mt-6 rounded-2xl border border-arena-2 bg-white p-6">
          <p className="inline-flex items-center gap-2 text-xl font-extrabold text-azul">
            <Check size={20} aria-hidden /> {t('Solicitud enviada', 'Request sent')}
          </p>
          <p className="mt-2 text-sm font-semibold text-tinta/75">
            {t(
              'El anfitrión revisará tus fechas y te responderá por WhatsApp o email.',
              'The host will review your dates and reply by WhatsApp or email.',
            )}
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link href="/solicitudes" className="rounded-full bg-azul px-6 py-3 font-extrabold text-white">
              {t('Ver mis solicitudes', 'See my requests')}
            </Link>
            <Link
              href={`/negocio/${business.id}`}
              className="rounded-full border border-arena-2 px-6 py-3 font-extrabold text-azul"
            >
              {t('Volver a la ficha', 'Back to the listing')}
            </Link>
          </div>
        </section>
      ) : (
        <form onSubmit={enviar} className="mt-6 space-y-5">
          {/* 1. Fechas */}
          <section className="rounded-2xl border border-arena-2 bg-white p-5">
            <h2 className="inline-flex items-center gap-2 text-lg font-extrabold text-azul">
              <CalendarDays size={18} aria-hidden /> {t('Fechas', 'Dates')}
            </h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="block text-sm font-extrabold text-azul" htmlFor="entrada">
                {t('Entrada', 'Check-in')}
                <input
                  id="entrada"
                  type="date"
                  required
                  min={hoyISO()}
                  value={entrada}
                  onChange={(e) => setEntrada(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-arena-2 bg-white px-4 py-3 font-semibold text-tinta"
                />
              </label>
              <label className="block text-sm font-extrabold text-azul" htmlFor="salida">
                {t('Salida', 'Check-out')}
                <input
                  id="salida"
                  type="date"
                  required
                  min={entrada || hoyISO()}
                  value={salida}
                  onChange={(e) => setSalida(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-arena-2 bg-white px-4 py-3 font-semibold text-tinta"
                />
              </label>
            </div>
            <p className="mt-2 text-sm font-semibold text-tinta/60">
              {noches > 0
                ? `${noches} ${noches === 1 ? t('noche', 'night') : t('noches', 'nights')}`
                : t('Elige entrada y salida.', 'Choose check-in and check-out.')}
            </p>
          </section>

          {/* 2. Habitaciones, adultos y niños */}
          <section className="rounded-2xl border border-arena-2 bg-white p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="inline-flex items-center gap-2 text-lg font-extrabold text-azul">
                <Users size={18} aria-hidden /> {t('Habitaciones', 'Rooms')}
              </h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => quitarHabitacion(habitaciones.length - 1)}
                  disabled={habitaciones.length <= 1}
                  aria-label={t('Quitar habitación', 'Remove room')}
                  className="grid h-9 w-9 place-items-center rounded-full border border-arena-2 text-azul disabled:opacity-40"
                >
                  <Minus size={16} aria-hidden />
                </button>
                <span className="w-6 text-center text-lg font-extrabold text-azul">{habitaciones.length}</span>
                <button
                  type="button"
                  onClick={agregarHabitacion}
                  disabled={habitaciones.length >= MAX_HABITACIONES}
                  aria-label={t('Añadir habitación', 'Add room')}
                  className="grid h-9 w-9 place-items-center rounded-full border border-arena-2 text-azul disabled:opacity-40"
                >
                  <Plus size={16} aria-hidden />
                </button>
              </div>
            </div>

            <ul className="mt-4 space-y-3">
              {habitaciones.map((h, i) => (
                <li key={i} className="rounded-xl border border-arena-2 p-4">
                  <p className="font-extrabold text-azul">
                    {t('Habitación', 'Room')} {i + 1}
                  </p>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <div>
                      <p className="text-sm font-extrabold text-tinta/80">{t('Adultos', 'Adults')}</p>
                      <div className="mt-1 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => cambiarHabitacion(i, 'adultos', -1)}
                          aria-label={t('Quitar adulto', 'Remove adult')}
                          className="grid h-9 w-9 place-items-center rounded-full border border-arena-2 text-azul"
                        >
                          <Minus size={15} aria-hidden />
                        </button>
                        <span className="w-8 text-center font-extrabold text-azul">{h.adultos}</span>
                        <button
                          type="button"
                          onClick={() => cambiarHabitacion(i, 'adultos', 1)}
                          aria-label={t('Añadir adulto', 'Add adult')}
                          className="grid h-9 w-9 place-items-center rounded-full border border-arena-2 text-azul"
                        >
                          <Plus size={15} aria-hidden />
                        </button>
                      </div>
                    </div>
                    <div>
                      <p className="text-sm font-extrabold text-tinta/80">{t('Niños', 'Children')}</p>
                      <div className="mt-1 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => cambiarHabitacion(i, 'ninos', -1)}
                          aria-label={t('Quitar niño', 'Remove child')}
                          className="grid h-9 w-9 place-items-center rounded-full border border-arena-2 text-azul"
                        >
                          <Minus size={15} aria-hidden />
                        </button>
                        <span className="w-8 text-center font-extrabold text-azul">{h.ninos}</span>
                        <button
                          type="button"
                          onClick={() => cambiarHabitacion(i, 'ninos', 1)}
                          aria-label={t('Añadir niño', 'Add child')}
                          className="grid h-9 w-9 place-items-center rounded-full border border-arena-2 text-azul"
                        >
                          <Plus size={15} aria-hidden />
                        </button>
                      </div>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          {/* 3. Resumen de ocupación y precio estimado */}
          <section className="rounded-2xl border border-arena-2 bg-white p-5">
            <h2 className="text-lg font-extrabold text-azul">{t('Resumen', 'Summary')}</h2>
            <dl className="mt-3 space-y-1 text-sm font-semibold text-tinta/80">
              <div className="flex justify-between gap-3">
                <dt>{t('Huéspedes', 'Guests')}</dt>
                <dd className="font-extrabold text-azul">
                  {huespedes} ({adultos} {t('adultos', 'adults')}
                  {ninos > 0 ? `, ${ninos} ${t('niños', 'children')}` : ''})
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt>{t('Habitaciones', 'Rooms')}</dt>
                <dd className="font-extrabold text-azul">{habitaciones.length}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt>{t('Noches', 'Nights')}</dt>
                <dd className="font-extrabold text-azul">{noches}</dd>
              </div>
            </dl>
            <p className="mt-3 rounded-xl bg-arena p-4 font-extrabold text-azul">
              {total !== null
                ? `${t('Precio estimado', 'Estimated price')}: $${total} ${moneda}`
                : t('Te confirmaremos el precio', 'We will confirm the price')}
            </p>
            {precioMostrado && total !== null && (
              <p className="mt-1 text-xs font-semibold text-tinta/55">
                {precioMostrado}
                {business.service_type === 'alojamiento' ? ` / ${t('noche', 'night')}` : ''} × {noches}{' '}
                {t('noches', 'nights')} × {habitaciones.length}{' '}
                {t('habitaciones', 'rooms')}
              </p>
            )}
          </section>

          {/* 4. Aviso destacado: la app no cobra */}
          <p className="rounded-2xl border-2 border-azul bg-white p-4 text-center text-base font-extrabold text-azul">
            {t('No pagarás nada al enviar esta solicitud', 'You will pay nothing to send this request')}
          </p>

          {/* 6. Datos del cliente */}
          <section className="rounded-2xl border border-arena-2 bg-white p-5">
            <h2 className="inline-flex items-center gap-2 text-lg font-extrabold text-azul">
              <ShieldCheck size={18} aria-hidden /> {t('Tus datos', 'Your details')}
            </h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="block text-sm font-extrabold text-azul" htmlFor="nombre">
                {t('Nombre', 'Name')}
                <input
                  id="nombre"
                  required
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-arena-2 bg-white px-4 py-3 font-semibold text-tinta"
                />
              </label>
              <label className="block text-sm font-extrabold text-azul" htmlFor="email">
                Email
                <input
                  id="email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-arena-2 bg-white px-4 py-3 font-semibold text-tinta"
                />
              </label>
              <label className="block text-sm font-extrabold text-azul" htmlFor="whatsapp">
                WhatsApp
                <input
                  id="whatsapp"
                  required
                  value={whatsapp}
                  onChange={(e) => setWhatsapp(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-arena-2 bg-white px-4 py-3 font-semibold text-tinta"
                />
              </label>
              <label className="block text-sm font-extrabold text-azul" htmlFor="pais">
                {t('País', 'Country')}
                <input
                  id="pais"
                  required
                  value={pais}
                  onChange={(e) => setPais(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-arena-2 bg-white px-4 py-3 font-semibold text-tinta"
                />
              </label>
            </div>
            <p className="mt-3 text-xs font-semibold text-tinta/55">
              {t(
                'Tus datos solo se usan para coordinar esta solicitud con el anfitrión.',
                'Your details are only used to coordinate this request with the host.',
              )}
            </p>
          </section>

          {error && (
            <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={estado === 'enviando'}
            className="w-full rounded-full bg-azul px-6 py-4 text-base font-extrabold text-white disabled:opacity-60"
          >
            {estado === 'enviando' ? t('Enviando…', 'Sending…') : t('Enviar solicitud', 'Send request')}
          </button>
        </form>
      )}
    </div>
  );
}
