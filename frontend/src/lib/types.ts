export interface User {
  id: string;
  username: string;
  email: string;
  display_name: string;
  is_staff: boolean;
  memberships: {
    museum_id: string;
    museum: string;
    museum_slug: string;
    role: MuseumRole;
  }[];
}

export type MuseumRole =
  | "OWNER"
  | "ADMIN"
  | "EDITOR"
  | "CURATOR"
  | "TICKETING"
  | "VIEWER";

export interface Museum {
  id: string;
  name: string;
  legal_name: string;
  slug: string;
  short_description: string;
  description: string;
  logo_url: string | null;
  banner_url: string | null;
  city: string;
  country: string;
  address: string;
  latitude: string | null;
  longitude: string | null;
  phone: string;
  email: string;
  website: string;
  default_language: string;
  status: "PENDING" | "ACTIVE" | "SUSPENDED" | "BLOCKED" | "CLOSED";
  verification_status: "UNVERIFIED" | "PENDING" | "VERIFIED" | "REJECTED";
  role: MuseumRole;
  permissions: string[];
  stats: {
    buildings: number;
    floors: number;
  };
  created_at: string;
  updated_at: string;
}

export interface MuseumMember {
  id: string;
  user: string;
  user_name: string;
  email: string;
  role: MuseumRole;
  role_label: string;
  permissions: string[];
  is_owner: boolean;
  is_active: boolean;
  created_at: string;
}

export interface MuseumInvitation {
  id: string;
  email: string;
  role: MuseumRole;
  role_label: string;
  status: "PENDING" | "ACCEPTED" | "EXPIRED" | "REVOKED";
  expired: boolean;
  expires_at: string;
  accepted_at: string | null;
  revoked_at: string | null;
  invited_by: string | null;
  invited_by_name: string | null;
  created_at: string;
  email_sent?: boolean;
  accept_url?: string;
}

export interface MuseumRoleSummary {
  code: MuseumRole;
  label: string;
  is_owner_role: boolean;
  editable: boolean;
  default_permissions: string[];
  permissions: string[];
  overrides: Record<string, boolean>;
}

export interface MuseumRolesResponse {
  roles: MuseumRoleSummary[];
  permission_groups: Record<string, Record<string, string>>;
  can_manage: boolean;
}

export interface PublicInvitation {
  museum_name: string;
  museum_slug: string;
  email: string;
  role: MuseumRole;
  role_label: string;
  status: "PENDING" | "ACCEPTED" | "EXPIRED" | "REVOKED";
  expires_at: string;
  existing_user: boolean;
  valid: boolean;
}

export interface MuseumOverview {
  museum: Museum;
  counts: {
    buildings: number;
    floors: number;
  };
  next_steps: {
    key: string;
    label: string;
    description: string;
    done: boolean;
  }[];
}

export interface Paginated<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export interface MuseumPayload {
  name: string;
  legal_name?: string;
  short_description?: string;
  description?: string;
  city?: string;
  country?: string;
  address?: string;
  phone?: string;
  email?: string;
  website?: string;
  default_language?: string;
}

export interface Collection {
  id: string;
  museum: string;
  name: string;
  slug: string;
  description: string;
  sort_order: number;
  artworks_count: number;
  created_at: string;
}

export type ArtworkStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED";

export type ArtworkMediaKind = "IMAGE" | "PANORAMA" | "AUDIO" | "VIDEO" | "DOCUMENT" | "MODEL3D";

export interface ArtworkMedia {
  id: string;
  file_url: string;
  kind: ArtworkMediaKind;
  title: string;
  alt_text: string;
  caption: string;
  mime: string;
  size: number;
  sort_order: number;
  is_cover: boolean;
  embedding_ready: boolean;
  provider: string;
  model_version: string;
  embedding_error: string;
  indexed_at: string | null;
  created_at: string;
}

export type ContentBlock =
  | { id: string; type: "text"; text: string }
  | { id: string; type: "media"; media_id: string; caption?: string };

export interface Artwork {
  id: string;
  museum: string;
  collection_id: string | null;
  collection_name: string | null;
  title: string;
  slug: string;
  inventory_number: string;
  short_description: string;
  description: string;
  history: string;
  origin: string;
  period: string;
  creator: string;
  materials: string;
  dimensions: string;
  status: ArtworkStatus;
  is_featured: boolean;
  content_blocks: ContentBlock[];
  media: ArtworkMedia[];
  cover_url: string | null;
  visit_count: number;
  created_at: string;
  updated_at: string;
}

export interface ArtworkAnalytics {
  total_views: number;
  total_scans: number;
  total_media_opens: number;
  unique_views: number;
  unique_visitors: number;
  views_30d: number;
  scans_30d: number;
  media_30d: number;
  average_per_day: number;
  average_confidence: number;
  average_scan_ms: number;
  max_scan_ms: number;
  exact_rate: number;
  scan_to_view_rate: number;
  by_day: { date: string; count: number; views: number; scans: number; media: number }[];
  sources: { source: string; count: number }[];
  recent_events: {
    event: "VIEW" | "SCAN" | "MEDIA";
    source: string;
    visual_score: number | null;
    match_type: string;
    created_at: string;
    metadata: Record<string, unknown>;
  }[];
  last_event_at: string | null;
}

export interface ArtworkVisualSearchResult {
  artwork: Artwork;
  visual_score: number;
  match_type: "exact" | "similar";
  reference_image_url: string | null;
}

export interface ArtworkVisualSearchResponse {
  count: number;
  exact: boolean;
  ambiguous?: boolean;
  candidate_count?: number;
  results: ArtworkVisualSearchResult[];
  took_ms: number;
  provider: string;
  model_version: string;
  threshold: number;
}


