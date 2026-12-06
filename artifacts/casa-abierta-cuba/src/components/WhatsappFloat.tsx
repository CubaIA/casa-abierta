import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'wouter';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { SUPPORT_WHATSAPP, whatsappLink } from '@/lib/whatsapp';

/**
 * Rutas donde la burbuja no debe aparecer: administración, acceso y panel del
 * anfitrión. Se comparan también sus subrutas (`/admin/loquesea`).
 */
const RUTAS_SIN_BURBUJA = ['/admin', '/anfitrion', '/entrar', '/update-password'];

const MENSAJE_HOTEL_ES = 'Hola, quiero información sobre hoteles en Cuba';
const MENSAJE_HOTEL_EN = 'Hello, I would like information about hotels in Cuba';
const MENSAJE_TRASLADO_ES = 'Hola, necesito un traslado en Cuba';
const MENSAJE_TRASLADO_EN = 'Hello, I need a transfer in Cuba';

/** Icono de WhatsApp (lucide no incluye iconos de marca). */
function IconoWhatsApp({ size = 28 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden
      focusable="false"
    >
      <path d="M12.04 2c-5.5 0-9.96 4.46-9.96 9.96 0 1.76.46 3.48 1.34 5L2 22l5.17-1.36a9.9 9.9 0 0 0 4.87 1.27h.01c5.5 0 9.96-4.46 9.96-9.96S17.54 2 12.04 2Zm0 18.13h-.01a8.2 8.2 0 0 1-4.19-1.15l-.3-.18-3.07.8.82-3-.2-.31a8.18 8.18 0 0 1-1.26-4.37c0-4.54 3.7-8.23 8.24-8.23 2.2 0 4.26.86 5.82 2.41a8.18 8.18 0 0 1 2.41 5.83c0 4.54-3.7 8.2-8.26 8.2Zm4.52-6.16c-.25-.12-1.47-.72-1.69-.81-.23-.08-.39-.12-.56.13-.16.24-.64.8-.78.97-.15.16-.29.18-.54.06-.25-.12-1.05-.39-2-1.23-.74-.66-1.24-1.47-1.38-1.72-.15-.25-.02-.38.11-.5.11-.11.25-.29.37-.43.12-.15.16-.25.25-.41.08-.17.04-.31-.02-.43-.06-.12-.56-1.35-.77-1.85-.2-.48-.41-.42-.56-.43h-.48c-.17 0-.43.06-.66.31-.23.25-.86.85-.86 2.07 0 1.22.89 2.4 1.01 2.56.12.17 1.75 2.67 4.23 3.74.59.26 1.05.41 1.41.52.59.19 1.13.16 1.56.1.48-.07 1.47-.6 1.68-1.18.21-.58.21-1.07.15-1.18-.06-.11-.22-.17-.47-.29Z" />
    </svg>
  );
}

/**
 * Burbuja flotante de WhatsApp con panel de hotel/traslado.
 *
 * Se pinta en las páginas públicas (el Layout la monta una sola vez). En
 * móvil sube por encima del menú inferior; nunca tapa los accesos de la
 * cabecera. Los textos van en el idioma activo de la plataforma (ES/EN).
 */
export function WhatsappFloat() {
  const [abierto, setAbierto] = useState(false);
  const contenedor = useRef<HTMLDivElement | null>(null);
  const [location] = useLocation();
  const { t, i18n } = useTranslation();

  const oculta = RUTAS_SIN_BURBUJA.some(
    (ruta) => location === ruta || location.startsWith(`${ruta}/`),
  );

  // Al cambiar de página el panel se cierra.
  useEffect(() => setAbierto(false), [location]);

  useEffect(() => {
    if (!abierto) return;
    const alTocarFuera = (e: MouseEvent | TouchEvent) => {
      if (contenedor.current && !contenedor.current.contains(e.target as Node)) {
        setAbierto(false);
      }
    };
    const alPulsar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAbierto(false);
    };
    document.addEventListener('mousedown', alTocarFuera);
    document.addEventListener('touchstart', alTocarFuera);
    document.addEventListener('keydown', alPulsar);
    return () => {
      document.removeEventListener('mousedown', alTocarFuera);
      document.removeEventListener('touchstart', alTocarFuera);
      document.removeEventListener('keydown', alPulsar);
    };
  }, [abierto]);

  if (oculta) return null;

  const enIngles = (i18n.resolvedLanguage || i18n.language || 'es').toLowerCase().startsWith('en');
  const enlaceHotel = whatsappLink(SUPPORT_WHATSAPP, enIngles ? MENSAJE_HOTEL_EN : MENSAJE_HOTEL_ES);
  const enlaceTraslado = whatsappLink(
    SUPPORT_WHATSAPP,
    enIngles ? MENSAJE_TRASLADO_EN : MENSAJE_TRASLADO_ES,
  );

  return (
    <div
      ref={contenedor}
      className="fixed right-4 z-50 flex flex-col items-end bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-6 md:right-6"
    >
      {abierto && (
        <div
          role="dialog"
          aria-modal="false"
          aria-labelledby="whatsapp-panel-titulo"
          className="mb-3 w-[min(20rem,calc(100vw-2rem))] rounded-2xl border border-borde bg-white p-4 text-left shadow-2xl"
        >
          <div className="flex items-start justify-between gap-3">
            <p
              id="whatsapp-panel-titulo"
              className="text-sm font-extrabold leading-snug text-azul"
            >
              {t('whatsapp.title')}
            </p>
            <button
              type="button"
              onClick={() => setAbierto(false)}
              aria-label={t('whatsapp.close')}
              className="-mr-1 -mt-1 grid h-9 w-9 shrink-0 place-items-center rounded-full text-texto-suave transition hover:bg-arena hover:text-azul"
            >
              <X size={18} aria-hidden />
            </button>
          </div>

          <div className="mt-3 flex flex-col gap-2">
            <a
              href={enlaceHotel}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 w-full items-center justify-center rounded-full bg-azul px-4 py-2.5 text-sm font-bold text-white transition hover:bg-azul-600"
            >
              {t('whatsapp.hotel')}
            </a>
            <a
              href={enlaceTraslado}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 w-full items-center justify-center rounded-full border border-azul px-4 py-2.5 text-sm font-bold text-azul transition hover:bg-azul/5"
            >
              {t('whatsapp.transfer')}
            </a>
          </div>

          <p className="mt-3 text-[11px] leading-relaxed text-texto-suave">{t('whatsapp.note')}</p>
        </div>
      )}

      <button
        type="button"
        onClick={() => setAbierto((v) => !v)}
        aria-label="Contactar por WhatsApp"
        aria-haspopup="dialog"
        aria-expanded={abierto}
        title="WhatsApp"
        className="grid h-14 w-14 place-items-center rounded-full bg-[#25D366] text-white shadow-lg ring-1 ring-black/10 transition hover:bg-[#1EBE5A] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#25D366]/40"
      >
        <IconoWhatsApp size={30} />
      </button>
    </div>
  );
}
