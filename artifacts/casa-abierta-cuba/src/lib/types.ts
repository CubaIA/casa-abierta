export type Role = 'traveler' | 'provider' | 'admin';
export type AccountStatus = 'active' | 'suspended';
export type BusinessStatus = 'pending' | 'approved' | 'rejected' | 'suspended';
export type RequestStatus = 'new' | 'reviewing' | 'accepted' | 'completed' | 'cancelled';
export type ReportStatus = 'open' | 'reviewing' | 'resolved' | 'dismissed';
export type ContactStatus = 'open' | 'reviewing' | 'resolved' | 'dismissed';

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  phone: string | null;
  role: Role;
  account_status: AccountStatus;
  country: string | null;
  user_country_id?: string | null;
  currency?: string | null;
  preferred_language: string | null;
  trip_style: string | null;
  budget_band: string | null;
  /** Dirección Storage pública del avatar (bucket `avatars`). */
  avatar_url?: string | null;
  created_at: string;
}

export interface Business {
  id: string;
  owner_id?: string;
  name: string;
  title?: string;
  host_name: string;
  description: string;
  host_story: string;
  service_type: string;
  category: string;
  tourism_category: string;
  province: string;
  municipality: string;
  country_id?: string | null;
  city_id?: string | null;
  price_currency?: string | null;
  price_amount?: number | null;
  /** Unidad del precio: 'noche', 'persona', 'total', 'hora' o 'casa_completa'. */
  price_unit?: string | null;
  images?: unknown;
  amenities?: unknown;
  tags?: unknown;
  languages: string[];
  experience_details: string;
  recommended_for: string[];
  lgbt_friendly: boolean;
  /** Enlaces privados del partner: solo se muestran tras enviar una solicitud. */
  partner_links?: string | null;
  /** Negocios destacados: se muestran primero y con sello Premium. */
  featured?: boolean | null;
  verified?: boolean;
  /** Declaración privada del anfitrión (licencia / MINTUR). No se publica. */
  license_number?: string | null;
  /** Documentación legal revisada y validada por el administrador. */
  legal_validated?: boolean;
  /** Notas privadas de auditoría legal: solo las lee el administrador. */
  admin_legal_notes?: string | null;
  /** Credenciales MINTUR privadas según la actividad (solo el administrador). */
  formatur_credential?: string | null;
  transport_license?: string | null;
  agency_registry?: string | null;
  sustainability_badge?: string | null;
  is_experience?: boolean;
  status: BusinessStatus;
  created_at: string;
  slug?: string;
  schedule?: string | null;
  capacity?: number | null;
  /** Comodidades del alojamiento (columnas de `businesses`). */
  beds_count?: number | null;
  has_ac?: boolean | null;
  has_private_bath?: boolean | null;
  has_pool?: boolean | null;
  textos_adicionales?: string | null;
  descuentos?: string | null;
  pourquoi_traveler?: string | null;
  /** Contacto del negocio: la BD puede llamarlo whatsapp, phone o teléfono. */
  whatsapp?: string | null;
  phone?: string | null;
  telefono?: string | null;
  /** Promedio de reseñas, cuando la fuente lo expone (opcional). */
  rating?: number | null;
  review_count?: number | null;
  /** Clics de contacto acumulados en la ficha (contador del negocio). */
  contacts_generated?: number | null;
  // Campos calculados por el mapeador (no vienen de la BD directamente).
  photos?: string[];
}

export interface BusinessRow {
  id: string;
  business_id?: string;
  requester_id?: string;
  message: string;
  status: RequestStatus;
  service_requested: string;
  created_at: string;
  /** Solo presente en el almacén demo; en Supabase requiere RPC admin. */
  contact_email?: string;
  business?: { name: string; province: string } | null;
}

export interface Review {
  id: string;
  /** Nulo en las reseñas libres de la ficha pública (migración 014). */
  request_id?: string | null;
  business_id: string;
  /** Columna real de la BD en producción (antes author_id). */
  reviewer_id?: string | null;
  /** Autor de las reseñas escritas desde la ficha pública. */
  user_id?: string | null;
  /** Nombre escrito a mano en la reseña anónima (migración 015). */
  author_name?: string | null;
  /** `pending` hasta que el equipo la aprueba; la ficha solo lee `approved`. */
  status?: 'pending' | 'approved';
  rating: number;
  comment: string;
  created_at: string;
}

export interface Report {
  id: string;
  reporter_id: string;
  /** En la BD en producción el reporte apunta a un negocio (no hay target_type/target_id). */
  business_id: string | null;
  status: ReportStatus;
  created_at: string;
  resolved_at: string | null;
}

export interface ContactLead {
  business_id: string;
  created_at: string;
}

/** Estado de una solicitud de reserva (lead de la ficha pública). */
export type LeadStatus = 'pending' | 'contacted' | 'booked';

export interface Lead {
  id: string;
  business_id: string;
  /** Anfitrión destinatario (`businesses.owner_id`). */
  host_id: string | null;
  /** Nombre, correo y teléfono del viajero (columnas reales de `leads`). */
  tourist_name: string;
  tourist_email: string;
  tourist_phone: string;
  /** Fechas en formato ISO corto (YYYY-MM-DD). */
  check_in: string | null;
  check_out: string | null;
  guests: number | null;
  budget: string | null;
  message: string | null;
  /** Origen de la visita (UTM o referrer). Null si la columna no existe o no hay dato. */
  source?: string | null;
  /** Confirmación del viajero: fecha, nombres y llegada (columnas de `leads`). */
  confirmed_at?: string | null;
  confirmed_names?: string | null;
  arrival_info?: string | null;
  /** Autorización del administrador para ver datos del viajero (null = no autorizada). */
  host_authorized_at?: string | null;
  /** Enlace público para que el anfitrión responda disponibilidad. */
  host_token?: string | null;
  /** Respuesta del anfitrión: 'yes', 'no' o null si aún no respondió. */
  host_response?: 'yes' | 'no' | null;
  /** Fecha de la respuesta del anfitrión. */
  host_responded_at?: string | null;
  status: LeadStatus;
  /** Negocio de la solicitud cuando la consulta lo trae con `businesses(...)`.
   *  `host_name` y `phone` se leen solo en el panel de administración. */
  business?: {
    title?: string | null;
    name?: string | null;
    host_name?: string | null;
    phone?: string | null;
  } | null;
  created_at: string;
}

export interface ChatMessage {
  id: string;
  lead_id: string;
  sender_type: 'tourist' | 'host';
  content: string;
  created_at: string;
}

export interface ContactMessage {
  id: string;
  /** Columnas reales de la BD en producción (antes sender_id/inquiry_type). */
  name: string;
  email: string;
  subject: string;
  message: string;
  status: ContactStatus;
  created_at: string;
}

export interface Category {
  key: string;
  label: string;
  active: boolean;
}

export interface SubmitBusinessInput {
  name: string;
  host_name: string;
  description: string;
  host_story: string;
  service_type: string;
  tourism_category: string;
  province: string;
  municipality: string;
  photos: string[];
  languages: string[];
  experience_details: string;
  recommended_for: string[];
  lgbt_friendly: boolean;
  phone: string;
  email: string;
  /** Precio por noche (alojamiento u otros servicios). */
  price_amount?: number | null;
  price_currency?: string;
  /** Licencia o documentación legal declarada bajo juramento (Ley 149 de 2022). */
  license_number: string;
}
