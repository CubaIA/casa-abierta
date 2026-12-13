/** Compresión de fotos en el navegador antes de subirlas a Storage.
 *
 * Regla única para todo el sitio: lado más largo máximo 1600 px, JPEG calidad
 * 0.8 y salida siempre en JPEG. Se usa al subir fotos y en la herramienta de
 * administración que reoptimiza fotos ya guardadas.
 */

export const LADO_MAXIMO = 1600;
export const CALIDAD_JPEG = 0.8;

/** ¿El archivo parece HEIC/HEIF? Algunos navegadores no lo decodifican. */
export function esHeic(file: File): boolean {
  return /heic|heif/i.test(file.type) || /\.(heic|heif)$/i.test(file.name);
}

function nombreJpeg(name: string): string {
  const base = name.replace(/\.[^./\\]+$/, '').trim();
  return `${base || 'foto'}.jpg`;
}

function dimensiones(w: number, h: number): { ancho: number; alto: number } {
  const mayor = Math.max(w, h);
  if (mayor <= LADO_MAXIMO) return { ancho: w, alto: h };
  const escala = LADO_MAXIMO / mayor;
  return { ancho: Math.max(1, Math.round(w * escala)), alto: Math.max(1, Math.round(h * escala)) };
}

type Dibujable = ImageBitmap | HTMLImageElement;

async function decodificar(file: File): Promise<Dibujable> {
  if (typeof createImageBitmap === 'function') {
    try {
      // imageOrientation respeta la rotación EXIF de las fotos de móvil.
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      /* Algunos navegadores no aceptan la opción: se intenta con <img>. */
    }
  }
  return await new Promise<HTMLImageElement>((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('No se pudo decodificar la imagen'));
    };
    img.src = url;
  });
}

/** Convierte cualquier foto legible a JPEG de 1600 px máx. y calidad 0.8. */
export async function comprimirImagen(file: File): Promise<File> {
  if (!file.type.startsWith('image/') && !esHeic(file)) {
    throw new Error(`«${file.name}» no es una imagen. Elige una foto en JPG, PNG o WebP.`);
  }

  let fuente: Dibujable;
  try {
    fuente = await decodificar(file);
  } catch {
    throw new Error(
      esHeic(file)
        ? `La foto «${file.name}» es HEIC y este navegador no puede convertirla. Súbela de nuevo en JPG, PNG o WebP.`
        : `No se pudo leer la foto «${file.name}». Súbela de nuevo en JPG, PNG o WebP.`,
    );
  }

  try {
    const originalAncho = fuente instanceof HTMLImageElement ? fuente.naturalWidth : fuente.width;
    const originalAlto = fuente instanceof HTMLImageElement ? fuente.naturalHeight : fuente.height;
    if (!originalAncho || !originalAlto) throw new Error('La imagen no tiene tamaño válido.');

    const { ancho, alto } = dimensiones(originalAncho, originalAlto);
    const canvas = document.createElement('canvas');
    canvas.width = ancho;
    canvas.height = alto;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('El navegador no puede preparar la imagen.');

    // Fondo blanco: un PNG con transparencia no debe salir con fondo negro.
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, ancho, alto);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(fuente, 0, 0, ancho, alto);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', CALIDAD_JPEG),
    );
    if (!blob) throw new Error('No se pudo convertir la foto a JPEG.');

    return new File([blob], nombreJpeg(file.name), {
      type: 'image/jpeg',
      lastModified: file.lastModified,
    });
  } finally {
    if (fuente instanceof ImageBitmap) fuente.close();
  }
}