export interface PublicMuseum {
  id: string;
  name: string;
  slug: string;
  short_description: string;
  description: string;
  city: string;
  country: string;
  logo_url: string | null;
  banner_url: string | null;
  default_language: string;
}

export interface AccessPolicy {
  free_access_enabled: boolean;
  appointment_enabled: boolean;
  ticketing_enabled: boolean;
  activities_enabled: boolean;
  group_requests_enabled: boolean;
  events_enabled: boolean;
  appointment_requires_approval: boolean;
  group_requests_require_approval: boolean;
  hold_capacity_on_pending_request: boolean;
  max_advance_booking_days: number;
  default_visit_duration_minutes: number;
  public_message: string;
  updated_at: string;
}

export interface OpeningHours {
  id: string;
  museum: string;
  weekday: number;
  weekday_label: string;
  opens_at: string | null;
  closes_at: string | null;
  is_closed: boolean;
}

export interface TicketType {
  id: string;
  museum: string;
  category: string;
  category_name: string;
  code: string;
  name: string;
  description: string;
  base_price: string;
  currency: string;
  tax_rate: string;
  is_active: boolean;
  activity: string | null;
  activity_session: string | null;
  requires_named_holder: boolean;
  max_per_booking: number;
  sort_order: number;
}

export interface TicketCategory {
  id: string;
  museum: string;
  code: string;
  name: string;
  description: string;
  age_min: number | null;
  age_max: number | null;
  is_default: boolean;
  is_active: boolean;
}

export interface ActivitySession {
  id: string;
  activity: string;
  activity_title: string;
  start_at: string;
  end_at: string;
  capacity: number;
  booked_count: number;
  remaining: number;
  guide: string | null;
  guide_name: string | null;
  languages: string[];
  meeting_point: string;
  price: string;
  registration_deadline: string | null;
  status: string;
}

export interface Activity {
  id: string;
  museum: string;
  kind: string;
  title: string;
  slug: string;
  description: string;
  program: string;
  meeting_point: string;
  duration_minutes: number;
  languages: string[];
  conditions: string;
  cancellation_policy: string;
  booking_deadline_days: number;
  min_participants: number;
  max_participants: number;
  cover_url: string | null;
  is_published: boolean;
  published_at: string | null;
  sessions: ActivitySession[];
  created_at: string;
  updated_at: string;
}

export interface AdmissionSlot {
  id: string;
  museum: string;
  date: string;
  start_time: string;
  end_time: string;
  capacity: number;
  booked_count: number;
  remaining: number;
  is_active: boolean;
}

export interface PublicBookingInfo {
  museum: PublicMuseum & {
    address: string;
    phone: string;
    email: string;
    website: string;
  };
  access_policy: AccessPolicy;
  opening_hours: OpeningHours[];
  special_opening_hours: {
    id: string;
    date: string;
    opens_at: string | null;
    closes_at: string | null;
    is_closed: boolean;
    note: string;
  }[];
  ticket_types: TicketType[];
  activities: Activity[];
}

export interface VisitRequest {
  id: string;
  reference: string;
  museum: string;
  museum_name: string;
  kind: string;
  status: string;
  organization: string;
  contact_name: string;
  email: string;
  phone: string;
  participants_count: number;
  chaperones_count: number;
  preferred_date: string;
  preferred_start_time: string | null;
  preferred_end_time: string | null;
  language: string;
  age_range: string;
  objective: string;
  special_needs: string;
  message: string;
  decision_note: string;
  quoted_amount: string | null;
  deposit_required: boolean;
  deposit_amount: string | null;
  date_options: { id: string; date: string; start_time: string | null; end_time: string | null; priority: number }[];
  status_history: { id: string; from_status: string; to_status: string; by_name: string | null; note: string; created_at: string }[];
  created_at: string;
  updated_at: string;
}

export interface Ticket {
  id: string;
  code: string;
  qr_payload: string;
  qr_svg: string;
  status: string;
  valid_from: string | null;
  valid_until: string | null;
  used_at: string | null;
  slot_label: string;
  ticket_type_name: string | null;
}

export interface BookingItem {
  id: string;
  item_type: string;
  ticket_type: string | null;
  ticket_type_name: string | null;
  activity_session: string | null;
  label: string;
  quantity: number;
  unit_price: string;
  total: string;
  tickets: Ticket[];
}

export interface Booking {
  id: string;
  reference: string;
  museum: string;
  museum_name: string;
  mode: string;
  status: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  language: string;
  source: string;
  activity_title: string | null;
  slot_label: string;
  currency: string;
  subtotal: string;
  total: string;
  amount_paid: string;
  amount_due: string;
  items: BookingItem[];
  payments: { id: string; amount: string; status: string; provider: string; paid_at: string | null }[];
  status_history: { id: string; from_status: string; to_status: string; by_name: string | null; note: string; created_at: string }[];
  tickets_count: number;
  can_edit: boolean;
  can_delete: boolean;
  confirmed_at: string | null;
  cancelled_at: string | null;
  cancellation_reason: string;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface PublicBooking {
  reference: string;
  mode: string;
  status: string;
  customer_name: string;
  customer_email: string;
  language: string;
  activity_title: string | null;
  slot_label: string;
  currency: string;
  subtotal: string;
  total: string;
  amount_paid: string;
  amount_due: string;
  items: BookingItem[];
  confirmed_at: string | null;
  created_at: string;
}

export interface BookingDashboard {
  bookings_today: number;
  visitors_expected_today: number;
  pending_requests: number;
  tickets_sold: number;
  revenue: string;
  upcoming_activities: ActivitySession[];
}
