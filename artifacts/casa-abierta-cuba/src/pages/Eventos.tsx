import { useEffect } from 'react';
import { Link } from 'wouter';
import { ArrowRight, CalendarDays, MapPin } from 'lucide-react';

/**
 * Cartelera cultural: festivales y eventos por provincia.
 *
 * Las fechas se publican como referencia aproximada (varias aún por confirmar):
 * la propia página invita a confirmar con el anfitrión antes de organizar el viaje.
 */

interface Evento {
  nombre: string;
  fecha: string;
  /** Fecha de inicio en formato ISO (AAAA-MM-DD). */
  inicio?: string;
  /** Fecha de fin en formato ISO (AAAA-MM-DD). */
  fin?: string;
  /** Aclaración breve que se muestra debajo del evento. */
  nota?: string;
  /** Fuerza la etiqueta «Por confirmar» aunque el evento tenga fechas. */
  porConfirmar?: boolean;
}

interface Provincia {
  nombre: string;
  eventos: Evento[];
}

const PROVINCIAS: Provincia[] = [
  {
    nombre: 'Pinar del Río (Viñales)',
    eventos: [
      {
        nombre: 'Festival Entre Mogotes',
        fecha: '21 al 23 de diciembre',
        inicio: '2026-12-21',
        fin: '2026-12-23',
        nota: 'pendiente de confirmación oficial',
        porConfirmar: true,
      },
      {
        nombre: 'Evento Iberoamericano sobre la Vida y Obra de los Loynaz',
        fecha: '10 al 13 de diciembre',
        inicio: '2026-12-10',
        fin: '2026-12-13',
      },
    ],
  },
  {
    nombre: 'La Habana',
    eventos: [
      {
        nombre: '47.º Festival Internacional del Nuevo Cine Latinoamericano',
        fecha: '3 al 13 de diciembre',
        inicio: '2026-12-03',
        fin: '2026-12-13',
      },
      {
        nombre: 'XXVIII Feria Internacional de Artesanía (FIART)',
        fecha: '4 al 20 de diciembre',
        inicio: '2026-12-04',
        fin: '2026-12-20',
      },
      { nombre: 'Taller Internacional Cultura y Desigualdades', fecha: 'Diciembre (fecha por confirmar)' },
      { nombre: 'Arte y Moda', fecha: 'Diciembre (fecha por confirmar)' },
    ],
  },
  {
    nombre: 'Matanzas (Varadero)',
    eventos: [],
  },
  {
    nombre: 'Cienfuegos',
    eventos: [
      {
        nombre: 'Carnaval Turístico Recreativo Cultural',
        fecha: '5 de diciembre',
        inicio: '2026-12-05',
        fin: '2026-12-05',
      },
      {
        nombre: 'Celebración de Santa Bárbara / Changó',
        fecha: '4 de diciembre',
        inicio: '2026-12-04',
        fin: '2026-12-04',
      },
    ],
  },
  {
    nombre: 'Villa Clara (Santa Clara, Remedios y Cayo Santa María)',
    eventos: [
      {
        nombre: 'Parrandas de Remedios',
        fecha: 'Noche principal: 24 de diciembre',
        inicio: '2026-12-24',
        fin: '2026-12-24',
      },
      { nombre: 'Parrandas de Caibarién', fecha: 'Diciembre (fecha por confirmar)' },
      {
        nombre: 'Cuba canta a Silvio Rodríguez (gala Cuba va, en Santa Clara)',
        fecha: '6 de diciembre',
        inicio: '2026-12-06',
        fin: '2026-12-06',
      },
      {
        nombre: 'El Cayotonazo (Cayo Santa María)',
        fecha: '30 de diciembre al 2 de enero',
        inicio: '2026-12-30',
        fin: '2027-01-02',
      },
    ],
  },
  {
    nombre: 'Sancti Spíritus (Trinidad)',
    eventos: [
      { nombre: 'Canchánchara, Cultura y Tradición', fecha: 'Diciembre (fechas por confirmar)' },
      { nombre: 'Lunas de Invierno', fecha: 'Diciembre (fechas por confirmar)' },
    ],
  },
  {
    nombre: 'Camagüey',
    eventos: [
      {
        nombre: 'Festival Resonancias',
        fecha: '4 al 5 de diciembre',
        inicio: '2026-12-04',
        fin: '2026-12-05',
      },
      { nombre: 'Jornada Campesina Guateque de la Llanura', fecha: 'Fecha por confirmar' },
    ],
  },
  {
    nombre: 'Las Tunas',
    eventos: [],
  },
  {
    nombre: 'Bayamo (Granma)',
    eventos: [],
  },
  {
    nombre: 'Santiago de Cuba',
    eventos: [
      { nombre: 'Festival de la Trova Pepe Sánchez', fecha: 'Sin convocatoria confirmada para diciembre' },
      {
        nombre: 'Programación musical y folclórica habitual en instituciones culturales',
        fecha: 'Calendario por confirmar',
      },
    ],
  },
  {
    nombre: 'Guantánamo',
    eventos: [{ nombre: 'Festival Chocolate con Café', fecha: 'Diciembre de 2026 (fecha exacta por confirmar)' }],
  },
];

