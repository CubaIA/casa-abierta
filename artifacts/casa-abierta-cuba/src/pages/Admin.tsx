import { useCallback, useEffect, useState } from 'react';
import { Link } from 'wouter';
import { BadgeCheck, Building2, CalendarCheck, CheckCircle2, FileCheck2, Flag, ImageDown, Inbox, Link2, MessageSquare, Pencil, Plus, RefreshCw, ShieldCheck, Star, Users, XCircle } from 'lucide-react';
import {
  adminApproveReview,
  adminDeleteBusiness,
  adminDeleteReview,
  adminEditBusiness,
  adminGetBusinessCommissions,
  adminGetBusinessLegal,
  adminGetBusinessMintur,
  adminGetRequestContact,
  adminListAllBusinesses,
  adminListAllRequests,
  adminListContactMessages,
  adminListPendingReviews,
  adminListReports,
  adminListUsers,
  adminSetBusinessCommission,
  adminSetBusinessFeatured,
  adminSetBusinessLegal,
  adminSetBusinessMintur,
  adminSetBusinessStatus,
  adminSetBusinessVerified,
  adminSetContactMessageStatus,
  adminSetReportStatus,
  adminSetRequestStatus,
  adminSetUserRole,
  adminSetUserStatus,
  LEGAL_VACIO,
  MINTUR_VACIO,
  type AdminBusinessLegal,
  type AdminBusinessMintur,
} from '@/lib/marketplace';
import { AvisoError } from '@/components/AvisoError';
import { listarFotosStorage, optimizarFotoStorage, removeBusinessImages, uploadBusinessImages, type FotoStorage } from '@/lib/storage';
import { resolvePhotos } from '@/lib/images';
import { MENSAJE_PREMIUM, SUPPORT_WHATSAPP, whatsappLink } from '@/lib/whatsapp';
import { supabase } from '@/lib/supabase';
import { adminCountContactLeads, type AdminContactLeads } from '@/lib/admin-contact-leads';
import type { Business, BusinessRow, ContactMessage, Lead, LeadStatus, Profile, Report, RequestStatus, Review } from '@/lib/types';
import { useAuth } from '@/lib/auth';
import { BusinessForm } from './Anfitrion';
import { AdminLayout, type AdminTabItem } from '@/components/AdminLayout';
import { actualizarEstadoLead, adminAutorizarLead, adminCrearLeadManual, listarTodosLosLeads, type LeadsAdminResultado } from '@/lib/leads';
import { BotonChatLead } from '@/components/BotonChatLead';
import { SITE_URL } from '@/lib/site';
import { actualizarEstadoPartner, listarPartners, type Partner, type PartnerStatus } from '@/lib/partners';

type Tab = 'businesses' | 'users' | 'requests' | 'leads' | 'reviews' | 'reports' | 'messages' | 'partners' | 'photos';

/** Secciones del panel mostradas en la sidebar de administración. */
const ADMIN_TABS: AdminTabItem[] = [
  { key: 'businesses', label: 'Negocios', icon: CheckCircle2 },
  { key: 'users', label: 'Usuarios', icon: Users },
  { key: 'requests', label: 'Solicitudes', icon: MessageSquare },
  { key: 'leads', label: 'Solicitudes (Leads)', icon: CalendarCheck },
  { key: 'reviews', label: 'Reseñas Pendientes', icon: Star },
  { key: 'reports', label: 'Reportes', icon: Flag },
  { key: 'messages', label: 'Mensajes', icon: Inbox },
  { key: 'partners', label: 'Partners B2B', icon: Building2 },
  { key: 'photos', label: 'Optimizar fotos', icon: ImageDown },
];

export default function Admin() {
  const { userId, profile, loading } = useAuth();
  const [tab, setTab] = useState<Tab>('businesses');
  const [error, setError] = useState<string | null>(null);

  if (!loading && (!userId || profile?.role !== 'admin')) {
    return (
      <div className="page-shell">
        <div className="empty-state">
          <p>Esta sección es solo para administradores.</p>
          <Link href="/entrar" className="button-primary mt-3 inline-flex">Entrar como admin</Link>
        </div>
      </div>
    );
  }

  return (
    <AdminLayout items={ADMIN_TABS} active={tab} onSelect={(key) => setTab(key as Tab)}>
      <AvisoError mensaje={error} className="mb-4" operador />
      {tab === 'businesses' && <BusinessesTab onError={setError} />}
      {tab === 'users' && <UsersTab onError={setError} />}
      {tab === 'requests' && <RequestsTab onError={setError} />}
      {tab === 'leads' && <LeadsTab onError={setError} />}
      {tab === 'reviews' && <ReviewsTab onError={setError} />}
      {tab === 'reports' && <ReportsTab onError={setError} />}
      {tab === 'messages' && <MessagesTab onError={setError} />}
      {tab === 'partners' && <PartnersTab onError={setError} />}
      {tab === 'photos' && <PhotosTab onError={setError} />}
    </AdminLayout>
  );
}

/** Carga de datos con recarga manual, compartida por las pestañas. */
function useAdminData<T>(loader: () => Promise<T>) {
  const [rows, setRows] = useState<T | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [err, setErr] = useState<string | null>(null);

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    let cancelled = false;
    setRows(null);
    setErr(null);
    loader()
      .then((v) => {
        if (!cancelled) setRows(v);
      })
      .catch((e: unknown) => {
        if (!cancelled) setErr(e instanceof Error ? e.message : 'Error cargando datos');
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadKey]);

  /** Actualiza las filas ya cargadas sin volver a consultar el servidor. */
  const patch = useCallback((updater: (prev: T) => T) => {
    setRows((prev) => (prev === null ? prev : updater(prev)));
  }, []);

  return { rows, err, reload, patch };
}

function wrap(fn: () => Promise<void>, onError: (m: string | null) => void, reload: () => void) {
  return async () => {
    onError(null);
    try {
      await fn();
      reload();
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Operación no completada');
    }
  };
}

/* ---------------- Negocios ---------------- */

