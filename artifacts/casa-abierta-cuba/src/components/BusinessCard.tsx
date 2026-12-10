import { useEffect, useState, type MouseEvent } from 'react';
import { Link } from 'wouter';
import { Heart, ImageOff, Info, MapPin, MessageCircle, Star } from 'lucide-react';
import type { Business } from '@/lib/types';
import { firstPhoto, photoTransform } from '@/lib/images';
import { SelloVerificado } from './SelloVerificado';
import { IconosServicios } from './IconosServicios';

/** Precio legible para las tarjetas ("$12 USD"). */
export function formatPrice(business: Business): string | null {
  if (business.price_amount === null || business.price_amount === undefined) return null;
  const amount = Number(business.price_amount);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const currency = (business.price_currency || 'USD').toUpperCase();
  const pretty = Number.isInteger(amount) ? amount.toString() : amount.toFixed(2);
  return `$${pretty} ${currency}`;
}

/** "por noche" sólo cuando el negocio es alojamiento. */
export function priceUnit(business: Business): string {
  return business.service_type === 'alojamiento' ? 'por noche' : '';
}

interface BusinessCardProps {
  business: Business;
  serviceLabel?: string;
  favorite?: boolean;
  onToggleFavorite?: (business: Business) => void;
  /** carousel = fila deslizable; grid = rejilla de página. */
  layout?: 'carousel' | 'grid';
  className?: string;
}

export function BusinessCard({
  business,
  favorite = false,
  onToggleFavorite,
  layout = 'carousel',
  className = '',
}: BusinessCardProps) {
  // Portada: SIEMPRE la primera foto válida del arreglo (images[0]).
  const photo = firstPhoto(business);
  // Se sirve la transformación de Storage a 400 px para no bajar la foto
  // original. La URL es estable (sin parámetros aleatorios), así que el
  // navegador y la CDN pueden cachearla. Si la transformación falla se vuelve
  // a la URL original una sola vez.
  const [transformFallida, setTransformFallida] = useState(false);
  useEffect(() => {
    setTransformFallida(false);
  }, [photo]);
  const photoSrc = photo ? (transformFallida ? photo : photoTransform(photo, 640, 70)) : null;
  const price = formatPrice(business);
  const unit = priceUnit(business);
  const rating = typeof business.rating === 'number' ? business.rating : null;
  // Reseñas aprobadas que ya cuenta el catálogo (una sola consulta para toda
  // la lista). Con 0 no se muestra nada.
  const resenas = typeof business.review_count === 'number' ? business.review_count : 0;
  const href = `/negocio/${business.id}`;
  const featured = business.featured === true;
  // Pie de foto: SOLO la experiencia contada por el anfitrión y, si no la hay,
  // la ubicación. Nunca idiomas ni «ideal para» (esos campos no se leen aquí).
  const experiencia = (business.experience_details ?? '').trim();
  const pieFoto = experiencia || `${business.municipality}, ${business.province}`;
  const width = layout === 'grid' ? 'w-full' : 'w-[68vw] max-w-[280px] shrink-0 snap-start sm:w-64';

  function onHeart(e: MouseEvent<HTMLButtonElement>) {
    e.preventDefault();
    e.stopPropagation();
    onToggleFavorite?.(business);
  }

  return (
    <article
      className={`group relative ${width} ${
        featured ? 'rounded-[1.15rem] border-2 border-yellow-500 p-1.5' : 'rounded-2xl border border-borde bg-white p-1.5 shadow-sm'
      } ${className}`}
    >
      {/* Imagen 4:3 con bordes redondeados: el contenedor manda la proporción
          y la foto solo se recorta (cover), nunca se estira ni se amplía. */}
      <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-azul-700">
        <Link href={href} aria-label={`Ver ${business.name}`} className="absolute inset-0 block">
          {photoSrc ? (
            <img
              src={photoSrc}
              alt={`Foto de ${business.name}`}
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover"
              style={{ objectFit: 'cover', objectPosition: 'center' }}
              onError={(e) => {
                if (photo && photoSrc !== photo && !transformFallida) {
                  setTransformFallida(true);
                  return;
                }
                (e.currentTarget as HTMLImageElement).style.opacity = '0';
              }}
            />
          ) : (
            <span className="grid h-full w-full place-items-center text-white/70">
              <ImageOff size={34} aria-hidden />
            </span>
          )}
        </Link>

        {/* Marco postal: franja crema con el pie de foto y los servicios. */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 rounded-b-2xl border-t border-borde bg-white/95 px-3 py-2 backdrop-blur-[2px]">
          <p className="flex items-start gap-1.5 text-[11px] font-semibold leading-snug text-tinta/85">
            {experiencia ? (
              <Info size={12} aria-hidden className="mt-0.5 shrink-0 text-verde-700" />
            ) : (
              <MapPin size={12} aria-hidden className="mt-0.5 shrink-0 text-verde-700" />
            )}
            <span className="line-clamp-1">{pieFoto}</span>
          </p>
          <IconosServicios business={business} size={13} className="mt-1.5" />
        </div>

        {featured && (
          <span className="pointer-events-none absolute left-3 top-3 z-10 rounded-full bg-yellow-500 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-black shadow-sm">
            ⭐ Premium
          </span>
        )}

        {business.lgbt_friendly && (
          <span
            className={`pointer-events-none absolute left-3 rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-azul ${
              featured ? 'top-10' : 'top-3'
            }`}
          >
            LGBTQ+ friendly
          </span>
        )}

        {/* Sello de calidad: solo si el administrador verificó el negocio. */}
        <SelloVerificado verified={business.verified === true} className="absolute right-3 top-14 z-10" />

        {onToggleFavorite && (
          <button
            type="button"
            onClick={onHeart}
            aria-pressed={favorite}
            aria-label={favorite ? `Quitar ${business.name} de favoritos` : `Guardar ${business.name} en favoritos`}
            className="absolute right-3 top-3 z-10 grid h-9 w-9 place-items-center rounded-full bg-black/25 text-white backdrop-blur transition hover:bg-black/40"
          >
            <Heart size={18} className={favorite ? 'fill-[#FF385C] text-[#FF385C]' : 'text-white'} aria-hidden />
          </button>
        )}
      </div>

      {/* Título, precio y calificación */}
      <Link href={href} className="mt-2.5 block focus:outline-none">
        <h3 className="truncate font-bold leading-snug text-azul group-hover:underline">{business.name}</h3>
        <p className="mt-0.5 flex w-full items-center gap-1 truncate text-sm text-tinta/60">
          <MapPin size={12} aria-hidden className="shrink-0" />
          {business.municipality}, {business.province}
        </p>
        <p className="mt-1 flex items-center gap-1 truncate text-sm text-tinta/75">
          {price ? (
            <>
              <span className="font-bold text-tinta">{price}</span>
              {unit ? <span>{unit}</span> : null}
            </>
          ) : (
            <span className="font-bold text-tinta">Precio a consultar</span>
          )}
          <span aria-hidden className="text-tinta/40">
            ·
          </span>
          <Star size={12} className="shrink-0 fill-tinta/80" aria-hidden />
          <span className="font-semibold text-tinta">{rating !== null ? rating.toFixed(2) : ''}</span>
          {resenas > 0 && (
            <span
              className="inline-flex shrink-0 items-center gap-0.5 text-tinta/60"
              aria-label={`${resenas} ${resenas === 1 ? 'reseña' : 'reseñas'}`}
            >
              <MessageCircle size={12} aria-hidden className="shrink-0" />
              {resenas}
            </span>
          )}
        </p>
      </Link>
    </article>
  );
}
