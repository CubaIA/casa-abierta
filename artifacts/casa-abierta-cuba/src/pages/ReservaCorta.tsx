/**
 * Enlace corto para publicaciones de Facebook: `/r/:slug`
 *
 * Busca el negocio por su `slug` y muestra la misma página de reserva que
 * `/reservar/:id`, sin cambiar la URL del navegador. Antes de mostrarla añade
 * `utm_source=facebook` y `utm_campaign=<slug>` a la URL actual, para que la
 * solicitud quede atribuida a la campaña en `public.leads`.
 *
 * Si el slug no existe o la consulta falla, se muestra un aviso simple con un
 * botón para volver al inicio.
 */

import { useEffect, useState } from 'react';
import { Link, useParams } from 'wouter';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Link2Off } from 'lucide-react';
import { getBusinessIdBySlug } from '@/lib/marketplace';
import { FormularioReserva } from '@/pages/Reservar';

/** Marca la campaña en la URL sin navegar ni recargar la página. */
function marcarCampana(slug: string): void {
  if (typeof window === 'undefined' || !slug) return;
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('utm_source', 'facebook');
    url.searchParams.set('utm_campaign', slug);
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  } catch {
    /* navegador sin History API: el enlace sigue funcionando sin UTM */
  }
}

export default function ReservaCorta() {
  const params = useParams<{ slug?: string }>();
  const slug = (params?.slug ?? '').trim();
  const { t } = useTranslation();

  const [businessId, setBusinessId] = useState<string | null>(null);
  const [estado, setEstado] = useState<'cargando' | 'listo' | 'invalido'>('cargando');

  useEffect(() => {
    marcarCampana(slug);

    if (!slug) {
      setEstado('invalido');
      return;
    }

    let cancelado = false;
    setEstado('cargando');
    getBusinessIdBySlug(slug)
      .then((id) => {
        if (cancelado) return;
        if (!id) {
          setEstado('invalido');
          return;
        }
        setBusinessId(id);
        setEstado('listo');
      })
      .catch(() => {
        if (cancelado) return;
        setEstado('invalido');
      });

    return () => {
      cancelado = true;
    };
  }, [slug]);

  // Misma página y formulario que `/reservar/:id`, con el id ya resuelto.
  if (estado === 'listo' && businessId) return <FormularioReserva businessId={businessId} />;

  if (estado === 'cargando') {
    return (
      <div className="page-shell">
        <div className="h-44 animate-pulse rounded-2xl bg-azul/10" />
        <div className="mt-4 h-6 w-2/3 animate-pulse rounded-full bg-azul/10" />
        <span className="sr-only">{t('common.loading')}</span>
      </div>
    );
  }

  return (
    <div className="page-shell grid place-items-center py-20 text-center">
      <div className="max-w-md">
        <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-azul-200 text-azul">
          <Link2Off size={30} aria-hidden />
        </span>
        <h1 className="mt-5 text-3xl font-extrabold text-azul">
          {t('reserva_corta.invalid_title')}
        </h1>
        <p className="mt-2 text-tinta/70">{t('reserva_corta.invalid_text')}</p>
        <Link href="/" className="button-primary mt-5 inline-flex">
          <ArrowLeft size={16} aria-hidden /> {t('reserva_corta.go_home')}
        </Link>
      </div>
    </div>
  );
}