function BusinessesTab({ onError }: { onError: (m: string | null) => void }) {
  const { userId } = useAuth();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const { rows: businesses, err, reload, patch } = useAdminData<Business[]>(adminListAllBusinesses);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);

  /** Contador de contactos silenciosos por negocio (analítica, migración 011). */
  const [contactLeads, setContactLeads] = useState<Record<string, AdminContactLeads>>({});
  /** Comisiones acordadas por negocio: dato privado, solo visible en Admin. */
  const [comisiones, setComisiones] = useState<Record<string, number> | null>(null);
  const [comisionesErr, setComisionesErr] = useState<string | null>(null);
  const [comisionInputs, setComisionInputs] = useState<Record<string, string>>({});
  const [comisionSavingId, setComisionSavingId] = useState<string | null>(null);
  const [comisionMsg, setComisionMsg] = useState<Record<string, { ok: boolean; text: string }>>({});

  // Una sola lectura de comisiones al cargar la pestaña Negocios.
  useEffect(() => {
    let vivo = true;
    adminGetBusinessCommissions()
      .then((filas) => {
        if (!vivo) return;
        const mapa: Record<string, number> = {};
        for (const fila of filas) {
          if (!fila || typeof fila.business_id !== 'string') continue;
          const n = Number(fila.commission_fixed ?? 0);
          mapa[fila.business_id] = Number.isFinite(n) && n > 0 ? n : 0;
        }
        setComisiones(mapa);
      })
      .catch((e: unknown) => {
        if (!vivo) return;
        setComisiones({});
        setComisionesErr(e instanceof Error ? e.message : 'No se pudieron cargar las comisiones acordadas.');
      });
    return () => {
      vivo = false;
    };
  }, []);

  /** Guarda la comisión acordada de un negocio sin recargar la página. */
  const guardarComision = async (b: Business) => {
    const texto = (comisionInputs[b.id] ?? '').trim();
    const n = texto === '' ? NaN : Number(texto.replace(',', '.'));
    if (!Number.isFinite(n) || n < 0) {
      setComisionMsg((p) => ({
        ...p,
        [b.id]: { ok: false, text: 'La comisión debe ser un número mayor o igual que 0.' },
      }));
      return;
    }
    setComisionMsg((p) => {
      const copia = { ...p };
      delete copia[b.id];
      return copia;
    });
    setComisionSavingId(b.id);
    try {
      await adminSetBusinessCommission(b.id, n);
      setComisiones((prev) => ({ ...(prev ?? {}), [b.id]: n }));
      setComisionInputs((prev) => ({ ...prev, [b.id]: String(n) }));
      setComisionMsg((p) => ({ ...p, [b.id]: { ok: true, text: 'Comisión guardada.' } }));
    } catch (e) {
      setComisionMsg((p) => ({
        ...p,
        [b.id]: {
          ok: false,
          text: e instanceof Error ? e.message : 'No se pudo guardar la comisión.',
        },
      }));
    } finally {
      setComisionSavingId(null);
    }
  };

  useEffect(() => {
    if (!supabase || businesses === null) return;
    let vivo = true;
    // Lectura por lote: una función por negocio, pero en paralelo y sin bloquear la UI.
    const pedidos = businesses.map((b) =>
      adminCountContactLeads(b.id).catch(() => ({ business_id: b.id, count: 0 })),
    );
    Promise.all(pedidos)
      .then((lotes) => {
        if (!vivo) return;
        const acumulado: Record<string, AdminContactLeads> = {};
        for (const lote of lotes) {
          if (lote && typeof lote === 'object') acumulado[lote.business_id] = lote;
        }
        setContactLeads(acumulado);
      })
      .catch(() => {
        /* lectura fallida por todo el lote: panel sin contador, no con error */
      });
    return () => {
      vivo = false;
    };
  }, [businesses, supabase]);

  /** Alterna Premium de forma optimista y revierte si Supabase falla. */
  const toggleFeatured = async (business: Business) => {
    const next = business.featured !== true;
    const previous = business.featured ?? null;
    onError(null);
    setSavingId(business.id);
    patch((prev) => prev.map((b) => (b.id === business.id ? { ...b, featured: next } : b)));
    try {
      await adminSetBusinessFeatured(business.id, next);
    } catch (e) {
      patch((prev) => prev.map((b) => (b.id === business.id ? { ...b, featured: previous } : b)));
      onError(e instanceof Error ? e.message : 'No se pudo actualizar Premium');
    } finally {
      setSavingId(null);
    }
  };

  /** Otorga o retira el sello Verificado, de forma optimista y reversible. */
  const toggleVerified = async (business: Business) => {
    const next = business.verified !== true;
    const previous = business.verified;
    onError(null);
    setSavingId(business.id);
    patch((prev) => prev.map((b) => (b.id === business.id ? { ...b, verified: next } : b)));
    try {
      await adminSetBusinessVerified(business.id, next);
    } catch (e) {
      patch((prev) => prev.map((b) => (b.id === business.id ? { ...b, verified: previous } : b)));
      onError(e instanceof Error ? e.message : 'No se pudo actualizar la verificación');
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <button className="button-ghost" onClick={reload}><RefreshCw size={14} /> Actualizar</button>
      </div>
      <AvisoError mensaje={err} operador />
      <AvisoError mensaje={comisionesErr} operador />
      {businesses === null && !err && <div className="empty-state">Cargando…</div>}
      {businesses?.length === 0 && <div className="empty-state">No hay negocios registrados.</div>}
      <button onClick={() => setIsModalOpen(true)} className="bg-blue-600 text-white px-4 py-2 rounded mb-4">+ Añadir Nuevo Negocio</button>
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-lg p-6 max-w-2xl w-full max-h-[90vh] overflow-y-auto">
            <button onClick={() => setIsModalOpen(false)} className="float-right text-red-500 font-bold mb-4">Cerrar</button>
            <BusinessForm onDone={() => { setIsModalOpen(false); window.location.reload(); }} />
          </div>
        </div>
      )}
      {businesses?.map((b) => (
        <article key={b.id} className="panel">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-extrabold text-azul">{b.name}</h2>
              <p className="text-xs text-tinta/55">{b.municipality}, {b.province} · {b.service_type} · {b.status}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className={`badge ${b.status === 'approved' ? 'badge-green' : b.status === 'pending' ? 'badge-gold' : 'badge-red'}`}>
                {b.status}
              </span>
              {/* Estado de la auditoría legal, visible solo en el panel admin. */}
              <span className={`badge ${b.legal_validated === true ? 'badge-green' : 'badge-neutral'}`}>
                {b.legal_validated === true ? 'Legal validado' : 'Legal pendiente'}
              </span>
              {/* Contador de contactos: la columna del negocio manda; si el
                  proyecto aún no la tiene, se usa la tabla de leads (011). */}
              <span className="text-xs text-tinta/60">
                Contactos generados: {String(b.contacts_generated ?? contactLeads[b.id]?.count ?? 0)}
              </span>
            </div>
          </div>
          <p className="mt-2 text-sm text-tinta/75">{b.description}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              className={`button-ghost !text-sm ${editId === b.id ? '!bg-azul !text-white !border-azul' : ''}`}
              aria-expanded={editId === b.id}
              onClick={() => setEditId(editId === b.id ? null : b.id)}
            >
              <Pencil size={14} /> Editar
            </button>
            {b.status !== 'approved' && (
              <button
                className="button-primary !py-1.5 !px-3 text-sm"
                onClick={wrap(() => adminSetBusinessStatus(b.id, 'approved'), onError, reload)}
              >
                Aprobar
              </button>
            )}
            {b.status !== 'rejected' && (
              <button
                className="button-ghost !text-sm !text-terracota-600 !border-terracota-500"
                onClick={wrap(() => adminSetBusinessStatus(b.id, 'rejected'), onError, reload)}
              >
                Rechazar
              </button>
            )}
            {b.status !== 'suspended' && (
              <button
                className="button-ghost !text-sm"
                onClick={wrap(() => adminSetBusinessStatus(b.id, 'suspended'), onError, reload)}
              >
                Suspender
              </button>
            )}
            <button
              type="button"
              role="switch"
              aria-checked={b.featured === true}
              aria-label={`Destacado: ${b.name}`}
              title={b.featured === true ? 'Quitar Premium' : 'Marcar como Premium'}
              disabled={savingId === b.id}
              className={`button-ghost !text-sm ${
                b.featured === true ? '!bg-yellow-500 !border-yellow-500 !text-black' : ''
              } ${savingId === b.id ? 'opacity-60' : ''}`}
              onClick={() => toggleFeatured(b)}
            >
              <Star size={14} fill={b.featured === true ? 'currentColor' : 'none'} /> Destacar
            </button>
            {/* Sello «Verificado en Cuba por Casa Abierta»: solo el admin lo otorga. */}
            <button
              type="button"
              role="switch"
              aria-checked={b.verified === true}
              aria-label={`Verificar negocio: ${b.name}`}
              title={b.verified === true ? 'Quitar el sello Verificado' : 'Otorgar el sello Verificado'}
              disabled={savingId === b.id}
              className={`button-ghost !text-sm ${
                b.verified === true ? '!bg-verde-600 !border-verde-600 !text-white' : ''
              } ${savingId === b.id ? 'opacity-60' : ''}`}
              onClick={() => toggleVerified(b)}
            >
              <BadgeCheck size={14} /> Verificar Negocio
            </button>
            {/* Contratación del Plan Premium por WhatsApp con soporte. */}
            <a
              href={whatsappLink(SUPPORT_WHATSAPP, MENSAJE_PREMIUM)}
              target="_blank"
              rel="noopener noreferrer"
              className="button-ghost !text-sm !font-bold !border-dorado !bg-dorado !text-azul-700 hover:!brightness-95"
            >
              <Star size={14} aria-hidden /> Hazte Premium
            </a>
            <button
              className="button-ghost !text-sm !text-terracota-600 !border-terracota-500"
              onClick={wrap(async () => {
                if (confirm(`¿Eliminar "${b.name}" de forma permanente?`)) await adminDeleteBusiness(b.id);
              }, onError, reload)}
            >
              <XCircle size={14} /> Eliminar
            </button>
          </div>
          {b.service_type === 'alojamiento' && (
            <ComisionAcordadaBloque
              businessId={b.id}
              valor={comisiones?.[b.id] ?? 0}
              cargando={comisiones === null}
              input={comisionInputs[b.id] ?? ''}
              saving={comisionSavingId === b.id}
              mensaje={comisionMsg[b.id] ?? null}
              onInput={(texto) => setComisionInputs((prev) => ({ ...prev, [b.id]: texto }))}
              onGuardar={() => void guardarComision(b)}
            />
          )}
          {editId === b.id && (
            <BusinessEditor
              business={b}
              ownerId={userId}
              onError={onError}
              onCancel={() => setEditId(null)}
              onSaved={(next) => {
                patch((prev) => prev.map((x) => (x.id === b.id ? { ...x, ...next } : x)));
                setEditId(null);
              }}
            />
          )}
        </article>
      ))}
    </div>
  );
}

/** Formato simple de una comisión: entero si no tiene decimales, si no 2 decimales. */
function formatoComision(valor: number): string {
  return Number.isInteger(valor) ? String(valor) : valor.toFixed(2);
}

/** Bloque privado de la comisión acordada: solo se muestra en Admin → Negocios. */
function ComisionAcordadaBloque({
  businessId,
  valor,
  cargando,
  input,
  saving,
  mensaje,
  onInput,
  onGuardar,
}: {
  businessId: string;
  valor: number;
  cargando: boolean;
  input: string;
  saving: boolean;
  mensaje: { ok: boolean; text: string } | null;
  onInput: (texto: string) => void;
  onGuardar: () => void;
}) {
  const inputId = `comision-acordada-${businessId}`;
  return (
    <div className="mt-4 rounded-xl border border-arena-2 bg-arena/40 p-3">
      <p className="text-sm font-bold text-azul">Comisión acordada (USD por habitación y noche)</p>
      <p className="mt-1 text-sm text-tinta/80">
        {cargando
          ? 'Cargando comisión…'
          : valor > 0
            ? `Comisión acordada: ${formatoComision(valor)} USD`
            : 'Sin definir'}
      </p>
      <div className="mt-2 flex flex-wrap items-end gap-2">
        <div>
          <label className="field-label" htmlFor={inputId}>
            Comisión acordada (USD)
          </label>
          <input
            id={inputId}
            className="field-input !w-40"
            type="number"
            min="0"
            step="0.01"
            value={input}
            onChange={(e) => onInput(e.target.value)}
            placeholder="0.00"
          />
        </div>
        <button
          type="button"
          className="button-primary !py-1.5 !px-3 text-sm"
          disabled={saving}
          onClick={onGuardar}
        >
          {saving ? 'Guardando…' : 'Guardar comisión'}
        </button>
      </div>
      {mensaje && (
        <p
          role={mensaje.ok ? 'status' : 'alert'}
          className={`mt-1 text-sm font-semibold ${mensaje.ok ? 'text-verde-600' : 'text-terracota-600'}`}
        >
          {mensaje.text}
        </p>
      )}
    </div>
  );
}

/* ---------------- Edición de un negocio ---------------- */

/** Credencial MINTUR que toca según la actividad, con su etiqueta y ayuda. */
const CAMPOS_MINTUR: Record<
  'formatur' | 'transporte' |
    'agencia',
  { col: keyof AdminBusinessMintur; label: string; ayuda: string }
> = {
  formatur: { col: 'formatur_credential', label: 'Credencial Formatur', ayuda: 'Ej. FMT-2026-0001' },
  transporte: {
    col: 'transport_license',
    label: 'Licencia de Transporte Turístico',
    ayuda: 'Ej. Licencia municipal de taxi turístico',
  },
  agencia: {
    col: 'agency_registry',
    label: 'Registro Turístico Nacional',
    ayuda: 'Ej. RTN 12345 de la agencia',
  },
};

/**
 * Elige la credencial MINTUR según la actividad del negocio: guía local →
 * FORMATUR, transporte → licencia de transporte turístico, agencia → registro
 * turístico nacional. El catálogo no tiene una categoría «agencia» propia, así
 * que además de service_type/tourism_category se miran la categoría ancha y el
 * nombre; sin coincidencia no se muestra ningún campo.
 */