type Estado = 'curso' | 'proximo' | 'porConfirmar' | 'realizado';

/** Fecha de hoy en formato ISO (AAAA-MM-DD), con la hora local del visitante. */
function hoyISO(): string {
  const hoy = new Date();
  const mes = String(hoy.getMonth() + 1).padStart(2, '0');
  const dia = String(hoy.getDate()).padStart(2, '0');
  return `${hoy.getFullYear()}-${mes}-${dia}`;
}

/** Estado de un evento según la fecha de hoy. Las fechas ISO se comparan como texto. */
function estadoDe(evento: Evento, hoy: string): Estado {
  if (!evento.inicio || !evento.fin) return 'porConfirmar';
  if (evento.porConfirmar === true) return 'porConfirmar';
  if (/por confirmar/i.test(evento.fecha)) return 'porConfirmar';
  if (hoy > evento.fin) return 'realizado';
  if (hoy >= evento.inicio) return 'curso';
  return 'proximo';
}

/** Orden dentro de la provincia: en curso, próximos, por confirmar y realizados. */
const ORDEN: Record<Estado, number> = { curso: 0, proximo: 1, porConfirmar: 2, realizado: 3 };

function ordenarEventos(eventos: Evento[], hoy: string): Evento[] {
  return [...eventos].sort((a, b) => ORDEN[estadoDe(a, hoy)] - ORDEN[estadoDe(b, hoy)]);
}

const ETIQUETA: Record<Exclude<Estado, 'proximo'>, { texto: string; clase: string }> = {
  curso: { texto: 'En curso', clase: 'bg-azul/10 text-[#2563EB]' },
  realizado: { texto: 'Realizado', clase: 'bg-gray-100 text-gray-500' },
  porConfirmar: { texto: 'Por confirmar', clase: 'bg-amber-50 text-amber-700' },
};

export default function Eventos() {
  useEffect(() => {
    document.title = 'Cartelera cultural en Cuba (diciembre 2026) | Casa Abierta Cuba';
  }, []);

  const hoy = hoyISO();

  return (
    <div className="min-h-[70vh] bg-crema text-tinta">
      <div className="mx-auto w-full max-w-4xl px-4 py-10 sm:py-14">
        <span className="inline-flex items-center gap-2 rounded-full bg-terracota/10 px-3 py-1 text-xs font-extrabold uppercase tracking-wide text-terracota-700">
          <CalendarDays size={15} aria-hidden />
          Eventos
        </span>

        <h1 className="mt-4 text-2xl font-extrabold leading-tight text-azul sm:text-4xl">
          Cartelera cultural en Cuba (diciembre 2026)
        </h1>

        <p className="mt-3 max-w-3xl text-base leading-relaxed text-tinta/75 sm:text-lg">
          Descubre los festivales y eventos que se celebran en la isla. Te recomendamos confirmar las fechas exactas
          con tu anfitrión.
        </p>

        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          {PROVINCIAS.map((provincia) => (
            <section
              key={provincia.nombre}
              className="rounded-2xl border border-arena-2 bg-white p-5 shadow-sm"
            >
              <h2 className="flex items-center gap-2 text-base font-extrabold text-azul">
                <MapPin size={16} aria-hidden className="shrink-0 text-terracota" />
                {provincia.nombre}
              </h2>

              {provincia.eventos.length === 0 ? (
                <p className="mt-3 text-sm text-tinta/65">Sin eventos con fecha confirmada por ahora.</p>
              ) : (
                <ul className="mt-3 space-y-3">
                  {ordenarEventos(provincia.eventos, hoy).map((evento) => {
                    const estado = estadoDe(evento, hoy);
                    const etiqueta = estado === 'proximo' ? null : ETIQUETA[estado];
                    return (
                      <li key={evento.nombre} className="border-l-2 border-arena-2 pl-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <p
                            className={`text-sm font-semibold leading-snug ${
                              estado === 'realizado' ? 'text-tinta/50' : 'text-tinta'
                            }`}
                          >
                            {evento.nombre}
                          </p>
                          {etiqueta && (
                            <span
                              className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide ${etiqueta.clase}`}
                            >
                              {etiqueta.texto}
                            </span>
                          )}
                        </div>
                        <p className={`mt-0.5 text-sm ${estado === 'realizado' ? 'text-tinta/45' : 'text-tinta/65'}`}>
                          {evento.fecha}
                        </p>
                        {evento.nota && <p className="mt-0.5 text-xs text-tinta/55">{evento.nota}</p>}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          ))}
        </div>

        <div className="mt-10 rounded-3xl border border-borde bg-superficie p-6 text-center sm:p-10">
          <p className="text-lg font-bold text-azul sm:text-xl">¿Listo para vivir la cultura cubana?</p>
          <p className="mt-1 text-sm text-texto-suave">
            Encuentra anfitriones verificados cerca de cada evento.
          </p>
          <Link
            href="/"
            className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-full bg-terracota-600 px-8 py-4 text-base font-extrabold text-white shadow-md transition hover:bg-terracota-700 sm:w-auto"
          >
            Encuentra tu alojamiento en Cuba
            <ArrowRight size={18} aria-hidden />
          </Link>
        </div>
      </div>
    </div>
  );
}
