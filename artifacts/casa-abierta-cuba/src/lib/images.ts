/** Helpers para limpiar y normalizar la columna de imágenes/fotos de un negocio.
 *
 * En la BD puede llegar como:
 *   - text[] real ('{"img1.jpg","img2.jpg"}')
 *   - texto serializado/JSON (["
https://..."])
 *   - csv por error de escritura
 *
 * Este módulo se usa al mapear filas del catálogo para que los componentes
 * BusinessCard / BusinessDetail siempre reciban string[] válido.
 */
import type { Business } from './types';

export function normalizePhotos(input: unknown): string[] {
  if (Array.isArray(input)) {
    // text[] nativo de PostgREST ya es array, pero puede venir como [""]
    // o con valores inválidos; filtramos solo urls no vacías.
    return input.filter((x): x is string => typeof x === 'string' && x.trim().length > 0);
  }

  if (typeof input === 'string') {
    const raw = input.trim();

    // 1) Intento JSON seguro
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed
          .map((x) => (typeof x === 'string' ? x.trim() : ''))
          .filter((url) => url.length > 0);
      }
      if (typeof parsed === 'string') {
        // JSON que resolvió a un solo string, tratar como posible lista CSV.
        return splitPhotosCsv(parsed);
      }
    } catch {
      // Intencionalmente no lanzamos: un valor mal formado puede venir de
      // escrituras legacy/manuales; caemos al parseo por coma.
    }

    return splitPhotosCsv(raw);
  }

  return [];
}

/** Divide un string por comas y limpia espacios/urls inválidas. */
function splitPhotosCsv(raw: string): string[] {
  return raw
    .split(/[,.]/)
    .map((s) => s.trim())
    .filter((url) => url.length > 0);
}

/** Extrae la primera foto válida para <img src>.
 *
 * Si el negocio expone un array de fotos, podemos evitar mostrar el logo
 * (normalmente el primer elemento) usando skipFirstLogoWhenAvailable.
 * Cuando no hay segunda foto válida, nos quedamos con la primera.
 */
export function firstPhoto(
  business: Business,
  options?: { skipFirstLogoWhenAvailable?: boolean },
): string | null {
  const photos = resolvePhotos(business);

  if (options?.skipFirstLogoWhenAvailable && photos.length > 1) {
    // Saltar el primer elemento sospechoso (logo) y tomar el siguiente válido.
    for (let i = 1; i < photos.length; i++) {
      const url = photos[i];
      if (typeof url === 'string' && url.trim().length > 0) return url.trim();
    }
  }

  for (const url of photos) {
    if (typeof url === 'string' && url.trim().length > 0) return url.trim();
  }

  return null;
}

/** Convierte la URL pública de Storage en una URL transformada (redimensionada)
 *  de Supabase: /storage/v1/render/image/public/... ?width=&quality=&resize=contain.
 *
 *  Importante: `resize=contain` conserva la proporción de la foto. Sin ese
 *  parámetro Supabase aplica `resize:fill` y, al pedir solo `width`, mantiene
 *  la altura original: la imagen sale aplastada/estirada (400x720 desde una
 *  foto cuadrada) y al mostrarla con cover se ve ampliada y borrosa.
 *
 *  Si la URL no es de Storage (o no es del tipo esperado) se devuelve tal cual,
 *  y si la transformación falla, el componente que la usa vuelve a la URL
 *  original con `onError`.
 */
export function photoTransform(url: string, width: number, quality = 70): string {
  if (!url) return url;
  const marca = '/storage/v1/object/public/';
  const i = url.indexOf(marca);
  if (i === -1) return url;
  const sinHash = url.split('#')[0];
  const corte = sinHash.indexOf('?');
  const limpia = corte >= 0 ? sinHash.slice(0, corte) : sinHash;
  const prefijo = `${limpia.slice(0, i)}/storage/v1/render/image/public/`;
  const ruta = limpia.slice(i + marca.length);
  return `${prefijo}${ruta}?width=${Math.round(width)}&quality=${quality}&resize=contain`;
}

/** Actúa como la fuente canónica del campo `photos` en el tipo `Business`. */
export function resolvePhotos(business: Business): string[] {
  if (Array.isArray(business.photos) && business.photos.length) return business.photos;
  if (business.photos === undefined && Array.isArray(business.images)) {
    return normalizePhotos(business.images);
  }
  if (typeof business.images === 'string') {
    return normalizePhotos(business.images);
  }
  return [];
}