function detectarCampoMintur(b: Business): 'formatur' | 'transporte' | 'agencia' | null {
  const texto = `${b.service_type ?? ''} ${b.tourism_category ?? ''} ${b.category ?? ''} ${b.name ?? ''}`.toLowerCase();
  if (/agencia|agency|operador|tour operator/.test(texto)) return 'agencia';
  if (/gu[ií]a|guide/.test(texto)) return 'formatur';
  if (/transport|taxi|traslado|chofer/.test(texto)) return 'transporte';
  return null;
}

/** Horas dentro de un objeto de horario; admite "15:00" y "15:00:00". */
function leerObjetoHorario(valor: unknown): { check_in: string; check_out: string } {
  const h = (valor ?? {}) as Record<string, unknown>;
  const hora = (v: unknown) => (typeof v === 'string' ? v.slice(0, 5) : '');
  return { check_in: hora(h.check_in), check_out: hora(h.check_out) };
}

/** Horario guardado: JSON con check_in/check_out (text o jsonb), o texto libre. */
function leerHorario(valor: unknown): { check_in: string; check_out: string } {
  const vacio = { check_in: '', check_out: '' };
  // jsonb desde PostgREST: ya llega como objeto.
  if (valor && typeof valor === 'object' && !Array.isArray(valor)) return leerObjetoHorario(valor);
  if (typeof valor !== 'string' || !valor.trim()) return vacio;
  try {
    let parsed: unknown = JSON.parse(valor);
    // jsonb escrito por error como texto: llega doblemente codificado.
    if (typeof parsed === 'string') parsed = JSON.parse(parsed);
    if (parsed && typeof parsed === 'object') return leerObjetoHorario(parsed);
  } catch {
    // Texto libre (formato anterior): no hay horas que precargar.
  }
  return vacio;
}

