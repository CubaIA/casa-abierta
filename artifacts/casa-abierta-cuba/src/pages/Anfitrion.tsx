import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearch } from 'wouter';
import { Trash2, MinusCircle } from 'lucide-react';
import { Building2, CalendarCheck, Inbox, MessageCircle, Pencil, Plus, PlusCircle, RefreshCw } from 'lucide-react';
import {
  DEMO_CATEGORIES,
  listCategories,
  listIncomingRequests,
  listMyBusinesses,
  setRequestStatus,
  submitBusiness,
  SERVICE_TYPES,
} from '@/lib/marketplace';
import { removeBusinessImages, uploadBusinessImages } from '@/lib/storage';
import { resolvePhotos } from '@/lib/images';
import { actualizarEstadoLead, listarLeadsDelAnfitrion } from '@/lib/leads';
import type { Business, BusinessRow, Lead, LeadStatus, RequestStatus, SubmitBusinessInput } from '@/lib/types';
import { useAuth } from '@/lib/auth';
import { esMasterAgent, normalizeRole } from '@/lib/roles';
import { supabase } from '@/lib/supabase';
import { AvisoError } from '@/components/AvisoError';
import { BotonChatLead } from '@/components/BotonChatLead';
import {
  ADMIN_WHATSAPP,
  SUPPORT_WHATSAPP,
  mensajeRevisionNegocio,
  whatsappLink,
} from '@/lib/whatsapp';

const REQUEST_STATUS_LABEL: Record<RequestStatus, { label: string; badge: string }> = {
  new: { label: 'Nueva', badge: 'badge-blue' },
  reviewing: { label: 'En revisión', badge: 'badge-gold' },
  accepted: { label: 'Aceptada', badge: 'badge-green' },
  completed: { label: 'Completada', badge: 'badge-green' },
  cancelled: { label: 'Cancelada', badge: 'badge-red' },
};

const LEAD_STATUS: Record<LeadStatus, { label: string; badge: string }> = {
  pending: { label: 'Pendiente', badge: 'badge-gold' },
  contacted: { label: 'Contactado', badge: 'badge-blue' },
  booked: { label: 'Reservado', badge: 'badge-green' },
};

const BUSINESS_STATUS: Record<string, { label: string; badge: string }> = {
  pending: { label: 'Pendiente de revisión', badge: 'badge-gold' },
  approved: { label: 'Aprobado', badge: 'badge-green' },
  rejected: { label: 'Rechazado', badge: 'badge-red' },
  suspended: { label: 'Suspendido', badge: 'badge-red' },
};

