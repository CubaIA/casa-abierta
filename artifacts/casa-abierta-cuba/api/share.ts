/**
 * Tarjeta de vista previa (Open Graph) para un enlace de casa.
 *
 * Facebook, WhatsApp, Telegram y demás rastreadores no ejecutan JavaScript: al
 * compartir una ruta de la SPA solo veían las etiquetas fijas de index.html.
 * Esta función serverless responde en `/api/share?id=<id>` o
 * `/api/share?slug=<slug>` con un HTML mínimo que lleva las etiquetas de esa
 * casa. `vercel.json` envía aquí solo a los rastreadores; las personas siguen
 * entrando a la SPA.
 *
 * Lee Supabase por REST con la clave anon (RLS decide qué es público). Nunca
 * devuelve teléfono, correo ni dirección: solo nombre, municipio, provincia,
 * precio de referencia y la primera foto.
 *
 * Variables de entorno: VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY (las mismas
 * del build; también acepta SUPABASE_URL y SUPABASE_ANON_KEY).
 */

const SITE_URL = 'https://casaabiertacuba.vercel.app';
const SITE_NAME = 'Casa Abierta Cuba';
const DEFAULT_IMAGE = `${SITE_URL}/og-casa-abierta.jpg`;

/** Rastreadores que reciben el HTML con las etiquetas de la casa. */
const BOT_RE = /facebookexternalhit|Facebot|WhatsApp|Twitterbot|TelegramBot|LinkedInBot|Slackbot/i;

type HeaderBag = Record<string, string | string[] | undefined>;

interface RequestLike {
  query?: Record<string, string | string[] | undefined>;
  headers?: HeaderBag;
}

interface ResponseLike {
  statusCode: number;
  setHeader(name: string, value: string): void;
  end(body?: string): void;
}

interface BusinessRow {
  id?: unknown;
  title?: unknown;
  name?: unknown;
  municipality?: unknown;
  province?: unknown;
  price_amount?: unknown;
  price_currency?: unknown;
  price_unit?: unknown;
  images?: unknown;
  photos?: unknown;
  status?: unknown;
  /** Tipo de servicio: la BD usa `category`; el modelo usa `service_type`. */
  service_type?: unknown;
  tourism_category?: unknown;
  category?: unknown;
  subcategory?: unknown;
}