/** Lista de etiquetas escrita a mano; acepta comas y puntos. */
function separarEtiquetas(raw: string): string[] {
  return raw
    .split(/[,.]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Fotos nuevas seleccionadas por el admin, con su preview local. */
interface FotoNueva {
  file: File;
  preview: string;
}

/** Editor inline de todos los datos de un negocio: solo lo ve el administrador. */
function BusinessEditor({
  business,
  ownerId,
  onError,
  onCancel,
  onSaved,
}: {
  business: Business;
  ownerId: string | null;
  onError: (m: string | null) => void;
  onCancel: () => void;
  onSaved: (next: Partial<Business>) => void;
}) {
  const [description, setDescription] = useState(business.description ?? '');
  const [hostStory, setHostStory] = useState(business.host_story ?? '');
  const [experienceDetails, setExperienceDetails] = useState(business.experience_details ?? '');
  /* Control total de la ficha: el admin puede corregir cualquier dato. */
  const [hostName, setHostName] = useState(business.host_name ?? '');
  const [province, setProvince] = useState(business.province ?? '');
  const [municipality, setMunicipality] = useState(business.municipality ?? '');
  const [category, setCategory] = useState(business.category ?? '');
  const [serviceType, setServiceType] = useState(business.service_type ?? '');
  const [idiomas, setIdiomas] = useState((business.languages ?? []).join(', '));
  const [precio, setPrecio] = useState(
    business.price_amount === null || business.price_amount === undefined ? '' : String(business.price_amount),
  );
  const [moneda, setMoneda] = useState(business.price_currency ?? 'USD');
  const [precioNoche, setPrecioNoche] = useState(
    business.price_amount === null || business.price_amount === undefined ? '' : String(business.price_amount),
  );
  const [monedaNoche, setMonedaNoche] = useState(business.price_currency ?? 'USD');
  const horarioInicial = leerHorario(business.schedule);
  const [checkIn, setCheckIn] = useState(horarioInicial.check_in);
  const [checkOut, setCheckOut] = useState(horarioInicial.check_out);
  /* Credenciales MINTUR (guías, taxis, agencias): privadas, solo las administra el admin. */
  const [mintur, setMintur] = useState<AdminBusinessMintur>(MINTUR_VACIO);
  const [minturBase, setMinturBase] = useState<AdminBusinessMintur>(MINTUR_VACIO);
  const [minturCargado, setMinturCargado] = useState(false);
  const [phone, setPhone] = useState(
    String((business as Business & { phone?: string | null }).phone ?? ''),
  );
  const [fotos, setFotos] = useState<string[]>(resolvePhotos(business));
  const [quitadas, setQuitadas] = useState<string[]>([]);
  const [nuevas, setNuevas] = useState<FotoNueva[]>([]);
  const [localErr, setLocalErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /* Auditoría legal (Ley 149): privada, solo la lee y edita el administrador. */
  const [legal, setLegal] = useState<AdminBusinessLegal>(LEGAL_VACIO);
  const [legalNotes, setLegalNotes] = useState('');
  /* Licencia declarada: privada, la registra el admin tras recibir el documento. */
  const [licenseNumber, setLicenseNumber] = useState('');
  const [licenseBase, setLicenseBase] = useState('');
  const [legalValidated, setLegalValidated] = useState(false);
  const [legalCargado, setLegalCargado] = useState(false);
  const [savingLegal, setSavingLegal] = useState(false);

  // El teléfono no viene en la lista del admin (columna acotada): se intenta leer aparte.
  useEffect(() => {
    if (!supabase) return;
    let vivo = true;
    (async () => {
      try {
        const { data, error } = await supabase
          .from('businesses')
          .select('phone')
          .eq('id', business.id)
          .maybeSingle();
        if (!vivo || error || !data) return;
        const valor = (data as { phone?: string | null }).phone;
        if (valor) setPhone((prev) => (prev.trim() ? prev : String(valor)));
      } catch {
        // Columna no legible en este proyecto: el admin puede escribirla a mano.
      }
    })();
    return () => {
      vivo = false;
    };
  }, [business.id]);

  // Licencia declarada, notas y validación legal: solo vía RPC de administrador.
  useEffect(() => {
    let vivo = true;
    adminGetBusinessLegal(business.id)
      .then((v) => {
        if (!vivo) return;
        setLegal(v);
        setLegalNotes(v.admin_legal_notes ?? '');
        setLegalValidated(v.legal_validated);
        setLicenseNumber(v.license_number ?? '');
        setLicenseBase((v.license_number ?? '').trim());
      })
      .catch(() => {
        // Sin permisos o sin migración 008: el admin puede escribir las notas igual.
      })
      .finally(() => {
        if (vivo) setLegalCargado(true);
      });
    return () => {
      vivo = false;
    };
  }, [business.id]);

  // Credenciales MINTUR: se leen aparte para que un fallo suyo no bloquee el resto.
  useEffect(() => {
    let vivo = true;
    adminGetBusinessMintur(business.id)
      .then((v) => {
        if (!vivo) return;
        setMintur(v);
        setMinturBase(v);
      })
      .catch(() => {
        // Sin permisos o sin migración 010: se editan en vacío y el guardado avisa.
      })
      .finally(() => {
        if (vivo) setMinturCargado(true);
      });
    return () => {
      vivo = false;
    };
  }, [business.id]);

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setLocalErr(null);
    onError(null);

    const desc = description.trim();
    if (desc.length < 10) {
      setLocalErr('La descripción debe tener al menos 10 caracteres.');
      return;
    }
    // Misma regla que el formulario público: 20 caracteres si se escribe algo.
    const historia = hostStory.trim();
    if (historia.length > 0 && historia.length < 20) {
      setLocalErr('«Conoce a tu anfitrión» necesita al menos 20 caracteres (o déjalo vacío).');
      return;
    }
    const detalles = experienceDetails.trim();
    if (!hostName.trim() || !province.trim() || !municipality.trim() || !category.trim() || !serviceType.trim()) {
      setLocalErr('Nombre del anfitrión, provincia, municipio, categoría y tipo de servicio no pueden quedar vacíos.');
      return;
    }
    const precioNum = precio.trim() ? Number(precio.replace(',', '.')) : null;
    if (precioNum !== null && (!Number.isFinite(precioNum) || precioNum < 0)) {
      setLocalErr('El precio debe ser un número igual o mayor que cero (o déjalo vacío).');
      return;
    }
    const horarioCambiado = checkIn !== horarioInicial.check_in || checkOut !== horarioInicial.check_out;
    const horario = horarioCambiado ? JSON.stringify({ check_in: checkIn, check_out: checkOut }) : undefined;
    const licenciaCambiada = licenseNumber.trim() !== licenseBase.trim();
    if (fotos.length === 0 && nuevas.length === 0) {
      setLocalErr('El negocio necesita al menos una foto.');
      return;
    }

    setBusy(true);
    // La auditoría legal va primero y solo por su RPC de administrador:
    // `legal_validated` y `admin_legal_notes` no se conceden a `authenticated`,
    // así que un UPDATE directo no las cambiaría (RLS, 0 filas) sin dar error.
    let auditoriaGuardado = false;
    try {
      if (legalCargado && legalNotes.trim() !== (legal.admin_legal_notes ?? '').trim()) {
        await adminSetBusinessLegal(business.id, legalValidated, legalNotes);
        auditoriaGuardado = true;
        setLegal((prev) => ({ ...prev, admin_legal_notes: legalNotes.trim() || null }));
      }
      // Credenciales MINTUR: solo si el admin tocó algún valor, y por su RPC.
      if (minturCargado && JSON.stringify(mintur) !== JSON.stringify(minturBase)) {
        await adminSetBusinessMintur(business.id, mintur);
        auditoriaGuardado = true;
        setMinturBase(mintur);
      }
      let subidas: string[] = [];
      if (nuevas.length) {
        if (!supabase || !ownerId) {
          throw new Error('No hay sesión con Supabase: no se pueden subir fotos.');
        }
        let avisoFoto: string | null = null;
        subidas = await uploadBusinessImages(ownerId, business.id, nuevas.map((n) => n.file), {
          onError: (m) => { avisoFoto = m; },
        });
        if (avisoFoto) throw new Error(avisoFoto);
        if (!subidas.length) {
          throw new Error('No se pudieron subir las fotos: comprueba el formato (jpg/png/webp) y el tamaño.');
        }
      }
      const finales = [...fotos, ...subidas];
      await adminEditBusiness(business.id, {
        description: desc,
        phone,
        images: finales,
        host_story: historia,
        experience_details: detalles,
        host_name: hostName.trim(),
        province: province.trim(),
        municipality: municipality.trim(),
        category: category.trim(),
        service_type: serviceType.trim(),
        languages: separarEtiquetas(idiomas),
        price_amount: precioNum,
        price_currency: moneda.trim().toUpperCase(),
        ...(horario !== undefined ? { schedule: horario } : {}),
        ...(licenciaCambiada ? { license_number: licenseNumber.trim() } : {}),
      });
      if (quitadas.length) void removeBusinessImages(quitadas);
      nuevas.forEach((n) => URL.revokeObjectURL(n.preview));
      onSaved({
        description: desc,
        images: finales,
        photos: finales,
        host_story: historia,
        experience_details: detalles,
        legal_validated: legalValidated,
        host_name: hostName.trim(),
        province: province.trim(),
        municipality: municipality.trim(),
        category: category.trim(),
        service_type: serviceType.trim(),
        languages: separarEtiquetas(idiomas),
        price_amount: precioNum,
        price_currency: moneda.trim().toUpperCase(),
        ...(horario !== undefined ? { schedule: horario } : {}),
        ...(licenciaCambiada ? { license_number: licenseNumber.trim() } : {}),
      });
    } catch (err) {
      const motivo = err instanceof Error ? err.message : 'No se pudo guardar la edición';
      setLocalErr(
        auditoriaGuardado
          ? `La auditoría legal sí se guardó, pero el resto de la ficha no: ${motivo}`
          : motivo,
      );
    } finally {
      setBusy(false);
    }
  }

  /** Valida o retira la validación legal, guardando las notas actuales. */
  async function toggleLegal() {
    const next = !legalValidated;
    setLocalErr(null);
    onError(null);
    setSavingLegal(true);
    setLegalValidated(next);
    try {
      await adminSetBusinessLegal(business.id, next, legalNotes);
      setLegal({ license_number: legal.license_number, legal_validated: next, admin_legal_notes: legalNotes.trim() || null });
      setLegalCargado(true);
      onSaved({ legal_validated: next });
    } catch (e) {
      setLegalValidated(!next);
      setLocalErr(e instanceof Error ? e.message : 'No se pudo validar la documentación legal');
    } finally {
      setSavingLegal(false);
    }
  }

  /** Credencial MINTUR que corresponde a este negocio y su valor actual. */
  const tipoMintur = detectarCampoMintur(business);
  const minturValor = tipoMintur ? mintur[CAMPOS_MINTUR[tipoMintur].col] : '';
  const cambiarMintur = (valor: string) => {
    if (tipoMintur === 'formatur') setMintur((p) => ({ ...p, formatur_credential: valor }));
    else if (tipoMintur === 'transporte') setMintur((p) => ({ ...p, transport_license: valor }));
    else if (tipoMintur === 'agencia') setMintur((p) => ({ ...p, agency_registry: valor }));
  };

  const quitarFoto = (i: number) => {
    const url = fotos[i];
    setFotos(fotos.filter((_, j) => j !== i));
    setQuitadas((prev) => [...prev, url]);
  };

  /** Mueve una foto a la posición 0 del array: será la portada del catálogo. */
  const usarComoPortada = (i: number) => {
    setFotos((prev) => {
      const copia = [...prev];
      const [url] = copia.splice(i, 1);
      if (url) copia.unshift(url);
      return copia;
    });
  };

  const quitarNueva = (i: number) => {
    URL.revokeObjectURL(nuevas[i].preview);
    setNuevas(nuevas.filter((_, j) => j !== i));
  };

  return (
    <form onSubmit={guardar} className="mt-3 space-y-4 rounded-xl border border-arena-2 bg-arena/50 p-4">
      <div>
        <label className="field-label" htmlFor={`edit-desc-${business.id}`}>Descripción</label>
        <textarea
          id={`edit-desc-${business.id}`}
          className="field-input"
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}            placeholder="20 a 1200 caracteres: qué ofreces, qué incluye, ambiente…"
        />
        <p className="field-hint">{description.trim().length}/1200 caracteres</p>
      </div>

      <div>
        <label className="field-label" htmlFor={`edit-story-${business.id}`}>Conoce a tu anfitrión</label>
        <textarea
          id={`edit-story-${business.id}`}
          className="field-input"
          rows={4}
          value={hostStory}
          onChange={(e) => setHostStory(e.target.value)}
          placeholder="Tu historia, tu casa, tu barrio…"
        />
        <p className="field-hint">
          {hostStory.trim().length}/1200 caracteres (mínimo 20). Es el bloque «Conoce a tu anfitrión» de la ficha pública.
        </p>
      </div>

      <div>
        <label className="field-label" htmlFor={`edit-exp-${business.id}`}>Detalles de la experiencia</label>
        <textarea
          id={`edit-exp-${business.id}`}
          className="field-input"
          rows={3}
          value={experienceDetails}
          onChange={(e) => setExperienceDetails(e.target.value)}
          placeholder="Actividades, idiomas, qué incluye…"
        />
        <p className="field-hint">Se muestra debajo de la historia del anfitrión en la ficha pública.</p>
      </div>

      {/* Datos generales de la ficha: editables por el administrador. */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="field-label" htmlFor={`edit-host-${business.id}`}>Nombre del anfitrión</label>
          <input
            id={`edit-host-${business.id}`}
            className="field-input"
            value={hostName}
            onChange={(e) => setHostName(e.target.value)}
          />
        </div>
        <div>
          <label className="field-label" htmlFor={`edit-prov-${business.id}`}>Provincia</label>
          <input
            id={`edit-prov-${business.id}`}
            className="field-input"
            value={province}
            onChange={(e) => setProvince(e.target.value)}
          />
        </div>
        <div>
          <label className="field-label" htmlFor={`edit-muni-${business.id}`}>Municipio</label>
          <input
            id={`edit-muni-${business.id}`}
            className="field-input"
            value={municipality}
            onChange={(e) => setMunicipality(e.target.value)}
          />
        </div>
        <div>
          <label className="field-label" htmlFor={`edit-cat-${business.id}`}>Categoría</label>
          <input
            id={`edit-cat-${business.id}`}
            className="field-input"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="Ej. alojamiento, servicios"
          />
        </div>
        <div>
          <label className="field-label" htmlFor={`edit-service-${business.id}`}>Tipo de servicio</label>
          <input
            id={`edit-service-${business.id}`}
            className="field-input"
            value={serviceType}
            onChange={(e) => setServiceType(e.target.value)}
            placeholder="Ej. alojamiento, gastronomia"
          />
        </div>
        <div>
          <label className="field-label" htmlFor={`edit-precio-${business.id}`}>Precio por noche (USD)</label>
          <input
            id={`edit-precio-${business.id}`}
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
          <label className="field-label" htmlFor={`edit-moneda-${business.id}`}>Moneda</label>
          <input
            id={`edit-moneda-${business.id}`}
            className="field-input"
            value={monedaNoche}
            onChange={(e) => setMonedaNoche(e.target.value)}
            placeholder="USD"
          />
        </div>
        <div>
          <label className="field-label" htmlFor={`edit-langs-${business.id}`}>Idiomas</label>
          <input
            id={`edit-langs-${business.id}`}
            className="field-input"
            value={idiomas}
            onChange={(e) => setIdiomas(e.target.value)}
            placeholder="ej. español, inglés"
          />
          <p className="field-hint">Sepáralos con comas.</p>
        </div>
        <div>
          <label className="field-label" htmlFor={`edit-price-${business.id}`}>Precio</label>
          <input
            id={`edit-price-${business.id}`}
            className="field-input"
            inputMode="decimal"
            value={precio}
            onChange={(e) => setPrecio(e.target.value)}
            placeholder="Ej. 25"
          />
          <p className="field-hint">Déjalo vacío para quitar el precio.</p>
        </div>
        <div>
          <label className="field-label" htmlFor={`edit-currency-${business.id}`}>Moneda</label>
          <input
            id={`edit-currency-${business.id}`}
            className="field-input"
            maxLength={3}
            value={moneda}
            onChange={(e) => setMoneda(e.target.value)}
            placeholder="Ej. USD, EUR, CUP"
          />
        </div>
      </div>

      {/* Horario en JSON: check-in y check-out. */}
      <div className="rounded-xl border border-arena-2 bg-white/70 p-3">
        <p className="field-label !mb-1">Horario (check-in / check-out)</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="field-label" htmlFor={`edit-checkin-${business.id}`}>Check-in</label>
            <input
              id={`edit-checkin-${business.id}`}
              type="time"
              className="field-input"
              value={checkIn}
              onChange={(e) => setCheckIn(e.target.value)}
            />
          </div>
          <div>
            <label className="field-label" htmlFor={`edit-checkout-${business.id}`}>Check-out</label>
            <input
              id={`edit-checkout-${business.id}`}
              type="time"
              className="field-input"
              value={checkOut}
              onChange={(e) => setCheckOut(e.target.value)}
            />
          </div>
        </div>
        <p className="field-hint">
          Se guardará como JSON:{' '}
          <code>{JSON.stringify({ check_in: checkIn, check_out: checkOut })}</code>
          <br />
          {business.schedule?.trim()
            ? `Guardado actualmente: ${business.schedule.trim()}`
            : 'Sin horario guardado todavía.'}
        </p>
      </div>

      <div>
        <label className="field-label" htmlFor={`edit-phone-${business.id}`}>WhatsApp / teléfono de contacto</label>
        <input
          id={`edit-phone-${business.id}`}
          className="field-input"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="+53 5 555 9876"
        />
        <p className="field-hint">Déjalo vacío o igual para no modificarlo.</p>
      </div>

      {/* Auditoría legal: datos privados, nunca visibles en el catálogo ni en la ficha. */}
      <div className="rounded-xl border border-arena-2 bg-white/70 p-3">
        <p className="field-label !mb-1 inline-flex items-center gap-1.5">
          <FileCheck2 size={14} aria-hidden /> Auditoría legal (Ley 149 de 2022)
        </p>
        <label className="field-label mt-3" htmlFor={`edit-license-${business.id}`}>
          Número de Licencia Declarada
        </label>
        <input
          id={`edit-license-${business.id}`}
          className="field-input"
          value={licenseNumber}
          onChange={(e) => setLicenseNumber(e.target.value)}
          placeholder="Ej. Licencia MINTUR 12345"
        />
        <p className="field-hint">
          Campo privado: editable solo por el administrador. No se muestra en la ficha pública ni en el formulario del
          anfitrión.
        </p>

        {/* Credencial MINTUR que corresponde a la actividad del negocio. */}
        {tipoMintur ? (
          <div className="mt-3">
            <label className="field-label" htmlFor={`edit-mintur-${business.id}`}>
              {CAMPOS_MINTUR[tipoMintur].label}
            </label>
            <input
              id={`edit-mintur-${business.id}`}
              className="field-input"
              value={minturValor}
              onChange={(e) => cambiarMintur(e.target.value)}
              placeholder={CAMPOS_MINTUR[tipoMintur].ayuda}
            />
            <p className="field-hint">
              Campo privado (MINTUR): solo lo ve el administrador; no se muestra en el catálogo ni en la ficha.
            </p>
          </div>
        ) : (
          <p className="mt-3 text-xs text-tinta/60">
            Esta categoría no tiene una credencial MINTUR específica: registra el permiso en «Notas de Auditoría Legal».
          </p>
        )}

        <label className="field-label mt-3" htmlFor={`edit-legal-${business.id}`}>Notas de Auditoría Legal</label>
        <textarea
          id={`edit-legal-${business.id}`}
          className="field-input"
          rows={2}
          value={legalNotes}
          onChange={(e) => setLegalNotes(e.target.value)}
          placeholder="Ej. Licencia MINTUR 12345 comprobada el 12/10/2026; falta carnet de guía."
        />
        <p className="field-hint">
          Campo privado: solo lo ve el administrador. No se muestra en el catálogo ni en la ficha pública.
        </p>

        <button
          type="button"
          role="switch"
          aria-checked={legalValidated}
          aria-label={`Validar documentación legal: ${business.name}`}
          title={legalValidated ? 'Retirar la validación legal' : 'Validar la documentación legal'}
          disabled={savingLegal}
          className={`button-ghost !text-sm mt-2 ${
            legalValidated ? '!bg-verde-600 !border-verde-600 !text-white' : ''
          } ${savingLegal ? 'opacity-60' : ''}`}
          onClick={() => void toggleLegal()}
        >
          <ShieldCheck size={14} /> {legalValidated ? 'Documentación legal validada' : 'Validar Documentación Legal'}
        </button>
      </div>

      <div>
        <span className="field-label">Fotos del negocio</span>
        <div className="mt-1 flex flex-wrap gap-2">
          {fotos.map((url, i) => (
            <span
              key={url}
              className="relative inline-block h-20 w-20 overflow-hidden rounded-xl border border-arena-2 bg-azul-900"
            >
              <img
                src={url}
                alt={`Foto ${i + 1}`}
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover"
              />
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
              <img
                src={n.preview}
                alt={`Foto nueva ${i + 1}`}
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover"
              />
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
          <label className="cursor-pointer inline-flex items-center gap-1.5 self-start rounded-xl border-2 border-dashed border-arena-2 bg-white/60 px-3 py-2 text-sm text-tinta/70 transition hover:border-arena hover:bg-white">
            <input
              type="file"
              multiple
              accept="image/*"
              className="sr-only"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                if (!files.length) return;
                setNuevas((prev) => [
                  ...prev,
                  ...files.map((f) => ({ file: f, preview: URL.createObjectURL(f) })),
                ]);
                e.target.value = '';
              }}
            />
            <Plus size={16} aria-hidden /> Añadir fotos
          </label>
        </div>
        <p className="mt-1 text-xs text-tinta/60">
          La primera foto es la portada del catálogo. Las fotos que quites se borran también del almacenamiento al guardar.
        </p>
      </div>

      <AvisoError mensaje={localErr} operador />

      <div className="flex flex-wrap gap-2">
        <button className="button-primary !py-1.5 !px-3 text-sm" type="submit" disabled={busy}>
          {busy ? 'Guardando…' : 'Guardar cambios'}
        </button>
        <button className="button-ghost !text-sm" type="button" onClick={onCancel} disabled={busy}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

/* ---------------- Optimizar fotos ---------------- */

const BYTES_MB = 1024 * 1024;
/** Solo se listan fotos de más de 1.5 MB. */
const UMBRAL_FOTOS = 1.5 * BYTES_MB;
/** Lotes pequeños para no saturar la conexión. */
const LOTE_OPTIMIZACION = 3;

function mb(bytes: number): string {
  return (bytes / BYTES_MB).toFixed(1);
}

/**
 * Herramienta de administración para reducir fotos ya subidas.
 * Primero lista (sin tocar nada); al confirmar, descarga y reemplaza cada foto
 * en la misma ruta con upsert, así las URLs guardadas no cambian.
 */
function PhotosTab({ onError }: { onError: (m: string | null) => void }) {
  const [fotos, setFotos] = useState<FotoStorage[] | null>(null);
  const [escaneando, setEscaneando] = useState(false);
  const [procesando, setProcesando] = useState(false);
  const [avance, setAvance] = useState({ hechas: 0, total: 0 });
  const [resultado, setResultado] = useState<{ procesadas: number; omitidas: number; ahorrado: number } | null>(null);

  // Las HEIC no se pueden comprimir en el navegador: se listan, pero no se procesan.
  const optimizables = (fotos ?? []).filter((f) => !f.heic);
  const heicFotos = (fotos ?? []).filter((f) => f.heic);
  const totalBytes = optimizables.reduce((suma, f) => suma + f.bytes, 0);
  const totalHeic = heicFotos.reduce((suma, f) => suma + f.bytes, 0);

  async function buscar() {
    onError(null);
    setResultado(null);
    setEscaneando(true);
    try {
      setFotos(await listarFotosStorage(UMBRAL_FOTOS));
    } catch (e) {
      setFotos([]);
      onError(e instanceof Error ? e.message : 'No se pudo leer el almacenamiento');
    } finally {
      setEscaneando(false);
    }
  }

  async function optimizar() {
    const lista = optimizables;
    if (lista.length === 0) return;
    const ok = window.confirm(
      `Se descargarán y volverán a subir ${lista.length} fotos (${mb(totalBytes)} MB). Las URLs no cambian. ¿Continuar?`,
    );
    if (!ok) return;

    onError(null);
    setResultado(null);
    setProcesando(true);
    setAvance({ hechas: 0, total: lista.length });

    let procesadas = 0;
    let omitidas = 0;
    let ahorrado = 0;

    try {
      for (let i = 0; i < lista.length; i += LOTE_OPTIMIZACION) {
        const lote = lista.slice(i, i + LOTE_OPTIMIZACION);
        const res = await Promise.allSettled(lote.map((f) => optimizarFotoStorage(f.path)));
        for (const r of res) {
          if (r.status === 'fulfilled') {
            if (r.value.despues < r.value.antes) {
              procesadas += 1;
              ahorrado += r.value.antes - r.value.despues;
            } else {
              omitidas += 1;
            }
          } else {
            omitidas += 1;
          }
        }
        setAvance({ hechas: Math.min(i + LOTE_OPTIMIZACION, lista.length), total: lista.length });
      }

      setResultado({ procesadas, omitidas, ahorrado });
      setFotos(await listarFotosStorage(UMBRAL_FOTOS));
    } catch (e) {
      onError(e instanceof Error ? e.message : 'No se pudieron optimizar las fotos');
    } finally {
      setProcesando(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-gray-700 bg-[#10151c] p-4">
        <h2 className="text-base font-extrabold text-dorado">Optimizar fotos del almacenamiento</h2>
        <p className="mt-1 text-xs leading-relaxed text-gray-300">
          Lista las fotos de más de 1.5 MB. Al confirmar, cada foto se comprime igual que al subirla (1600 px máx.,
          JPEG 0.8) y se guarda en la misma ruta, así las URLs del catálogo no cambian.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="button-ghost !text-sm"
            onClick={() => void buscar()}
            disabled={escaneando || procesando}
          >
            <RefreshCw size={14} /> {escaneando ? 'Buscando…' : 'Buscar fotos pesadas'}
          </button>
          <button
            type="button"
            className="button-primary !py-2 !px-4 text-sm"
            onClick={() => void optimizar()}
            disabled={optimizables.length === 0 || procesando || escaneando}
          >
            {procesando ? `Optimizando ${avance.hechas}/${avance.total}…` : `Optimizar ${optimizables.length} fotos`}
          </button>
        </div>
        {fotos !== null && (
          <p className="mt-2 text-xs font-semibold text-gray-200">
            {optimizables.length} fotos de más de 1.5 MB · {mb(totalBytes)} MB en total
          </p>
        )}
        {heicFotos.length > 0 && (
          <p className="mt-1 text-xs text-amber-200">
            {heicFotos.length} HEIC aparte · {mb(totalHeic)} MB. Este navegador no puede comprimir HEIC; conviértelas a JPG
            antes de subirlas o bórralas.
          </p>
        )}
        {resultado && (
          <p className="mt-2 rounded-lg border border-verde-600/50 bg-verde-600/10 px-3 py-2 text-xs text-green-200">
            Se procesaron {resultado.procesadas} fotos y se ahorraron {mb(resultado.ahorrado)} MB.
            {resultado.omitidas > 0 ? ` ${resultado.omitidas} quedaron igual (no se reducían o fallaron).` : ''}
          </p>
        )}
      </div>

      {fotos === null && !escaneando && (
        <div className="empty-state">Pulsa «Buscar fotos pesadas» para ver la lista. No se cambia nada.</div>
      )}
      {fotos !== null && fotos.length === 0 && (
        <div className="empty-state">No hay fotos de más de 1.5 MB en el almacenamiento.</div>
      )}
      {fotos !== null && fotos.length > 0 && (
        <ul className="divide-y divide-gray-700/60 rounded-xl border border-gray-700 bg-[#10151c]">
          {fotos.map((f) => (
            <li key={f.path} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
              <span className="break-all text-xs text-gray-300">
                {f.path}
                {f.heic && (
                  <span className="ml-2 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-200">
                    HEIC · no comprimible
                  </span>
                )}
              </span>
              <span className="shrink-0 text-xs font-bold text-dorado">{mb(f.bytes)} MB</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ---------------- Usuarios ---------------- */

function UsersTab({ onError }: { onError: (m: string | null) => void }) {
  const { userId: myId } = useAuth();
  const { rows: users, err, reload } = useAdminData<Profile[]>(adminListUsers);

  return (
    <div className="space-y-3">
      <AvisoError mensaje={err} operador />
      {users === null && !err && <div className="empty-state">Cargando…</div>}
      {users?.map((u) => (
        <article key={u.id} className="panel !p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-bold text-azul">{u.full_name || 'Sin nombre'}</p>
            <p className="text-xs text-tinta/55">{u.email}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`badge ${u.role === 'admin' ? 'badge-red' : u.role === 'provider' ? 'badge-blue' : 'badge-neutral'}`}>
              {u.role}
            </span>
            <span className={`badge ${(u.account_status ?? 'active') === 'active' ? 'badge-green' : 'badge-red'}`}>
              {u.account_status ?? 'active'}
            </span>
            {u.id !== myId && (
              <>
                <button
                  className="button-ghost !text-xs !py-1 !px-2.5"
                  onClick={wrap(
                    () => adminSetUserRole(u.id, u.role === 'admin' ? 'traveler' : 'admin'),
                    onError,
                    reload,
                  )}
                >
                  {u.role === 'admin' ? 'Quitar admin' : 'Hacer admin'}
                </button>
                <button
                  className="button-ghost !text-xs !py-1 !px-2.5"
                  onClick={wrap(
                    () => adminSetUserStatus(u.id, (u.account_status ?? 'active') === 'active' ? 'suspended' : 'active'),
                    onError,
                    reload,
                  )}
                >
                  {(u.account_status ?? 'active') === 'active' ? 'Suspender' : 'Reactivar'}
                </button>
              </>
            )}
          </div>
        </article>
      ))}
      <p className="field-hint">
        En producción los roles y estados se modifican con RPCs protegidas (admin_set_user_role / admin_set_user_status);
        el registro público nunca puede autoasignarse admin.
      </p>
    </div>
  );
}

/* ---------------- Solicitudes ---------------- */

const ADMIN_REQUEST_STATUSES: RequestStatus[] = ['new', 'reviewing', 'accepted', 'completed', 'cancelled'];

function RequestsTab({ onError }: { onError: (m: string | null) => void }) {
  const { rows: requests, err, reload } = useAdminData<BusinessRow[]>(adminListAllRequests);

  return (
    <div className="space-y-3">
      <AvisoError mensaje={err} operador />
      {requests === null && !err && <div className="empty-state">Cargando…</div>}
      {requests?.length === 0 && (
        <div className="empty-state"><Inbox size={24} className="mx-auto mb-2 opacity-50" />No hay solicitudes.</div>
      )}
      {requests?.map((r) => (
        <RequestCard key={r.id} row={r} onError={onError} reload={reload} />
      ))}
    </div>
  );
}

function RequestCard({
  row,
  onError,
  reload,
}: {
  row: BusinessRow;
  onError: (m: string | null) => void;
  reload: () => void;
}) {
  const [contact, setContact] = useState<string | null>(null);

  return (
    <article className="panel !p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-extrabold text-azul">{row.business?.name ?? 'Negocio'}</h2>
          <p className="text-xs text-tinta/55">
            {new Date(row.created_at).toLocaleString('es-ES')} · Servicio: {row.service_requested || '—'}
          </p>
        </div>
        <span className="badge badge-blue">{row.status}</span>
      </div>
      <p className="mt-2 text-sm text-tinta/80">{row.message}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <select
          className="field-input !w-auto !py-1.5 text-sm"
          aria-label={`Estado de la solicitud ${row.id.slice(0, 8)}`}
          value={row.status}
          onChange={async (e) => {
            onError(null);
            try {
              await adminSetRequestStatus(row.id, e.target.value as RequestStatus);
              reload();
            } catch (err) {
              onError(err instanceof Error ? err.message : 'No se pudo cambiar el estado');
            }
          }}
        >
          {ADMIN_REQUEST_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <button
          className="button-ghost !text-xs !py-1 !px-2.5"
          onClick={async () => {
            onError(null);
            try {
              setContact(await adminGetRequestContact(row.id));
            } catch (err) {
              onError(err instanceof Error ? err.message : 'No se pudo leer el contacto');
            }
          }}
        >
          Ver contacto del viajero
        </button>
        {contact !== null && <span className="badge badge-gold">{contact || 'sin correo guardado'}</span>}
      </div>
    </article>
  );
}

/* ---------------- Solicitudes de reserva (leads) ---------------- */

const LEAD_ESTADO: Record<LeadStatus, { label: string; badge: string }> = {
  pending: { label: 'Pendiente', badge: 'badge-gold' },
  contacted: { label: 'Contactado', badge: 'badge-blue' },
  booked: { label: 'Reservado', badge: 'badge-green' },
};

/** Horas transcurridas desde `created_at` (nunca negativas). */
function horasDesde(iso: string): number {
  const ms = Date.now() - new Date(iso).getTime();
  return Number.isFinite(ms) ? Math.max(0, ms / 3_600_000) : 0;
}

/** Tiempo transcurrido en formato corto: "Hace X h" o "Hace X días". */
function tiempoTranscurrido(iso: string): string {
  const horas = horasDesde(iso);
  if (horas < 1) return 'Hace menos de 1 h';
  if (horas < 24) return `Hace ${Math.floor(horas)} h`;
  const dias = Math.floor(horas / 24);
  return `Hace ${dias} ${dias === 1 ? 'día' : 'días'}`;
}

/** Pendiente sin respuesta durante más de 24 horas. */
function leadVencido(l: Lead): boolean {
  return l.status === 'pending' && horasDesde(l.created_at) > 24;
}

/** Copia al portapapeles el enlace público de confirmación de una solicitud. */
function BotonCopiarConfirmacion({ leadId }: { leadId: string }) {
  const [estado, setEstado] = useState<'inicial' | 'copiado' | 'error'>('inicial');
  const enlace = `https://casaabiertacuba.vercel.app/confirmar/${leadId}`;

  async function copiar() {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(enlace);
      } else {
        const area = document.createElement('textarea');
        area.value = enlace;
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        const ok = document.execCommand('copy');
        area.remove();
        if (!ok) throw new Error('copy');
      }
      setEstado('copiado');
    } catch {
      setEstado('error');
    }
    window.setTimeout(() => setEstado('inicial'), 2200);
  }

  return (
    <button type="button" className="button-ghost !text-xs !py-1 !px-2.5" onClick={copiar}>
      <Link2 size={14} aria-hidden />{' '}
      {estado === 'copiado'
        ? 'Enlace copiado'
        : estado === 'error'
          ? 'No se pudo copiar'
          : 'Copiar enlace de confirmación'}
    </button>
  );
}

/** Mensaje de WhatsApp para pedir al anfitrión que responda su disponibilidad. */
function mensajeParaAnfitrion(titulo: string, l: Lead): string {
  const casa = titulo.trim();
  const llegada = String(l.check_in ?? '').trim();
  const salida = String(l.check_out ?? '').trim();
  const huespedes =
    typeof l.guests === 'number' && Number.isFinite(l.guests) && l.guests > 0 ? l.guests : null;
  const token = String(l.host_token ?? '').trim();

  let texto = 'Hola, tenemos una solicitud';
  if (casa) texto += ` para ${casa}`;
  if (llegada && salida) texto += ` del ${llegada} al ${salida}`;
  else if (llegada) texto += ` con llegada el ${llegada}`;
  else if (salida) texto += ` hasta el ${salida}`;
  if (huespedes !== null) texto += ` para ${huespedes} personas`;
  texto += '. ¿Tienes disponibilidad?';
  if (token) texto += ` Responde con un toque: ${SITE_URL}/disponibilidad/${token}`;
  return texto;
}

/** Copia al portapapeles el mensaje para el anfitrión. */
function BotonCopiarMensajeAnfitrion({ mensaje }: { mensaje: string }) {
  const [estado, setEstado] = useState<'inicial' | 'copiado' | 'error'>('inicial');

  async function copiar() {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(mensaje);
      } else {
        const area = document.createElement('textarea');
        area.value = mensaje;
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        const ok = document.execCommand('copy');
        area.remove();
        if (!ok) throw new Error('copy');
      }
      setEstado('copiado');
    } catch {
      setEstado('error');
    }
    window.setTimeout(() => setEstado('inicial'), 2200);
  }

  return (
    <button type="button" className="button-ghost !text-xs !py-1 !px-2.5" onClick={copiar}>
      <MessageSquare size={14} aria-hidden />{' '}
      {estado === 'copiado'
        ? 'Mensaje copiado'
        : estado === 'error'
          ? 'No se pudo copiar'
          : 'Copiar mensaje para el anfitrión'}
    </button>
  );
}

/**
 * Todas las solicitudes de reserva de la plataforma.
 *
 * El administrador no es dueño de los negocios, así que aquí no se filtra por
 * `host_id`: se listan todos los leads con el nombre del negocio asociado.
 */
function LeadsTab({ onError }: { onError: (m: string | null) => void }) {
  const { rows, err, reload } = useAdminData<LeadsAdminResultado>(listarTodosLosLeads);
  const leads = rows?.leads ?? null;
  // Error al leer los negocios: se avisa sin ocultar las solicitudes.
  const avisoNegocios = rows?.aviso ?? null;
  // Pendientes vencidas (+24 h) primero; el resto conserva su orden.
  const ordenados = leads ? [...leads].sort((a, b) => Number(leadVencido(b)) - Number(leadVencido(a))) : leads;
  // Formulario para registrar a mano clientes que escribieron por WhatsApp o Messenger.
  const [mostrarFormularioManual, setMostrarFormularioManual] = useState(false);
  const [mensajeOk, setMensajeOk] = useState<string | null>(null);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap justify-end gap-2">
        <button
          className="button-primary"
          onClick={() => {
            setMensajeOk(null);
            setMostrarFormularioManual(true);
          }}
        >
          <Plus size={14} /> Registrar solicitud manual
        </button>
        <button className="button-ghost" onClick={reload}><RefreshCw size={14} /> Actualizar</button>
      </div>
      {mostrarFormularioManual && (
        <FormularioSolicitudManual
          onCerrar={() => setMostrarFormularioManual(false)}
          onGuardado={() => {
            setMostrarFormularioManual(false);
            setMensajeOk('Solicitud registrada');
            reload();
          }}
        />
      )}
      {mensajeOk && (
        <p className="form-success" role="status">{mensajeOk}</p>
      )}
      <AvisoError mensaje={err} operador />
      <AvisoError
        mensaje={avisoNegocios ? `No se pudieron cargar los datos del negocio: ${avisoNegocios}` : null}
        operador
      />
      {leads === null && !err && <div className="empty-state">Cargando…</div>}
      {leads?.length === 0 && (
        <div className="empty-state">
          <CalendarCheck size={24} className="mx-auto mb-2 opacity-50" />
          No hay solicitudes de reserva.
        </div>
      )}
      {ordenados?.map((l) => {
        const estado = LEAD_ESTADO[l.status] ?? LEAD_ESTADO.pending;
        // Una solicitud manual puede no tener casa: se avisa en vez de romper la tarjeta.
        const casaId = (l.business_id ?? null) as string | null;
        const negocio = casaId
          ? l.business?.title || l.business?.name || 'Negocio no encontrado'
          : 'Sin casa asignada';
        const anfitrion = String(l.business?.host_name ?? '').trim();
        const telefono = String(l.business?.phone ?? '').trim();
        const tituloCasa = String(l.business?.title || l.business?.name || '').trim();
        const vencido = leadVencido(l);
        return (
          <article key={l.id} className="panel !p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="font-extrabold text-azul">{l.tourist_name || 'Visitante'}</h2>
                <p className="text-sm font-semibold text-tinta/80">{negocio}</p>
                {casaId && <p className="text-[11px] text-tinta/40">ID: {casaId}</p>}
                <p className="text-xs text-tinta/55">
                  {new Date(l.created_at).toLocaleString('es-ES')} · {tiempoTranscurrido(l.created_at)}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className={`badge ${estado.badge}`}>{estado.label}</span>
                {l.source === 'whatsapp_manual' && (
                  <span className="badge badge-neutral">Manual (WhatsApp)</span>
                )}
                {l.status === 'pending' && (
                  vencido
                    ? <span className="badge badge-red">Sin respuesta +24 h</span>
                    : <span className="badge badge-neutral">En plazo</span>
                )}
              </div>
            </div>
            <div className="mt-2 rounded-lg border border-tinta/10 px-3 py-2 text-xs text-tinta/70">
              <p><strong>Anfitrión:</strong> {anfitrion || '—'}</p>
              <p>
                <strong>Teléfono:</strong>{' '}
                {telefono
                  ? <a className="text-link" href={`tel:${telefono}`}>{telefono}</a>
                  : '—'}
              </p>
            </div>
            <div className="mt-2 grid gap-1 text-sm text-tinta/80 sm:grid-cols-2">
              <p>Llegada: <strong>{l.check_in ?? '—'}</strong></p>
              <p>Salida: <strong>{l.check_out ?? '—'}</strong></p>
              <p>Huéspedes: <strong>{l.guests ?? '—'}</strong></p>
              <p>Presupuesto: <strong>{l.budget ?? 'A consultar'}</strong></p>
              <p>
                WhatsApp:{' '}
                <a className="text-link" href={`tel:${l.tourist_phone}`}>{l.tourist_phone}</a>
              </p>
              <p>
                Email:{' '}
                {l.tourist_email === 'no-informado' ? (
                  'Sin correo'
                ) : (
                  <a className="text-link" href={`mailto:${l.tourist_email}`}>{l.tourist_email}</a>
                )}
              </p>
              {l.source && (
                <p>
                  Origen: <strong>{l.source}</strong>
                </p>
              )}
            </div>
            {l.message && <p className="mt-2 text-sm text-tinta/75">{l.message}</p>}
            {(l.confirmed_at || l.confirmed_names || l.arrival_info) && (
              <div className="mt-2 rounded-lg border border-verde-700/30 bg-verde/5 px-3 py-2 text-xs text-tinta/80">
                {l.confirmed_at && (
                  <p>
                    <strong>Confirmada:</strong>{' '}
                    {Number.isNaN(new Date(l.confirmed_at).getTime())
                      ? l.confirmed_at
                      : new Date(l.confirmed_at).toLocaleString('es-ES')}
                  </p>
                )}
                {l.confirmed_names && (
                  <p><strong>Nombres:</strong> {l.confirmed_names}</p>
                )}
                {l.arrival_info && (
                  <p><strong>Llegada:</strong> {l.arrival_info}</p>
                )}
              </div>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              {l.status === 'pending' && (
                <button
                  className="button-ghost !text-xs !py-1 !px-2.5"
                  onClick={wrap(() => actualizarEstadoLead(l.id, 'contacted'), onError, reload)}
                >
                  Marcar contactado
                </button>
              )}
              {l.status !== 'booked' && (
                <button
                  className="button-primary !text-xs !py-1 !px-2.5"
                  onClick={wrap(() => actualizarEstadoLead(l.id, 'booked'), onError, reload)}
                >
                  Marcar reservado
                </button>
              )}
              <BotonChatLead leadId={l.id} />
              <BotonCopiarConfirmacion leadId={l.id} />
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className={`badge ${l.host_authorized_at ? 'badge-green' : 'badge-gold'}`}>
                {l.host_authorized_at ? 'Autorizada para anfitrión' : 'Pendiente de autorizar'}
              </span>
              <button
                className="button-ghost !text-xs !py-1 !px-2.5"
                onClick={wrap(
                  () => adminAutorizarLead(l.id, !l.host_authorized_at),
                  onError,
                  reload,
                )}
              >
                {l.host_authorized_at ? 'Quitar autorización' : 'Autorizar para anfitrión'}
              </button>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <BotonCopiarMensajeAnfitrion mensaje={mensajeParaAnfitrion(tituloCasa, l)} />
            </div>
            <p className="mt-2 text-xs text-tinta/70">
              <strong>Respuesta del anfitrión:</strong>{' '}
              {l.host_response === 'yes' ? 'Sí' : l.host_response === 'no' ? 'No' : 'Sin respuesta'}
              {l.host_responded_at && (
                <>
                  {' · '}
                  {Number.isNaN(new Date(l.host_responded_at).getTime())
                    ? l.host_responded_at
                    : new Date(l.host_responded_at).toLocaleString('es-ES')}
                </>
              )}
            </p>
          </article>
        );
      })}
    </div>
  );
}

/* ---------------- Registrar solicitud manual ---------------- */

/**
 * Formulario para registrar clientes que escribieron por WhatsApp o Messenger.
 * Solo añade: nombre y WhatsApp son obligatorios; el resto es opcional.
 */
function FormularioSolicitudManual({
  onCerrar,
  onGuardado,
}: {
  onCerrar: () => void;
  onGuardado: () => void;
}) {
  const [casas, setCasas] = useState<Business[] | null>(null);
  const [nombre, setNombre] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [correo, setCorreo] = useState('');
  const [casaId, setCasaId] = useState('');
  const [llegada, setLlegada] = useState('');
  const [salida, setSalida] = useState('');
  const [huespedes, setHuespedes] = useState('');
  const [presupuesto, setPresupuesto] = useState('');
  const [notas, setNotas] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  // Casas de alojamiento ya cargadas en Admin, con su título visible.
  useEffect(() => {
    let vivo = true;
    adminListAllBusinesses()
      .then((lista) => {
        if (!vivo) return;
        setCasas(lista.filter((b) => b.service_type === 'alojamiento'));
      })
      .catch(() => {
        if (vivo) setCasas([]);
      });
    return () => {
      vivo = false;
    };
  }, []);

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!nombre.trim()) {
      setError('Escribe el nombre del cliente.');
      return;
    }
    if (!whatsapp.trim()) {
      setError('Escribe el WhatsApp del cliente con código de país.');
      return;
    }
    const huespedesTexto = huespedes.trim();
    if (huespedesTexto !== '') {
      const n = Number(huespedesTexto);
      if (!Number.isInteger(n) || n < 1) {
        setError('Los huéspedes deben ser un número entero mayor que 0.');
        return;
      }
    }
    setGuardando(true);
    try {
      await adminCrearLeadManual({
        nombre,
        whatsapp,
        correo,
        casaId,
        llegada,
        salida,
        huespedes,
        presupuesto,
        notas,
      });
      setGuardando(false);
      onGuardado();
    } catch (err) {
      setGuardando(false);
      setError(err instanceof Error ? err.message : 'No se pudo registrar la solicitud.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4">
      <div className="my-6 w-full max-w-2xl rounded-lg bg-white p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-azul">Registrar solicitud manual</h2>
            <p className="mt-1 text-sm text-tinta/65">
              Para clientes que escribieron por WhatsApp o Messenger.
            </p>
          </div>
          <button type="button" className="button-ghost !text-xs !py-1 !px-2.5" onClick={onCerrar}>
            Cerrar
          </button>
        </div>

        <form onSubmit={enviar} className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="sm:col-span-2">
            <span className="field-label">Nombre del cliente</span>
            <input
              className="field-input"
              type="text"
              required
              maxLength={120}
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
            />
          </label>

          <label>
            <span className="field-label">WhatsApp del cliente</span>
            <input
              className="field-input"
              type="tel"
              required
              maxLength={40}
              placeholder="Ej. +53 5 1234567"
              value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value)}
            />
          </label>

          <label>
            <span className="field-label">Correo (opcional)</span>
            <input
              className="field-input"
              type="email"
              maxLength={160}
              value={correo}
              onChange={(e) => setCorreo(e.target.value)}
            />
          </label>

          <label className="sm:col-span-2">
            <span className="field-label">Casa (opcional)</span>
            <select
              className="field-input"
              value={casaId}
              onChange={(e) => setCasaId(e.target.value)}
            >
              <option value="">Sin casa todavía</option>
              {(casas ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title || c.name || c.id}
                </option>
              ))}
            </select>
          </label>

          <label>
            <span className="field-label">Llegada (opcional)</span>
            <input
              className="field-input"
              type="date"
              value={llegada}
              onChange={(e) => setLlegada(e.target.value)}
            />
          </label>

          <label>
            <span className="field-label">Salida (opcional)</span>
            <input
              className="field-input"
              type="date"
              value={salida}
              onChange={(e) => setSalida(e.target.value)}
            />
          </label>

          <label>
            <span className="field-label">Huéspedes (opcional)</span>
            <input
              className="field-input"
              type="number"
              min={1}
              step={1}
              value={huespedes}
              onChange={(e) => setHuespedes(e.target.value)}
            />
          </label>

          <label>
            <span className="field-label">Presupuesto (opcional)</span>
            <input
              className="field-input"
              type="text"
              maxLength={80}
              placeholder="Ej. 40 USD por noche"
              value={presupuesto}
              onChange={(e) => setPresupuesto(e.target.value)}
            />
          </label>

          <label className="sm:col-span-2">
            <span className="field-label">Notas del mensaje (opcional)</span>
            <textarea
              className="field-input"
              rows={4}
              maxLength={1000}
              value={notas}
              onChange={(e) => setNotas(e.target.value)}
            />
          </label>

          {error && (
            <p className="sm:col-span-2 text-sm font-semibold text-terracota-700" role="alert">
              {error}
            </p>
          )}

          <div className="sm:col-span-2 flex flex-wrap gap-2">
            <button type="submit" className="button-primary" disabled={guardando}>
              {guardando ? 'Guardando…' : 'Guardar solicitud'}
            </button>
            <button type="button" className="button-ghost" onClick={onCerrar}>
              Cancelar
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ---------------- Reseñas pendientes ---------------- */

function ReviewsTab({ onError }: { onError: (m: string | null) => void }) {
  const { rows: reviews, err, reload } = useAdminData<Review[]>(adminListPendingReviews);

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <button className="button-ghost" onClick={reload}><RefreshCw size={14} /> Actualizar</button>
      </div>
      <AvisoError mensaje={err} operador />
      {reviews === null && !err && <div className="empty-state">Cargando…</div>}
      {reviews?.length === 0 && (
        <div className="empty-state"><Star size={24} className="mx-auto mb-2 opacity-50" />No hay reseñas pendientes.</div>
      )}
      {reviews?.map((r) => (
        <article key={r.id} className="panel !p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-bold text-azul">{r.author_name?.trim() || 'Visitante'}</p>
            <span className="flex items-center gap-0.5 text-dorado" aria-label={`${r.rating} de 5`}>
              {Array.from({ length: 5 }, (_, i) => (
                <Star key={i} size={13} className={i < r.rating ? 'fill-dorado' : 'opacity-25'} />
              ))}
            </span>
          </div>
          <p className="text-xs text-tinta/55">
            {new Date(r.created_at).toLocaleString('es-ES')}
            {' · '}
            <Link href={`/negocio/${r.business_id}`} className="text-link">ver ficha</Link>
          </p>
          <p className="mt-1.5 text-sm text-tinta/80">{r.comment}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              className="button-primary !text-xs !py-1 !px-2.5"
              onClick={wrap(() => adminApproveReview(r.id), onError, reload)}
            >
              <CheckCircle2 size={14} /> Aprobar
            </button>
            <button
              className="button-ghost !text-xs !py-1 !px-2.5 !text-terracota-600 !border-terracota-500"
              onClick={wrap(async () => {
                if (confirm('¿Rechazar y eliminar esta reseña?')) await adminDeleteReview(r.id);
              }, onError, reload)}
            >
              <XCircle size={14} /> Rechazar
            </button>
          </div>
        </article>
      ))}
    </div>
  );
}

/* ---------------- Reportes ---------------- */

function ReportsTab({ onError }: { onError: (m: string | null) => void }) {
  const { rows: reports, err, reload } = useAdminData<Report[]>(adminListReports);

  return (
    <div className="space-y-3">
      <AvisoError mensaje={err} operador />
      {reports === null && !err && <div className="empty-state">Cargando…</div>}
      {reports?.length === 0 && (
        <div className="empty-state"><Flag size={24} className="mx-auto mb-2 opacity-50" />No hay reportes.</div>
      )}
      {reports?.map((r) => (
        <article key={r.id} className="panel !p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-bold text-azul">Reporte de negocio{r.business_id ? '' : ' (sin negocio)'}</p>
            <span className={`badge ${r.status === 'resolved' ? 'badge-green' : r.status === 'open' ? 'badge-red' : 'badge-gold'}`}>
              {r.status}
            </span>
          </div>
          {r.business_id && (
            <p className="mt-1 text-sm text-tinta/80">
              Negocio: <Link href={`/negocio/${r.business_id}`} className="text-link">ver ficha</Link>
            </p>
          )}
          <p className="text-xs text-tinta/50">{new Date(r.created_at).toLocaleString('es-ES')}</p>
          {r.status !== 'resolved' && r.status !== 'dismissed' && (
            <div className="mt-2 flex gap-2">
              <button className="button-ghost !text-xs !py-1 !px-2.5" onClick={wrap(() => adminSetReportStatus(r.id, 'reviewing'), onError, reload)}>
                En revisión
              </button>
              <button className="button-primary !text-xs !py-1 !px-2.5" onClick={wrap(() => adminSetReportStatus(r.id, 'resolved'), onError, reload)}>
                Resolver
              </button>
              <button className="button-ghost !text-xs !py-1 !px-2.5" onClick={wrap(() => adminSetReportStatus(r.id, 'dismissed'), onError, reload)}>
                Descartar
              </button>
            </div>
          )}
        </article>
      ))}
    </div>
  );
}

/* ---------------- Mensajes ---------------- */

function MessagesTab({ onError }: { onError: (m: string | null) => void }) {
  const { rows: messages, err, reload } = useAdminData<ContactMessage[]>(adminListContactMessages);

  return (
    <div className="space-y-3">
      <AvisoError mensaje={err} operador />
      {messages === null && !err && <div className="empty-state">Cargando…</div>}
      {messages?.length === 0 && (
        <div className="empty-state"><Inbox size={24} className="mx-auto mb-2 opacity-50" />No hay mensajes.</div>
      )}
      {messages?.map((m) => (
        <article key={m.id} className="panel !p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-bold text-azul">{m.subject}</p>
            <span className={`badge ${m.status === 'resolved' ? 'badge-green' : m.status === 'open' ? 'badge-red' : 'badge-gold'}`}>
              {m.status}
            </span>
          </div>
          <p className="text-xs text-tinta/55">{m.name} · {m.email} · {new Date(m.created_at).toLocaleString('es-ES')}</p>
          <p className="mt-1.5 text-sm text-tinta/80">{m.message}</p>
          {m.status === 'open' && (
            <div className="mt-2 flex gap-2">
              <button className="button-ghost !text-xs !py-1 !px-2.5" onClick={wrap(() => adminSetContactMessageStatus(m.id, 'reviewing'), onError, reload)}>
                En revisión
              </button>
              <button className="button-primary !text-xs !py-1 !px-2.5" onClick={wrap(() => adminSetContactMessageStatus(m.id, 'resolved'), onError, reload)}>
                Resolver
              </button>
            </div>
          )}
        </article>
      ))}
    </div>
  );
}

/* ---------------- Partners B2B ---------------- */

const PARTNER_ESTADO: Record<PartnerStatus, { label: string; badge: string }> = {
  new: { label: 'Nueva', badge: 'badge-gold' },
  contacted: { label: 'Contactada', badge: 'badge-blue' },
  active: { label: 'Activa', badge: 'badge-green' },
};

/** Solicitudes de agencias y tour operadores recibidas desde /operadores. */
function PartnersTab({ onError }: { onError: (m: string | null) => void }) {
  const { rows: partners, err, reload } = useAdminData<Partner[]>(listarPartners);

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <button className="button-ghost" onClick={reload}><RefreshCw size={14} /> Actualizar</button>
      </div>
      <AvisoError mensaje={err} operador />
      {partners === null && !err && <div className="empty-state">Cargando…</div>}
      {partners?.length === 0 && (
        <div className="empty-state">
          <Building2 size={24} className="mx-auto mb-2 opacity-50" />
          No hay solicitudes de agencias todavía.
        </div>
      )}
      {partners?.map((p) => {
        const estado = PARTNER_ESTADO[p.status] ?? PARTNER_ESTADO.new;
        return (
          <article key={p.id} className="panel !p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-extrabold text-azul">{p.company_name}</h2>
                <p className="text-xs text-tinta/55">
                  {new Date(p.created_at).toLocaleString('es-ES')} · {p.country}
                </p>
              </div>
              <span className={`badge ${estado.badge}`}>{estado.label}</span>
            </div>
            <div className="mt-2 grid gap-1 text-sm text-tinta/80 sm:grid-cols-2">
              <p>Contacto: <strong>{p.contact_name}</strong></p>
              <p>
                Email:{' '}
                <a className="text-link" href={`mailto:${p.email}`}>{p.email}</a>
              </p>
              <p>País: <strong>{p.country}</strong></p>
              <p>
                Sitio web:{' '}
                {p.website ? (
                  <a className="text-link" href={p.website} target="_blank" rel="noopener noreferrer">
                    {p.website}
                  </a>
                ) : (
                  <strong>—</strong>
                )}
              </p>
              <p>Volumen anual: <strong>{p.annual_volume || '—'}</strong></p>
            </div>
            <p className="mt-2 whitespace-pre-line text-sm text-tinta/80">{p.message || 'Sin mensaje.'}</p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <label className="field-label !mb-0" htmlFor={`partner-estado-${p.id}`}>Estado</label>
              <select
                id={`partner-estado-${p.id}`}
                className="field-input !w-auto !py-1.5 text-sm"
                value={p.status}
                onChange={async (e) => {
                  onError(null);
                  try {
                    await actualizarEstadoPartner(p.id, e.target.value as PartnerStatus);
                    reload();
                  } catch (error) {
                    onError(error instanceof Error ? error.message : 'No se pudo cambiar el estado');
                  }
                }}
              >
                <option value="new">Nueva</option>
                <option value="contacted">Contactada</option>
                <option value="active">Activa</option>
              </select>
            </div>
          </article>
        );
      })}
    </div>
  );
}