export default function Anfitrion() {
  const { userId, profile, loading } = useAuth();
  const [tab, setTab] = useState<'form' | 'businesses' | 'requests' | 'leads'>('businesses');
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [requests, setRequests] = useState<BusinessRow[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [error, setError] = useState<string | null>(null);
  /** Ficha abierta en el editor de «Mis negocios». */
  const [editingId, setEditingId] = useState<string | null>(null);
  const [cargadoUnaVez, setCargadoUnaVez] = useState(false);
  const search = useSearch();
  const editarParam = new URLSearchParams(search).get('editar');
  const editarAplicado = useRef<string | null>(null);

  const load = useCallback(async () => {
    if (!userId) return;
    try {
      const [bs, rs, ls] = await Promise.all([
        listMyBusinesses(userId),
        listIncomingRequests(userId),
        listarLeadsDelAnfitrion(userId),
      ]);
      setBusinesses(bs);
      setRequests(rs);
      setLeads(ls);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error cargando tu panel');
    } finally {
      setCargadoUnaVez(true);
    }
  }, [userId]);

  /** ?editar=<id>: abre la edición solo si la ficha pertenece al usuario. */
  useEffect(() => {
    if (!editarParam || loading || !cargadoUnaVez) return;
    if (editarAplicado.current === editarParam) return;
    editarAplicado.current = editarParam;
    const propia = businesses.find((b) => b.id === editarParam);
    if (propia) {
      setTab('businesses');
      setEditingId(propia.id);
    } else {
      setError('No encontramos esa ficha entre tus negocios o no te pertenece.');
    }
  }, [editarParam, loading, cargadoUnaVez, businesses]);

  /** Cambia el estado de una solicitud de reserva y refresca la lista. */
  const cambiarEstadoLead = useCallback(async (id: string, status: LeadStatus) => {
    if (!userId) return;
    setError(null);
    try {
      await actualizarEstadoLead(id, status);
      setLeads(await listarLeadsDelAnfitrion(userId));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo actualizar la solicitud');
    }
  }, [userId]);

  useEffect(() => {
    document.title = 'Panel de anfitrión | Casa Abierta Cuba';
    if (!loading) void load();
  }, [loading, load]);

  if (!userId) {
    return (
      <div className="page-shell">
        <div className="empty-state">
          <p>Inicia sesión como anfitrión para publicar tu negocio.</p>
          <Link href="/entrar" className="button-primary mt-3 inline-flex">Entrar</Link>
        </div>
      </div>
    );
  }

  // Los viajeros no ven el panel; «provider», «anfitrion» y «admin» sí.
  if (profile && normalizeRole(profile.role) === 'traveler') {
    return (
      <div className="page-shell">
        <div className="empty-state">
          <p>Tu cuenta es de viajero. Los anfitriones publican negocios; si quieres publicar, contacta con nosotros
            para revisar el cambio de rol.</p>
          <Link href="/contacto" className="button-primary mt-3 inline-flex">Contactar al equipo</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="page-shell">
      <p className="section-kicker">Anfitrión</p>
      <h1 className="text-3xl font-extrabold text-azul">Mi panel</h1>
      <p className="mt-2 text-tinta/70">
        Publica tus servicios y responde a las solicitudes de viajeros. Toda alta se revisa antes de aparecer en el
        catálogo.
      </p>

      {(esMasterAgent(profile?.role) || businesses.length > 1) && (
        <Link href="/agencia" className="button-primary mt-4 inline-flex">
          <Building2 size={15} /> Panel de agencia (B2B)
        </Link>
      )}

      <div className="mt-5 flex flex-wrap gap-2" role="tablist">
        <button className={`button-ghost ${tab === 'businesses' ? '!bg-azul !text-white !border-azul' : ''}`} onClick={() => setTab('businesses')} role="tab" aria-selected={tab === 'businesses'}>
          <Building2 size={15} /> Mis negocios ({businesses.length})
        </button>
        <button className={`button-ghost ${tab === 'requests' ? '!bg-azul !text-white !border-azul' : ''}`} onClick={() => setTab('requests')} role="tab" aria-selected={tab === 'requests'}>
          <Inbox size={15} /> Solicitudes ({requests.length})
        </button>
        <button className={`button-ghost ${tab === 'leads' ? '!bg-azul !text-white !border-azul' : ''}`} onClick={() => setTab('leads')} role="tab" aria-selected={tab === 'leads'}>
          <CalendarCheck size={15} /> Solicitudes (Leads) ({leads.length})
        </button>
        <button className={`button-ghost ${tab === 'form' ? '!bg-azul !text-white !border-azul' : ''}`} onClick={() => setTab('form')} role="tab" aria-selected={tab === 'form'}>
          <PlusCircle size={15} /> Nueva publicación
        </button>
      </div>

      <div className="panel mt-5 border border-borde bg-superficie">
        <p className="text-sm font-extrabold text-azul">Registrarse y publicar tu negocio es GRATIS.</p>
        <p className="mt-1 text-sm text-tinta/75">
          El plan Premium es opcional y sirve para destacar tu negocio y obtener mayor visibilidad, gestionado por Casa
          Abierta Cuba.
        </p>
        <a
          href="https://wa.me/+5356289645?text=Hola,%20quiero%20información%20sobre%20promoción%20fuera%20de%20la%20app%20de%20mi%20negocio%20en%20Casa%20Abierta%20Cuba"
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 inline-flex items-center gap-2 rounded-full bg-verde px-4 py-2 text-sm font-bold text-white hover:brightness-95"
        >
          <MessageCircle size={15} aria-hidden /> ¿Deseas promoción fuera de la app? Contáctanos
        </a>
      </div>

      <AvisoError mensaje={error} className="mt-4" />

      {tab === 'businesses' && editingId && businesses.some((b) => b.id === editingId) && (
        <BusinessEditPanel
          key={editingId}
          business={businesses.find((b) => b.id === editingId)!}
          userId={userId}
          onRefresh={load}
          onClose={() => setEditingId(null)}
        />
      )}

      {tab === 'businesses' && !(editingId && businesses.some((b) => b.id === editingId)) && (
        <div className="mt-5 space-y-3">
          <div className="flex justify-between items-center">
            <PaymentButton />
            <button className="button-ghost" onClick={() => void load()}>
              <RefreshCw size={14} /> Actualizar
            </button>
          </div>
          {businesses.length === 0 && (
            <div className="empty-state">
              <p>Aún no has publicado ningún negocio.</p>
              <button className="button-primary mt-3" onClick={() => setTab('form')}>Crear mi primera ficha</button>
            </div>
          )}
          {businesses.map((b) => {
            const st = BUSINESS_STATUS[b.status] ?? { label: b.status, badge: 'badge-neutral' };
            return (
              <article key={b.id} className="panel">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-extrabold text-azul">{b.name}</h2>
                    <p className="text-xs text-tinta/55">{b.municipality}, {b.province} · {b.service_type}</p>
                  </div>
                  <span className={`badge ${st.badge}`}>{st.label}</span>
                </div>
                <p className="mt-2 text-sm text-tinta/75">{b.description}</p>
                {b.status === 'approved' && (
                  <Link href={`/negocio/${b.id}`} className="text-link mt-2 inline-flex text-sm">Ver en el catálogo</Link>
                )}
                <button
                  type="button"
                  className="button-ghost mt-2 inline-flex items-center gap-1.5 !py-1.5 !px-3 text-sm font-bold sm:ml-3"
                  onClick={() => setEditingId(b.id)}
                >
                  <Pencil size={14} aria-hidden /> Editar ficha
                </button>
              </article>
            );
          })}
        </div>
      )}

      {tab === 'requests' && (
        <div className="mt-5 space-y-3">
          {requests.length === 0 && (
            <div className="empty-state">
              <p>No hay solicitudes todavía. Cuando un viajero te escriba, aparecerá aquí.</p>
            </div>
          )}
          {requests.map((r) => {
            const st = REQUEST_STATUS_LABEL[r.status];
            return (
              <article key={r.id} className="panel">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-extrabold text-azul">{r.business?.name ?? 'Negocio'}</h2>
                    <p className="text-xs text-tinta/55">
                      {new Date(r.created_at).toLocaleDateString('es-ES')} · Servicio: {r.service_requested || '—'}
                    </p>
                  </div>
                  <span className={`badge ${st.badge}`}>{st.label}</span>
                </div>
                <p className="mt-2 text-sm text-tinta/80">{r.message}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {r.status === 'new' && (
                    <RequestStatusButton id={r.id} to="reviewing" onDone={load}>Marcar en revisión</RequestStatusButton>
                  )}
                  {(r.status === 'new' || r.status === 'reviewing') && (
                    <RequestStatusButton id={r.id} to="accepted" onDone={load} variant="primary">Aceptar</RequestStatusButton>
                  )}
                  {r.status === 'accepted' && (
                    <RequestStatusButton id={r.id} to="completed" onDone={load} variant="primary">Marcar completada</RequestStatusButton>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {tab === 'leads' && (
        <div className="mt-5 space-y-3">
          <div className="flex justify-end">
            <button className="button-ghost" onClick={() => void load()}>
              <RefreshCw size={14} /> Actualizar
            </button>
          </div>
          {leads.length === 0 && (
            <div className="empty-state">
              <p>No has recibido solicitudes de reserva todavía. Cuando un viajero pida disponibilidad en una de tus fichas, aparecerá aquí.</p>
            </div>
          )}
          {leads.map((l) => {
            const st = LEAD_STATUS[l.status] ?? LEAD_STATUS.pending;
            const negocio = businesses.find((b) => b.id === l.business_id);
            return (
              <article key={l.id} className="panel">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-extrabold text-azul">{l.tourist_name}</h2>
                    <p className="text-xs text-tinta/55">
                      {negocio?.name ?? 'Tu negocio'} · {new Date(l.created_at).toLocaleString('es-ES')}
                    </p>
                  </div>
                  <span className={`badge ${st.badge}`}>{st.label}</span>
                </div>
                <div className="mt-2 grid gap-1 text-sm text-tinta/80 sm:grid-cols-2">
                  <p>Llegada: <strong>{l.check_in ?? '—'}</strong></p>
                  <p>Salida: <strong>{l.check_out ?? '—'}</strong></p>
                  <p>Huéspedes: <strong>{l.guests ?? '—'}</strong></p>
                  <p>Presupuesto: <strong>{l.budget ?? 'A consultar'}</strong></p>
                  <p>Correo: {l.host_authorized_at && l.tourist_email ? <a className="text-link" href={`mailto:${l.tourist_email}`}>{l.tourist_email}</a> : '—'}</p>
                  <p>Teléfono: {l.host_authorized_at && l.tourist_phone ? <a className="text-link" href={`tel:${l.tourist_phone}`}>{l.tourist_phone}</a> : '—'}</p>
                </div>
                {l.message && <p className="mt-2 text-sm text-tinta/75">{l.message}</p>}
                <div className="mt-3 flex flex-wrap gap-2">
                  {l.status === 'pending' && (
                    <button className="button-ghost" onClick={() => void cambiarEstadoLead(l.id, 'contacted')}>
                      Marcar contactado
                    </button>
                  )}
                  {l.status !== 'booked' && (
                    <button className="button-primary !py-1.5 !px-3 text-sm" onClick={() => void cambiarEstadoLead(l.id, 'booked')}>
                      Marcar reservado
                    </button>
                  )}
                  {l.host_authorized_at ? (
                    <BotonChatLead leadId={l.id} />
                  ) : (
                    <p className="text-sm text-tinta/75">
                      Casa Abierta Cuba está revisando esta solicitud. Te avisaremos cuando puedas contactar al viajero.
                    </p>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {tab === 'form' && (
        <BusinessForm
          onDone={() => {
            setTab('businesses');
            void load();
          }}
        />
      )}
    </div>
  );
}

/** Máximo de fotos por ficha (misma regla que el formulario de alta). */
const MAX_FOTOS_EDICION = 8;

interface FotoNuevaEdicion {
  file: File;
  preview: string;
}

/** Traduce a español los errores conocidos del RPC `host_edit_business`. */
function traducirErrorHost(mensaje: string): string {
  if (/could not find the function|PGRST202|does not exist/i.test(mensaje)) {
    return 'La edición de fichas no está disponible en el servidor. Avisa al equipo de Casa Abierta.';
  }
  if (/permission denied|not authorized|no autorizado|sin permiso|row-level security|violates/i.test(mensaje)) {
    return 'No tienes permiso para editar esta ficha. Solo su dueño puede cambiarla.';
  }
  if (/entre 20 y 1200|al menos 20|20 caracteres/i.test(mensaje)) {
    return 'La descripción debe tener al menos 20 caracteres.';
  }
  return `No se pudieron guardar los cambios: ${mensaje}`;
}

/**
 * Edición de una ficha existente desde «Mis negocios».
 * Solo cambia descripción, «Detalles de la experiencia» y fotos, mediante el RPC
 * `host_edit_business` (solo el dueño puede usarlo).
 */
function BusinessEditPanel({
  business,
  userId,
  onRefresh,
  onClose,
}: {
  business: Business;
  userId: string;
  onRefresh: () => Promise<void> | void;
  onClose: () => void;
}) {
  const [description, setDescription] = useState(business.description ?? '');
  const [experienceDetails, setExperienceDetails] = useState(business.experience_details ?? '');
  const [fotos, setFotos] = useState<string[]>(() => resolvePhotos(business));
  const [quitadas, setQuitadas] = useState<string[]>([]);
  const [nuevas, setNuevas] = useState<FotoNuevaEdicion[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);

  const totalFotos = fotos.length + nuevas.length;

  const quitarFoto = (i: number) => {
    const url = fotos[i];
    setOk(false);
    setFotos(fotos.filter((_, j) => j !== i));
    setQuitadas((prev) => [...prev, url]);
  };

  /** Mueve una foto existente a la posición 0: será la portada del catálogo. */
  const usarComoPortada = (i: number) => {
    setOk(false);
    setFotos((prev) => {
      const copia = [...prev];
      const [url] = copia.splice(i, 1);
      if (url) copia.unshift(url);
      return copia;
    });
  };

  const quitarNueva = (i: number) => {
    setOk(false);
    URL.revokeObjectURL(nuevas[i].preview);
    setNuevas(nuevas.filter((_, j) => j !== i));
  };

  const anadirFotos = (files: File[]) => {
    if (!files.length) return;
    setError(null);
    setOk(false);
    const espacio = MAX_FOTOS_EDICION - totalFotos;
    if (espacio <= 0) {
      setError('Ya tienes 8 fotos (el máximo). Quita alguna antes de añadir otra.');
      return;
    }
    const aceptadas = files.slice(0, espacio);
    if (files.length > espacio) {
      setError(`Máximo ${MAX_FOTOS_EDICION} fotos por ficha: solo se añadieron ${espacio}.`);
    }
    setNuevas((prev) => [...prev, ...aceptadas.map((f) => ({ file: f, preview: URL.createObjectURL(f) }))]);
  };

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setOk(false);
    const desc = description.trim();
    if (desc.length < 20) {
      setError('La descripción debe tener al menos 20 caracteres.');
      return;
    }
    if (totalFotos > MAX_FOTOS_EDICION) {
      setError(`Máximo ${MAX_FOTOS_EDICION} fotos por ficha.`);
      return;
    }
    if (!supabase) {
      setError('No hay conexión con el servidor: no se pueden guardar los cambios.');
      return;
    }
    setBusy(true);
    try {
      let subidas: string[] = [];
      if (nuevas.length) {
        let avisoFoto: string | null = null;
        subidas = await uploadBusinessImages(
          userId,
          business.id,
          nuevas.map((n) => n.file),
          { onError: (m) => { avisoFoto = m; } },
        );
        if (avisoFoto) throw new Error(avisoFoto);
        if (!subidas.length) {
          throw new Error('No se pudieron subir las fotos: comprueba el formato (jpg/png/webp) y el tamaño.');
        }
      }
      const finales = [...fotos, ...subidas];
      if (finales.length > MAX_FOTOS_EDICION) {
        throw new Error(`Máximo ${MAX_FOTOS_EDICION} fotos por ficha.`);
      }
      const { error: rpcError } = await supabase.rpc('host_edit_business', {
        target_business_id: business.id,
        next_description: desc,
        next_images: finales,
        next_experience_details: experienceDetails.trim(),
      });
      if (rpcError) throw new Error(traducirErrorHost(rpcError.message));
      // Las fotos quitadas se borran del almacenamiento en silencio: si falla
      // por permisos, lo importante es que la lista ya quedó guardada.
      if (quitadas.length) {
        try {
          await removeBusinessImages(quitadas);
        } catch {
          // Fallo de permisos o de red: se ignora.
        }
      }
      nuevas.forEach((n) => URL.revokeObjectURL(n.preview));
      setDescription(desc);
      setFotos(finales);
      setNuevas([]);
      setQuitadas([]);
      setOk(true);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? traducirErrorHost(err.message) : 'No se pudieron guardar los cambios.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={guardar} className="panel mt-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-extrabold text-azul">Editar ficha: {business.name}</h2>
        <button type="button" className="button-ghost !text-sm font-bold" onClick={onClose} disabled={busy}>
          ← Volver a mis negocios
        </button>
      </div>

      <p className="rounded-xl border border-azul/30 bg-azul/5 p-3 text-sm font-semibold text-tinta">
        El precio, la licencia y el sello los gestiona Casa Abierta. Para cambiarlos escríbenos por WhatsApp.
      </p>

      <div>
        <label className="field-label" htmlFor={`host-edit-desc-${business.id}`}>Descripción</label>
        <textarea
          id={`host-edit-desc-${business.id}`}
          className="field-input"
          rows={4}
          value={description}
          onChange={(e) => { setDescription(e.target.value); setOk(false); }}
          placeholder="20 a 1200 caracteres: qué ofreces, qué incluye, ambiente…"
        />
        <p className="field-hint">{description.trim().length}/1200 caracteres (mínimo 20)</p>
      </div>

      <div>
        <label className="field-label" htmlFor={`host-edit-exp-${business.id}`}>Detalles de la experiencia</label>
        <textarea
          id={`host-edit-exp-${business.id}`}
          className="field-input"
          rows={3}
          value={experienceDetails}
          onChange={(e) => { setExperienceDetails(e.target.value); setOk(false); }}
          placeholder="Actividades, idiomas, qué incluye…"
        />
        <p className="field-hint">Puede quedar vacío.</p>
      </div>

      <div>
        <span className="field-label">Fotos del negocio</span>
        <div className="mt-1 flex flex-wrap gap-2">
          {fotos.map((url, i) => (
            <span
              key={url}
              className="relative inline-block h-20 w-20 overflow-hidden rounded-xl border border-arena-2 bg-azul-900"
            >
              <img src={url} alt={`Foto ${i + 1}`} loading="lazy" decoding="async" className="h-full w-full object-cover" />
              {i === 0 && (
                <span className="absolute left-0 top-0 rounded-br-md bg-azul px-1 py-0.5 text-[9px] font-extrabold uppercase text-white">
                  Portada
                </span>
              )}
              <button
                type="button"
                aria-label={`Quitar foto ${i + 1}`}
                className="absolute inset-0 flex items-center justify-center rounded-xl bg-black/30 text-sm font-semibold text-white hover:bg-black/50"
                onClick={() => quitarFoto(i)}
              >
                ✕
              </button>
              {i > 0 && (
                <button
                  type="button"
                  aria-label={`Usar la foto ${i + 1} como portada`}
                  className="absolute inset-x-0 bottom-0 z-10 bg-black/70 py-0.5 text-[9px] font-bold uppercase text-white hover:bg-black/85"
                  onClick={() => usarComoPortada(i)}
                >
                  Usar como portada
                </button>
              )}
            </span>
          ))}
          {nuevas.map((n, i) => (
            <span
              key={n.preview}
              className="relative inline-block h-20 w-20 overflow-hidden rounded-xl border-2 border-dashed border-azul bg-azul-900"
            >
              <img src={n.preview} alt={`Foto nueva ${i + 1}`} loading="lazy" decoding="async" className="h-full w-full object-cover" />
              <span className="absolute left-0 top-0 rounded-br-md bg-verde px-1 py-0.5 text-[9px] font-extrabold uppercase text-white">
                Nueva
              </span>
              <button
                type="button"
                aria-label={`Quitar foto nueva ${i + 1}`}
                className="absolute inset-0 flex items-center justify-center rounded-xl bg-black/30 text-sm font-semibold text-white hover:bg-black/50"
                onClick={() => quitarNueva(i)}
              >
                ✕
              </button>
            </span>
          ))}
          {totalFotos < MAX_FOTOS_EDICION && (
            <label className="cursor-pointer inline-flex items-center gap-1.5 self-start rounded-xl border-2 border-dashed border-arena-2 bg-white/60 px-3 py-2 text-sm text-tinta/70 transition hover:border-arena hover:bg-white">
              <input
                type="file"
                multiple
                accept="image/*"
                className="sr-only"
                onChange={(e) => {
                  anadirFotos(Array.from(e.target.files ?? []));
                  e.target.value = '';
                }}
              />
              <Plus size={16} aria-hidden /> Añadir fotos
            </label>
          )}
        </div>
        <p className="mt-1 text-xs text-tinta/60">
          Máximo {MAX_FOTOS_EDICION} fotos ({totalFotos} ahora). La primera es la portada del catálogo: usa «Usar como portada»
          para cambiarla.
        </p>
      </div>

      <AvisoError mensaje={error} />
      {ok && <p className="form-success">Cambios guardados</p>}

      <div className="flex flex-wrap gap-2">
        <button className="button-primary font-bold" type="submit" disabled={busy}>
          {busy ? 'Guardando…' : 'Guardar cambios'}
        </button>
        <button className="button-ghost font-bold !text-sm" type="button" onClick={onClose} disabled={busy}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

function RequestStatusButton({
  id,
  to,
  onDone,
  children,
  variant,
}: {
  id: string;
  to: RequestStatus;
  onDone: () => Promise<void> | void;
  children: React.ReactNode;
  variant?: 'primary';
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-col">
      <button
        className={variant === 'primary' ? 'button-primary !py-2 !px-4 text-sm' : 'button-ghost !text-sm'}
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setErr(null);
          try {
            await setRequestStatus(id, to);
            await onDone();
          } catch (e) {
            setErr(e instanceof Error ? e.message : 'No se pudo actualizar');
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? '…' : children}
      </button>
      {err && <span className="text-xs text-terracota-600 mt-1">{err}</span>}
    </span>
  );
}

const PROVINCES = [
  'Pinar del Río', 'Artemisa', 'Mayabeque', 'La Habana', 'Matanzas', 'Cienfuegos', 'Villa Clara',
  'Sancti Spíritus', 'Ciego de Ávila', 'Camagüey', 'Las Tunas', 'Holguín', 'Granma',
  'Santiago de Cuba', 'Guantánamo', 'Isla de la Juventud',
];

/** Comisión mínima por habitación y noche para anfitriones (no aplica al administrador). */
const COMISION_MINIMA_USD = 5;
const MENSAJE_COMISION_MINIMA = 'La comisión mínima es 5 USD por habitación y noche.';

/** Traduce a español el error del RPC `host_set_commission`. */
function mensajeErrorComision(mensaje: string): string {
  if (/comisi[oó]n.*(m[ií]nim|menor)|m[ií]nim.*comisi|minimum.*commission|commission.*minimum/i.test(mensaje)) {
    return MENSAJE_COMISION_MINIMA;
  }
  if (/could not find the function|PGRST202|does not exist/i.test(mensaje)) {
    return 'El registro de la comisión no está disponible en el servidor. Avisa al equipo de Casa Abierta.';
  }
  return `No se pudo registrar la comisión: ${mensaje}`;
}

export function BusinessForm({ onDone }: { onDone: () => void }) {
  const { userId, profile } = useAuth();
  const esAdmin = profile?.role === 'admin';
  const [categories, setCategories] = useState(DEMO_CATEGORIES);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState(false);
  const [precioNoche, setPrecioNoche] = useState('');
  const [moneda, setMoneda] = useState('USD');
  const [neto, setNeto] = useState('');
  const [comision, setComision] = useState('');
  const [aceptaComision, setAceptaComision] = useState(false);
  const [photos, setPhotos] = useState<File[]>([]);
  const [photoPreview, setPhotoPreview] = useState<string[]>([]);
  /** Declaración jurada de licencias y aceptación del tratamiento de datos. */
  const [legalAccepted, setLegalAccepted] = useState(false);
  const netoNumCalc = neto.trim() ? Number(neto.replace(',', '.')) : NaN;
  const comisionNumCalc = comision.trim() ? Number(comision.replace(',', '.')) : NaN;
  const comisionMenorAlMinimo =
    !esAdmin && Number.isFinite(comisionNumCalc) && comisionNumCalc < COMISION_MINIMA_USD;
  const precioPublicado = (Number.isFinite(netoNumCalc) ? netoNumCalc : 0) + (Number.isFinite(comisionNumCalc) ? comisionNumCalc : 0);

  /** Mueve una foto a la posición 0: será la portada del catálogo. */
  const usarComoPortada = (i: number) => {
    setPhotos((prev) => {
      const copia = [...prev];
      const [foto] = copia.splice(i, 1);
      if (foto) copia.unshift(foto);
      return copia;
    });
    setPhotoPreview((prev) => {
      const copia = [...prev];
      const [url] = copia.splice(i, 1);
      if (url) copia.unshift(url);
      return copia;
    });
  };

  const [form, setForm] = useState<SubmitBusinessInput>({
    name: '',
    host_name: profile?.full_name ?? '',
    description: '',
    host_story: '',
    service_type: 'alojamiento',
    tourism_category: 'alojamiento',
    province: 'La Habana',
    municipality: '',
    photos: [],
    languages: ['español'],
    experience_details: '',
    recommended_for: [],
    lgbt_friendly: false,
    phone: profile?.phone ?? '',
    email: profile?.email ?? '',
    // La licencia ya no se pide en el formulario: la registra el administrador
    // cuando el anfitrión envía la foto por WhatsApp. El tipo se mantiene.
    license_number: '',
  });

  useEffect(() => {
    listCategories()
      .then((cats) => setCategories(cats.filter((c) => c.active)))
      .catch(() => setCategories(DEMO_CATEGORIES));
  }, []);    const set = <K extends keyof SubmitBusinessInput>(key: K, value: SubmitBusinessInput[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!userId) return;
    setError(null);

    const esAlojamiento = form.service_type === 'alojamiento';
    let precioNocheNum: number | null = null;
    let monedaStr = moneda.trim().toUpperCase() || 'USD';
    let netoVal: number | null = null;
    let comisionVal: number | null = null;
    if (esAlojamiento) {
      const n = neto.trim() ? Number(neto.replace(',', '.')) : NaN;
      const c = comision.trim() ? Number(comision.replace(',', '.')) : NaN;
      if (!Number.isFinite(n) || n < 0) return setError('Tu precio neto debe ser un número igual o mayor que cero.');
      if (!Number.isFinite(c) || c < 0) return setError('Tu comisión debe ser un número igual o mayor que cero.');
      if (!esAdmin && c < COMISION_MINIMA_USD) return setError(MENSAJE_COMISION_MINIMA);
      if (!aceptaComision) return setError('Debes aceptar que esta comisión se paga a Casa Abierta Cuba por cada reserva.');
      netoVal = n;
      comisionVal = c;
      precioNocheNum = n + c;
      monedaStr = 'USD';
    } else {
      const p = precioNoche.trim() ? Number(precioNoche.replace(',', '.')) : null;
      if (p !== null && (!Number.isFinite(p) || p < 0)) {
        return setError('El precio por noche debe ser un número igual o mayor que cero.');
      }
      precioNocheNum = p;
      monedaStr = moneda.trim().toUpperCase() || 'USD';
    }

    if (form.name.trim().length < 2) return setError('Ponle un nombre a tu negocio (mínimo 2 caracteres).');
    if (form.description.trim().length < 20) return setError('La descripción debe tener al menos 20 caracteres.');
    if (form.host_story.trim().length < 20) return setError('Cuenta tu historia como anfitrión (mínimo 20 caracteres).');
    if (!form.municipality.trim()) return setError('Indica el municipio.');
    if (form.phone.trim().length < 5) return setError('Indica un teléfono de contacto válido.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) return setError('El correo de contacto no es válido.');
    if (!legalAccepted) {
      return setError('Debes marcar la declaración jurada de licencias y la aceptación del tratamiento de datos.');
    }

    if (!userId) return setError('Inicia sesión para publicar un negocio.');
    if (photos.length > 8) return setError('No puedes subir más de 8 fotos.');
    setBusy(true);
    try {
      // Las fotos se comprimen en el navegador antes de subir. Si alguna no se
      // puede convertir (por ejemplo HEIC), se avisa y no se envía la ficha.
      let avisoFoto: string | null = null;
      const photoUrls =
        userId && supabase
          ? await uploadBusinessImages(userId, 'pending', photos, { onError: (m) => { avisoFoto = m; } })
          : [];
      if (avisoFoto) return setError(avisoFoto);
      const newBusinessId = await submitBusiness(userId, {
        ...form,
        name: form.name.trim(),
        municipality: form.municipality.trim(),
        price_amount: precioNocheNum,
        price_currency: monedaStr,
        photos: photoUrls.length ? photoUrls : form.photos,
      });
      // Para alojamiento, registra el neto y la comisión en la BD.
      if (esAlojamiento && supabase) {
        try {
          const { error: rpcErr } = await supabase.rpc('host_set_commission', {
            p_business_id: newBusinessId,
            p_net: netoVal,
            p_commission: comisionVal,
            p_accept: true,
          });
          if (rpcErr) throw rpcErr;
        } catch (rpcError) {
          const mensajeOriginal = rpcError instanceof Error ? rpcError.message : String(rpcError);
          // La ficha ya se creó como pendiente. Si la comisión falla, se intenta
          // borrarla para no dejar el negocio a medias.
          let fichaCancelada = false;
          try {
            const { error: delErr } = await supabase.from('businesses').delete().eq('id', newBusinessId);
            fichaCancelada = !delErr;
          } catch {
            fichaCancelada = false;
          }
          setError(
            mensajeErrorComision(mensajeOriginal) +
              (fichaCancelada
                ? ' No se envió la ficha. Corrige el dato y vuelve a intentarlo.'
                : ' La ficha quedó pendiente sin comisión registrada. Escribe al equipo de Casa Abierta para corregirla.'),
          );
          setBusy(false);
          return;
        }
      }
      // La ficha ya está guardada como «pending»: se abre el chat del
      // administrador con el aviso de revisión y el estado de la licencia.
      window.open(
        whatsappLink(ADMIN_WHATSAPP, mensajeRevisionNegocio(form.name, form.license_number)),
        '_blank',
        'noopener,noreferrer',
      );
      setSuccess(true);
      setTimeout(onDone, 1400);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo enviar la ficha');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="panel mt-5 space-y-4">
      <h2 className="text-xl font-extrabold text-azul">Nueva publicación</h2>
      <p className="text-sm text-tinta/65 -mt-2">Los campos con * son obligatorios. Estado inicial: pendiente de revisión.</p>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="field-label" htmlFor="b-name">Nombre del negocio *</label>
          <input id="b-name" className="field-input" required value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="Ej. Casa junto al Mar" />
        </div>
        <div>
          <label className="field-label" htmlFor="b-host">Nombre del anfitrión *</label>
          <input id="b-host" className="field-input" required value={form.host_name} onChange={(e) => set('host_name', e.target.value)} />
        </div>
        <div>
          <label className="field-label" htmlFor="b-service">Tipo de servicio *</label>
          <select id="b-service" className="field-input" value={form.service_type} onChange={(e) => set('service_type', e.target.value)}>
            {SERVICE_TYPES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </div>
        <div>
          <label className="field-label" htmlFor="b-cat">Categoría turística *</label>
          <select id="b-cat" className="field-input" value={form.tourism_category} onChange={(e) => set('tourism_category', e.target.value)}>
            {categories.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
          </select>
        </div>
        <div>
          <label className="field-label" htmlFor="b-province">Provincia *</label>
          <select id="b-province" className="field-input" value={form.province} onChange={(e) => set('province', e.target.value)}>
            {PROVINCES.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </div>
        <div>
          <label className="field-label" htmlFor="b-muni">Municipio *</label>
          <input id="b-muni" className="field-input" required value={form.municipality} onChange={(e) => set('municipality', e.target.value)} placeholder="Ej. Cárdenas" />
        </div>
        <div>
          <label className="field-label" htmlFor="b-phone">Teléfono de contacto *</label>
          <input id="b-phone" className="field-input" required value={form.phone} onChange={(e) => set('phone', e.target.value)} placeholder="+53 5 555 9876" />
        </div>
        <div>
          <label className="field-label" htmlFor="b-email">Correo de contacto *</label>
          <input id="b-email" type="email" className="field-input" required value={form.email} onChange={(e) => set('email', e.target.value)} />
          <p className="field-hint">No se muestra en el catálogo público.</p>
        </div>
      </div>

      {/* Precio: para alojamiento se pide neto + comisión; otros servicios conservan el campo único. */}
      {form.service_type === 'alojamiento' ? (
        <>
          <div>
            <label className="field-label" htmlFor="b-neto">Tu precio neto por habitación por noche (USD) *</label>
            <input
              id="b-neto"
              className="field-input"
              type="number"
              min="0"
              step="0.01"
              required
              value={neto}
              onChange={(e) => setNeto(e.target.value)}
              placeholder="0.00"
            />
          </div>
          <div>
            <label className="field-label" htmlFor="b-comision">Tu comisión para Casa Abierta Cuba por habitación por noche (USD) *</label>
            <input
              id="b-comision"
              className="field-input"
              type="number"
              min={esAdmin ? '0' : String(COMISION_MINIMA_USD)}
              step="0.01"
              required
              value={comision}
              onChange={(e) => setComision(e.target.value)}
              placeholder="0.00"
              aria-invalid={comisionMenorAlMinimo}
              style={comisionMenorAlMinimo ? { borderColor: '#dc2626' } : undefined}
            />
            {!esAdmin && !comisionMenorAlMinimo && (
              <p className="field-hint">{MENSAJE_COMISION_MINIMA}</p>
            )}
            {comisionMenorAlMinimo && (
              <p role="alert" className="mt-1 text-sm font-semibold text-red-600">
                {MENSAJE_COMISION_MINIMA}
              </p>
            )}
          </div>
          <p className="text-sm font-semibold text-azul">
            Precio que verán los viajeros: {precioPublicado.toFixed(2)} USD por habitación / noche (tu precio + tu comisión)
          </p>
          <label className="flex items-start gap-2 text-sm font-semibold text-slate-700">
            <input
              type="checkbox"
              required
              checked={aceptaComision}
              onChange={(e) => setAceptaComision(e.target.checked)}
            />
            <span>Entiendo que esta comisión se paga a Casa Abierta Cuba por cada reserva que me envíe.</span>
          </label>
        </>
      ) : (
        <>
          <div>
            <label className="field-label" htmlFor="b-precio">Precio por noche (USD)</label>
            <input
              id="b-precio"
              className="field-input"
              type="number"
              min="0"
              step="0.01"
              value={precioNoche}
              onChange={(e) => setPrecioNoche(e.target.value)}
              placeholder="0.00"
            />
          </div>
          <div>
            <label className="field-label" htmlFor="b-moneda">Moneda</label>
            <input
              id="b-moneda"
              className="field-input"
              value={moneda}
              onChange={(e) => setMoneda(e.target.value)}
              placeholder="USD"
            />
          </div>
        </>
      )}

      {/* Documentación legal: opcional. La licencia no se pide en el formulario
          (es un dato privado que solo registra el administrador); el anfitrión
          la envía por WhatsApp si quiere optar al sello «Verificado». */}
      <div className="rounded-xl border border-arena-2 bg-arena/40 p-3">
        <p className="field-label !mb-1">Documentación legal (opcional)</p>
        <p className="text-sm leading-relaxed text-tinta/75">
          Para obtener el sello de 'Verificado', debe enviar una foto de su licencia legal directamente a nuestro
          WhatsApp de soporte (+53 5 6289645). Este documento es de uso estrictamente confidencial y solo se utiliza
          para comprobar que su negocio opera según dicta la ley.
        </p>
        <a
          href={whatsappLink(
            SUPPORT_WHATSAPP,
            'Hola, quiero enviar la foto de mi licencia legal para obtener el sello de Verificado en Casa Abierta Cuba',
          )}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 inline-flex items-center gap-2 rounded-full bg-verde px-4 py-2 text-sm font-bold text-white hover:brightness-95"
        >
          <MessageCircle size={15} aria-hidden /> Enviar mi licencia por WhatsApp
        </a>
      </div>

      <div>
        <label className="field-label" htmlFor="b-photos">Fotos del negocio</label>
        <div className="mt-1 flex flex-wrap gap-2">
          {photoPreview.map((url, i) => (
            <span key={url} className="relative inline-block w-[84px] h-[84px] overflow-hidden rounded-xl border border-arena-2 bg-azul-900">
              <img
                src={url}
                alt={`preview ${i}`}
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover"
              />
              <button
                type="button"
                className="absolute inset-0 flex items-center justify-center rounded-xl bg-black/30 text-white text-xs font-semibold hover:bg-black/50"
                onClick={() => {
                  const rest = photos.filter((_, j) => j !== i);
                  setPhotos(rest);
                  setPhotoPreview(photoPreview.filter((_, j) => j !== i));
                }}
              >
                ✕
              </button>
              {i > 0 && (
                <button
                  type="button"
                  aria-label={`Usar la foto ${i + 1} como portada`}
                  className="absolute inset-x-0 bottom-0 z-10 bg-black/70 py-0.5 text-[9px] font-bold uppercase text-white hover:bg-black/85"
                  onClick={() => usarComoPortada(i)}
                >
                  Usar como portada
                </button>
              )}
            </span>
          ))}
          <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-xl border-2 border-dashed border-arena-2 bg-white/50 px-3 py-2 text-sm text-tinta/70 hover:bg-white/80 hover:border-arena transition">
            <span className="relative flex h-8 w-8 items-center justify-center">
              <input
                id="b-photos"
                type="file"
                multiple
                accept="image/*"
                className="sr-only"
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  if (!files.length) return;
                  setPhotos((prev) => [...prev, ...files]);
                  setPhotoPreview((prev) => [...prev, ...files.map((f) => URL.createObjectURL(f))]);
                  e.target.value = '';
                }}
              />
              <svg className="h-4 w-4 text-arena" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="17 8 12 3 7 8" />
                <line x1="12" y1="3" x2="12" y2="15" />
              </svg>
            </span>
            Añadir fotos
          </label>
        </div>
        <p className="mt-1 text-xs text-tinta/60">
          Puedes subir hasta 8 fotos. La primera es la portada del catálogo: usa «Usar como portada» para cambiarla.
        </p>
      </div>

      <div>
        <label className="field-label" htmlFor="b-desc">Descripción del negocio *</label>
        <textarea id="b-desc" className="field-input" rows={3} required value={form.description} onChange={(e) => set('description', e.target.value)} placeholder="20 a 1200 caracteres: qué ofreces, qué incluye, ambiente…" />
        <p className="field-hint">{form.description.length}/1200 caracteres (mínimo 20)</p>
      </div>

      <div>
        <label className="field-label" htmlFor="b-story">Conoce a tu anfitrión *</label>
        <textarea id="b-story" className="field-input" rows={3} required value={form.host_story} onChange={(e) => set('host_story', e.target.value)} placeholder="Tu historia, tu casa, tu barrio…" />
        <p className="field-hint">{form.host_story.length}/1200 caracteres (mínimo 20)</p>
      </div>

      <div>
        <label className="field-label" htmlFor="b-exp">Detalles de la experiencia</label>
        <textarea id="b-exp" className="field-input" rows={2} value={form.experience_details} onChange={(e) => set('experience_details', e.target.value)} placeholder="Actividades, idiomas, qué incluye…" />
      </div>

      <div>
        <label className="field-label" htmlFor="b-langs">Idiomas</label>
        <input
          id="b-langs"
          className="field-input"
          value={form.languages.join(', ')}
          onChange={(e) => set('languages', parseTagList(e.target.value))}
          placeholder="ej. español, inglés, francés"
        />
        <p className="field-hint">Separa con comas o puntos; el formulario acepta ambos al guardar.</p>
      </div>
      <div>
        <label className="field-label" htmlFor="b-rec">Recomendado para</label>
        <input
          id="b-rec"
          className="field-input"
          value={form.recommended_for.join(', ')}
          onChange={(e) => set('recommended_for', parseTagList(e.target.value))}
          placeholder="ej. parejas, familias, grupos"
        />
        <p className="field-hint">Separa con comas o puntos; el formulario acepta ambos al guardar.</p>
      </div>


      <label className="inline-flex items-center gap-2 text-sm font-semibold text-slate-700">
        <input type="checkbox" checked={form.lgbt_friendly} onChange={(e) => set('lgbt_friendly', e.target.checked)} />
        Ofrecemos un entorno LGBT friendly (declaración de servicio, no es una certificación oficial)
      </label>

      <label className="flex items-start gap-2 rounded-xl border-2 border-verde-600/40 bg-verde/5 p-3 text-sm font-semibold text-tinta">
        <input
          type="checkbox"
          required
          className="mt-0.5"
          checked={legalAccepted}
          onChange={(e) => setLegalAccepted(e.target.checked)}
        />
        <span>
          Declaro bajo juramento que cuento con las licencias y permisos legales vigentes para operar, y acepto la
          política de tratamiento de datos personales.
        </span>
      </label>

      <AvisoError mensaje={error} />
      {success && <p className="form-success">¡Ficha enviada! La revisaremos y te avisaremos su estado.</p>}

      <button
        className="button-primary"
        disabled={busy || !legalAccepted || (form.service_type === 'alojamiento' && comisionMenorAlMinimo)}
        type="submit"
      >
        {busy ? 'Enviando…' : 'Enviar a revisión'}
      </button>
      {!legalAccepted && (
        <p className="text-xs text-tinta/60">
          Para enviar la ficha necesitas aceptar la declaración jurada y el tratamiento de datos.
        </p>
      )}
    </form>
  );
}

/** Convierte un texto libre en lista de etiquetas.
 *  Acepta comas y/o puntos como separadores; elimina vacíos y normaliza espacios.
 *  Este helper vive aquí para que el input de idiomas/recomendado sea libre
 *  durante la edición (puede escribir comas y espacios sin efecto adverso).
 */
function parseTagList(raw: string): string[] {
  if (!raw) return [];
  return raw
    .split(/[,.]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function PaymentButton() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handlePayment() {
    setBusy(true);
    setError(null);
    try {
      if (!supabase) {
        setError('Supabase no configurado');
        return;
      }
      const amount = 10; // Monto ejemplo para destacar negocio
      const remoteId = `cac_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const returnUrl = `${window.location.origin}/payment/success`;
      const cancelUrl = `${window.location.origin}/payment/cancel`;

      const { data, error } = await supabase.functions.invoke('qvapay-checkout', {
        body: {
          amount,
          description: 'Destacar negocio en Casa Abierta Cuba',
          remote_id: remoteId,
          return_url: returnUrl,
          cancel_url: cancelUrl,
        },
      });

      if (error) throw error;
      if (data?.url) {
        window.location.href = data.url;
      } else {
        throw new Error('No se recibió URL de pago');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error iniciando pago');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <button className="button-primary" disabled={busy} onClick={handlePayment} type="button">
        {busy ? 'Generando pago…' : 'Destacar mi negocio (QvaPay)'}
      </button>
      {error && <span className="text-xs text-terracota-600">{error}</span>}
      <span className="text-xs text-tinta/60">
        ¿No dispones de QvaPay? Comunícate con la administración de Casa Abierta Cuba para coordinar otra forma de pago.
      </span>
    </div>
  );
}