/** Escapa todo el texto que va al HTML (contenido y atributos). */
function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function texto(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** Primer valor de la query, sea string o array. */
function primerParam(valor: string | string[] | undefined): string {
  if (Array.isArray(valor)) return (valor[0] ?? '').trim();
  return (valor ?? '').trim();
}

/** Variable de entorno: quita espacios y añade https:// a la URL si falta. */
function variable(nombres: string[], conProtocolo = false): string | undefined {
  for (const nombre of nombres) {
    const crudo = process.env[nombre];
    const limpio = typeof crudo === 'string' ? crudo.trim() : '';
    if (!limpio) continue;
    if (!conProtocolo) return limpio;
    return /^https?:\/\//i.test(limpio) ? limpio : `https://${limpio}`;
  }
  return undefined;
}

/** Primera URL http(s) de `images` (o `photos`). Acepta array, JSON o csv. */
function primeraFoto(fila: BusinessRow): string | null {
  const crudo = fila.images ?? fila.photos;

  let candidatos: unknown[] = [];
  if (Array.isArray(crudo)) {
    candidatos = crudo;
  } else if (typeof crudo === 'string' && crudo.trim()) {
    const raw = crudo.trim();
    try {
      const parseado: unknown = JSON.parse(raw);
      candidatos = Array.isArray(parseado) ? parseado : [parseado];
    } catch {
      candidatos = raw.split(/[,.]/);
    }
  }

  for (const candidato of candidatos) {
    const url =
      typeof candidato === 'string'
        ? candidato.trim()
        : typeof candidato === 'object' && candidato !== null
          ? texto((candidato as { url?: unknown }).url)
          : '';
    if (/^https?:\/\//i.test(url)) return url;
  }
  return null;
}

/** Lee el negocio aprobado por id o por slug. Devuelve null si no existe. */
async function buscarNegocio(
  filtro: 'id' | 'slug',
  valor: string,
): Promise<BusinessRow | null> {
  const base = variable(['VITE_SUPABASE_URL', 'SUPABASE_URL'], true);
  const clave = variable(['VITE_SUPABASE_ANON_KEY', 'SUPABASE_ANON_KEY']);
  if (!base || !clave || !valor) return null;

  const endpoint =
    `${base.replace(/\/+$/, '')}/rest/v1/businesses` +
    `?select=*&status=eq.approved&${filtro}=eq.${encodeURIComponent(valor)}&limit=1`;

  const respuesta = await fetch(endpoint, {
    headers: { apikey: clave, Authorization: `Bearer ${clave}`, Accept: 'application/json' },
    signal: AbortSignal.timeout(5000),
  });
  if (!respuesta.ok) return null;

  const filas: unknown = await respuesta.json();
  if (!Array.isArray(filas) || filas.length === 0) return null;

  const fila = filas[0] as BusinessRow;
  return texto(fila.status) === 'approved' ? fila : null;
}

/** Precio de referencia sin decimales innecesarios (`25`, `25.50`). */
function formatearPrecio(valor: number): string {
  return Number.isInteger(valor) ? String(valor) : valor.toFixed(2);
}

interface Tarjeta {
  title: string;
  description: string;
  image: string;
  imageAlt: string;
  /** `og:url` y `rel="canonical"`: la misma URL que se comparte. */
  url: string;
  /** A dónde va una persona que abra esta URL. */
  destino: string;
}

/** Tipo de servicio real de la fila, en palabras simples. */
function tipoDeServicio(fila: BusinessRow): 'alojamiento' | 'gastronomia' | 'guia' | 'taxi' | 'servicio' {
  const texto = [fila.service_type, fila.tourism_category, fila.category, fila.subcategory]
    .map((valor) => (typeof valor === 'string' ? valor : ''))
    .join(' ')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (/aloja|casa particular|hostal|villa|apartament|campismo|hotel/.test(texto)) return 'alojamiento';
  if (/gastronom|restaurant|paladar|cafeteria|bar\b|comida/.test(texto)) return 'gastronomia';
  if (/guia|guide|formatur|excursion/.test(texto)) return 'guia';
  if (/taxi|transport|traslado|chofer/.test(texto)) return 'taxi';
  return 'servicio';
}

/** Frase que abre la descripción según el tipo de servicio. */
function etiquetaDelTipo(tipo: ReturnType<typeof tipoDeServicio>, lugar: string): string {
  switch (tipo) {
    case 'alojamiento':
      return `Alojamiento en ${lugar}`;
    case 'gastronomia':
      return `Restaurante / paladar en ${lugar}`;
    case 'guia':
      return `Guía en ${lugar}`;
    case 'taxi':
      return `Taxi en ${lugar}`;
    default:
      return `Servicio en ${lugar}`;
  }
}

/** Etiquetas genéricas de la portada (negocio inexistente o fallo de lectura). */
function tarjetaPortada(): Tarjeta {
  return {
    title: `${SITE_NAME} | Descubre Cuba con quienes la viven`,
    description: 'Alojamientos, guías y taxis en Cuba. Habla directo con el anfitrión por WhatsApp.',
    image: DEFAULT_IMAGE,
    imageAlt: `${SITE_NAME}: alojamientos y servicios locales en Cuba`,
    url: `${SITE_URL}/`,
    destino: `${SITE_URL}/`,
  };
}

function tarjetaDelNegocio(fila: BusinessRow, slug: boolean, valor: string): Tarjeta {
  const id = texto(fila.id) || valor;
  const nombre = texto(fila.title) || texto(fila.name) || 'Casa Abierta Cuba';
  const municipio = texto(fila.municipality);
  const provincia = texto(fila.province);
  const lugar = [municipio, provincia].filter(Boolean).join(', ') || 'Cuba';

  const tipo = tipoDeServicio(fila);

  const precio = typeof fila.price_amount === 'number' ? fila.price_amount : Number(fila.price_amount);
  const monedaCruda = texto(fila.price_currency).toUpperCase();
  const moneda = /^[A-Z]{3}$/.test(monedaCruda) ? monedaCruda : 'USD';

  const esCasaCompleta = texto(fila.price_unit) === 'casa_completa';
  const tienePrecio = Number.isFinite(precio) && precio > 0;
  const description =
    esCasaCompleta && tienePrecio
      ? `Casa completa: ${formatearPrecio(precio)} ${moneda} por noche. Solicita tu reserva en ${SITE_NAME}.`
      : tipo === 'alojamiento' && tienePrecio
        ? `Desde ${formatearPrecio(precio)} ${moneda} por habitación / noche. Solicita tu reserva en ${SITE_NAME}.`
        : `${etiquetaDelTipo(tipo, lugar)}. Solicita tu reserva en ${SITE_NAME}.`;

  // La URL canónica es la que se comparte, no `/reservar/...` ni la portada.
  const compartida = slug
    ? `${SITE_URL}/r/${encodeURIComponent(valor)}`
    : `${SITE_URL}/negocio/${encodeURIComponent(id)}`;

  return {
    title: `${nombre} | ${lugar} | ${SITE_NAME}`,
    description,
    image: primeraFoto(fila) ?? DEFAULT_IMAGE,
    imageAlt: nombre,
    url: compartida,
    // El enlace corto `/r/:slug` lleva al formulario de reserva de esa casa.
    destino: slug ? `${SITE_URL}/reservar/${encodeURIComponent(id)}` : compartida,
  };
}

function html(tarjeta: Tarjeta): string {
  const destino = esc(tarjeta.destino);
  const destinoJs = JSON.stringify(tarjeta.destino).replace(/</g, '\\u003c');

  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(tarjeta.title)}</title>
<meta name="robots" content="noindex">
<link rel="canonical" href="${esc(tarjeta.url)}">
<meta property="og:site_name" content="${SITE_NAME}">
<meta property="og:title" content="${esc(tarjeta.title)}">
<meta property="og:description" content="${esc(tarjeta.description)}">
<meta property="og:type" content="website">
<meta property="og:url" content="${esc(tarjeta.url)}">
<meta property="og:locale" content="es_CU">
<meta property="og:image" content="${esc(tarjeta.image)}">
<meta property="og:image:alt" content="${esc(tarjeta.imageAlt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(tarjeta.title)}">
<meta name="twitter:description" content="${esc(tarjeta.description)}">
<meta name="twitter:image" content="${esc(tarjeta.image)}">
<meta name="twitter:image:alt" content="${esc(tarjeta.imageAlt)}">
<script>location.replace(${destinoJs});</script>
</head>
<body>
<noscript><p><a href="${destino}">Continuar en ${esc(SITE_NAME)}</a></p></noscript>
<p><a href="${destino}">Continuar en ${esc(SITE_NAME)}</a></p>
</body>
</html>
`;
}

export default async function handler(req: RequestLike, res: ResponseLike): Promise<void> {
  const query = req.query ?? {};
  const id = primerParam(query.id);
  const slug = primerParam(query.slug);

  const agente = req.headers?.['user-agent'];
  const userAgent = Array.isArray(agente) ? (agente[0] ?? '') : (agente ?? '');

  let tarjeta = tarjetaPortada();
  try {
    if (slug) {
      const fila = await buscarNegocio('slug', slug);
      if (fila) tarjeta = tarjetaDelNegocio(fila, true, slug);
    } else if (id) {
      const fila = await buscarNegocio('id', id);
      if (fila) tarjeta = tarjetaDelNegocio(fila, false, id);
    }
  } catch (error) {
    console.warn('[share] No se pudo leer el negocio; se usan las etiquetas de portada:', error);
  }

  // Persona (no rastreador): la app normal, sin pasar por este HTML.
  if (userAgent && !BOT_RE.test(userAgent)) {
    res.statusCode = 302;
    res.setHeader('Location', tarjeta.destino);
    res.setHeader('Cache-Control', 'no-store');
    res.end();
    return;
  }

  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  const cache = 's-maxage=3600, stale-while-revalidate=86400';
  res.setHeader('Cache-Control', cache);
  // Vercel sustituye Cache-Control en funciones: estas dos cabeceras son las
  // que activan de verdad la caché del CDN.
  res.setHeader('CDN-Cache-Control', cache);
  res.setHeader('Vercel-CDN-Cache-Control', cache);
  res.end(html(tarjeta));
}
