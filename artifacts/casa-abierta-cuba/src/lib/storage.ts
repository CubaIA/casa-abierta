import { supabase } from './supabase';
import { comprimirImagen } from './imageCompress';

const BUCKET = 'business-photos';

/** Foto ya guardada en Storage, con su ruta y su peso real. */
export interface FotoStorage {
  path: string;
  bytes: number;
  /** Tipo guardado en Storage (puede estar vacío). */
  tipo: string;
  /** HEIC/HEIF: el navegador no puede comprimirla. */
  heic: boolean;
}

/**
 * Sube una lista de archivos File al bucket business-photos,
 * organizados en la carpeta {userId}/businesses/{businessId}/.
 * Antes de cada subida la foto se comprime en el navegador (1600 px máx.,
 * JPEG 0.8). Devuelve la lista de URLs públicas.
 *
 * `onError` recibe el motivo de cada foto rechazada (por ejemplo HEIC no
 * convertible). No cambia el comportamiento anterior: las fotos válidas se
 * suben y las inválidas se omiten.
 */
export async function uploadBusinessImages(
  userId: string,
  businessId: string,
  files: File[],
  options?: { onError?: (mensaje: string) => void },
): Promise<string[]> {
  if (!supabase) return [];

  const urls: string[] = [];
  const folder = `${userId}/businesses/${businessId}`;

  for (let i = 0; i < files.length; i++) {
    const original = files[i];

    let file: File;
    try {
      file = await comprimirImagen(original);
    } catch (e) {
      const motivo = e instanceof Error ? e.message : `No se pudo preparar «${original.name}».`;
      console.warn('Foto omitida:', motivo);
      options?.onError?.(motivo);
      continue;
    }

    const name = `${folder}/${crypto.randomUUID()}.jpg`;

    const { data, error } = await supabase.storage
      .from(BUCKET)
      .upload(name, file, {
        cacheControl: '31536000',
        upsert: false,
        contentType: 'image/jpeg',
      });

    if (error) {
      console.error(`Error subiendo ${file.name}:`, error.message);
      options?.onError?.(`No se pudo subir «${original.name}»: ${error.message}`);
      continue;
    }
    if (!data) continue;

    const { data: urlData } = supabase.storage.from(BUCKET).getPublicUrl(data.path);
    if (urlData?.publicUrl) urls.push(urlData.publicUrl);
  }

  return urls;
}

/** Convierte la URL pública de una foto en su ruta dentro del bucket. */
function pathDesdeUrlPublica(url: string): string | null {
  const marca = `/${BUCKET}/`;
  const i = url.indexOf(marca);
  if (i === -1) return null;
  const ruta = decodeURIComponent(url.slice(i + marca.length).split('?')[0]);
  return ruta || null;
}

/**
 * Borra del bucket las fotos que el administrador ha quitado de un negocio.
 * Es best-effort: RLS solo permite borrar objetos de la propia carpeta, así que
 * un fallo puntual no debe impedir que la edición del negocio se guarde.
 */
export async function removeBusinessImages(urls: string[]): Promise<void> {
  if (!supabase || urls.length === 0) return;
  const paths = urls
    .map(pathDesdeUrlPublica)
    .filter((p): p is string => p !== null);
  if (paths.length === 0) return;

  const { error } = await supabase.storage.from(BUCKET).remove(paths);
  if (error) console.warn('No se pudieron borrar fotos del bucket:', error.message);
}

const TAMANO_PAGINA_STORAGE = 100;
/** Niveles de carpeta a recorrer: {userId}/businesses/{businessId}/{archivo}. */
const PROFUNDIDAD_STORAGE = 3;
const EXTENSION_IMAGEN = /\.(jpe?g|png|webp|heic|heif|gif|bmp|avif|tiff?)$/i;

/** Recorre Storage carpeta a carpeta y acumula los archivos encontrados. */
async function listarCarpeta(prefijo: string, profundidad: number, salida: FotoStorage[]): Promise<void> {
  if (!supabase) return;
  let offset = 0;
  for (;;) {
    const { data, error } = await supabase.storage
      .from(BUCKET)
      .list(prefijo, { limit: TAMANO_PAGINA_STORAGE, offset });
    if (error) throw new Error(`No se pudo leer el almacenamiento: ${error.message}`);

    const items = data ?? [];
    for (const item of items) {
      const ruta = prefijo ? `${prefijo}/${item.name}` : item.name;
      const meta = item.metadata as { size?: number | string; mimetype?: string } | null;
      // En Storage las carpetas no tienen id ni metadata; los archivos sí tienen metadata.
      const esCarpeta = !item.id && !meta;
      if (esCarpeta) {
        if (profundidad > 0) await listarCarpeta(ruta, profundidad - 1, salida);
        continue;
      }

      const bytes = Number(meta?.size ?? 0);
      const tipo = String(meta?.mimetype ?? '');
      const pareceImagen = tipo.startsWith('image/') || EXTENSION_IMAGEN.test(item.name);
      if (bytes > 0 && pareceImagen) {
        const heic = /heic|heif/i.test(tipo) || /\.(heic|heif)$/i.test(item.name);
        salida.push({ path: ruta, bytes, tipo, heic });
      }
    }
    if (items.length < TAMANO_PAGINA_STORAGE) break;
    offset += TAMANO_PAGINA_STORAGE;
  }
}

/**
 * Lista las fotos del bucket (ruta y peso), sin modificar nada.
 * `minimoBytes` filtra en el cliente las fotos pequeñas.
 */
export async function listarFotosStorage(minimoBytes = 0): Promise<FotoStorage[]> {
  if (!supabase) throw new Error('No hay conexión con Supabase.');
  const salida: FotoStorage[] = [];
  // Estructura: {userId}/businesses/{businessId}/{archivo}; los negocios en
  // revisión usan businessId = 'pending', igual que los demás.
  await listarCarpeta('', PROFUNDIDAD_STORAGE, salida);
  return salida.filter((f) => f.bytes >= minimoBytes).sort((a, b) => b.bytes - a.bytes);
}

/**
 * Descarga una foto, la comprime igual que al subir y la vuelve a guardar en
 * la MISMA ruta con upsert, para que las URLs de businesses.images no cambien.
 * Si la compresión no reduce el peso, no sube nada y devuelve el mismo tamaño.
 */
export async function optimizarFotoStorage(path: string): Promise<{ antes: number; despues: number }> {
  if (!supabase) throw new Error('No hay conexión con Supabase.');

  const { data: blob, error } = await supabase.storage.from(BUCKET).download(path);
  if (error || !blob) {
    throw new Error(`No se pudo descargar ${path}: ${error?.message ?? 'sin datos'}`);
  }

  const nombre = path.split('/').pop() || 'foto.jpg';
  const original = new File([blob], nombre, { type: blob.type || 'image/jpeg' });
  const comprimida = await comprimirImagen(original);

  if (comprimida.size >= original.size) {
    return { antes: original.size, despues: original.size };
  }

  const { error: errorSubida } = await supabase.storage
    .from(BUCKET)
    .upload(path, comprimida, {
      cacheControl: '3600',
      upsert: true,
      contentType: 'image/jpeg',
    });
  if (errorSubida) {
    throw new Error(`No se pudo guardar ${path}: ${errorSubida.message}`);
  }

  return { antes: original.size, despues: comprimida.size };
}
