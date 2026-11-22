import type {
  AccessPolicy,
  Activity,
  ActivitySession,
  AdmissionSlot,
  Artwork,
  ArtworkAnalytics,
  ArtworkMedia,
  ArtworkVisualSearchResponse,
  Booking,
  BookingDashboard,
  Collection,
  OpeningHours,
  PublicBooking,
  PublicBookingInfo,
  PublicMuseum,
  Museum,
  MuseumInvitation,
  MuseumMember,
  MuseumOverview,
  MuseumPayload,
  MuseumRolesResponse,
  Paginated,
  PublicInvitation,
  TicketCategory,
  TicketType,
  User,
  VisitRequest,
} from "./types";
import { getLocale } from "./i18n";
import type {
  CMSDashboard,
  CMSPage,
  CMSPageListItem,
  CMSAsset,
  CMSBlock,
  CMSFolder,
  CMSMenu,
  CMSMenuItem,
  CMSPagePayload,
  CMSPageSavePayload,
  CMSPageVersion,
  CMSRedirect,
  CMSRoute,
  CMSSite,
  CMSTemplate,
} from "./cms-types";

const API = "/api/v1";
const ACCESS_KEY = "tariku.access";
const REFRESH_KEY = "tariku.refresh";
const USER_KEY = "tariku.user";

export class ApiError extends Error {
  status: number;
  data: unknown;

  constructor(status: number, message: string, data?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.data = data;
  }
}

export const tokens = {
  get access() {
    return localStorage.getItem(ACCESS_KEY);
  },
  get refresh() {
    return localStorage.getItem(REFRESH_KEY);
  },
  set(access: string, refresh?: string) {
    localStorage.setItem(ACCESS_KEY, access);
    if (refresh) localStorage.setItem(REFRESH_KEY, refresh);
  },
  clear() {
    localStorage.removeItem(ACCESS_KEY);
    localStorage.removeItem(REFRESH_KEY);
    localStorage.removeItem(USER_KEY);
  },
};

export const cachedUser = (): User | null => {
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as User;
  } catch {
    return null;
  }
};

export const storeUser = (user: User | null) => {
  if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
  else localStorage.removeItem(USER_KEY);
};

async function refreshAccess(): Promise<boolean> {
  const refresh = tokens.refresh;
  if (!refresh) return false;
  const response = await fetch(`${API}/auth/token/refresh/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refresh }),
  });
  if (!response.ok) {
    tokens.clear();
    return false;
  }
  const data = (await response.json()) as { access: string };
  tokens.set(data.access);
  return true;
}

function errorMessage(data: unknown): string {
  if (!data || typeof data !== "object") return "Une erreur est survenue.";
  const record = data as Record<string, unknown>;
  if (typeof record.detail === "string") return record.detail;
  const first = Object.values(record)[0];
  if (Array.isArray(first) && typeof first[0] === "string") return first[0];
  if (typeof first === "string") return first;
  return "Vérifiez les informations saisies.";
}

async function request<T>(
  path: string,
  options: RequestInit & { auth?: boolean; retry?: boolean } = {},
): Promise<T> {
  const { auth = true, retry = true, ...init } = options;
  const headers = new Headers(init.headers);
  if (!headers.has("Accept-Language")) headers.set("Accept-Language", getLocale());
  if (!(init.body instanceof FormData) && init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (auth && tokens.access) headers.set("Authorization", `Bearer ${tokens.access}`);

  const response = await fetch(`${API}${path}`, { ...init, headers });
  if (response.status === 401 && auth && retry && (await refreshAccess())) {
    return request<T>(path, { ...options, retry: false });
  }
  if (response.status === 204) return undefined as T;
  const data = response.headers.get("content-type")?.includes("application/json")
    ? await response.json()
    : await response.text();
  if (!response.ok) throw new ApiError(response.status, errorMessage(data), data);
  return data as T;
}

export const api = {
  auth: {
    async login(username: string, password: string) {
      const data = await request<{ access: string; refresh: string; user: User }>(
        "/auth/token/",
        {
          method: "POST",
          body: JSON.stringify({ username, password }),
          auth: false,
        },
      );
      tokens.set(data.access, data.refresh);
      storeUser(data.user);
      return data.user;
    },
    async register(payload: {
      username: string;
      email: string;
      display_name: string;
      password: string;
      password_confirm: string;
    }) {
      return request<User>("/auth/register/", {
        method: "POST",
        body: JSON.stringify(payload),
        auth: false,
      });
    },
    me: () => request<User>("/auth/me/"),
    logout() {
      tokens.clear();
    },
  },
  public: {
    museum: (slug: string) =>
      request<PublicMuseum>(`/tariku/public/museums/${slug}/`, { auth: false }),
    museumArtworks: (slug: string, limit = 24) =>
      request<Artwork[]>(
        `/tariku/public/museums/${slug}/artworks/?limit=${limit}`,
        { auth: false },
      ),
    bookingInfo: (slug: string) =>
      request<PublicBookingInfo>(`/tariku/public/museums/${slug}/booking-info/`, {
        auth: false,
      }),
    invitation: (token: string) =>
      request<PublicInvitation>(`/tariku/public/invitations/${token}/`, {
        auth: false,
      }),
    acceptInvitation: (
      token: string,
      payload: { password?: string; display_name?: string } = {},
    ) =>
      request<{
        status: string;
        membership: MuseumMember;
        user: User;
        museum_id: string;
        museum_slug: string;
        role: string;
        access?: string;
        refresh?: string;
      }>(`/tariku/public/invitations/${token}/accept/`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    availability: (slug: string, date: string) =>
      request<AdmissionSlot[]>(
        `/tariku/public/museums/${slug}/availability/?date=${date}`,
        { auth: false },
      ),
    createVisitRequest: (slug: string, payload: Record<string, unknown>) =>
      request<{ status: string; reference: string; message: string }>(
        `/tariku/public/museums/${slug}/visit-requests/`,
        { method: "POST", body: JSON.stringify(payload), auth: false },
      ),
    createBooking: (
      slug: string,
      payload: Record<string, unknown>,
      idempotencyKey: string,
    ) =>
      request<{
        booking: PublicBooking;
        access_token: string;
        payment_required: boolean;
      }>(`/tariku/public/museums/${slug}/bookings/`, {
        method: "POST",
        body: JSON.stringify(payload),
        headers: { "Idempotency-Key": idempotencyKey },
        auth: false,
      }),
    bookingDetail: (reference: string, token: string) =>
      request<PublicBooking>(
        `/tariku/public/bookings/${reference}/?token=${encodeURIComponent(token)}`,
        { auth: false },
      ),
    cancelBooking: (reference: string, token: string, reason = "") =>
      request<{ status: string }>(`/tariku/public/bookings/${reference}/cancel/`, {
        method: "POST",
        body: JSON.stringify({ token, reason }),
        auth: false,
      }),
    trackArtwork: (
      museumSlug: string,
      artworkSlug: string,
      payload: {
        event: "VIEW" | "SCAN" | "MEDIA";
        source?: string;
        session_key?: string;
        visual_score?: number;
        match_type?: string;
        provider?: string;
        model_version?: string;
        duration_ms?: number;
        metadata?: Record<string, unknown>;
      },
    ) =>
      request<{ status: string; event: string }>(
        `/tariku/public/artworks/${museumSlug}/${artworkSlug}/view/`,
        {
          method: "POST",
          body: JSON.stringify(payload),
          auth: false,
        },
      ),
  },
  booking: {
    accessPolicy: (museum: string) =>
      request<AccessPolicy>(`/tariku/access-policy/?museum=${museum}`),
    updateAccessPolicy: (museum: string, payload: Partial<AccessPolicy>) =>
      request<AccessPolicy>(`/tariku/access-policy/?museum=${museum}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      }),
    openingHours: (museum: string) =>
      request<Paginated<OpeningHours>>(`/tariku/opening-hours/?museum=${museum}`),
    updateOpeningHours: (id: string, payload: Partial<OpeningHours>) =>
      request<OpeningHours>(`/tariku/opening-hours/${id}/`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    createOpeningHours: (payload: Record<string, unknown>) =>
      request<OpeningHours>("/tariku/opening-hours/", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    updateVisitRequest: (id: string, payload: Record<string, unknown>) =>
      request<VisitRequest>(`/tariku/visit-requests/${id}/`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    deleteVisitRequest: (id: string) =>
      request<void>(`/tariku/visit-requests/${id}/`, { method: "DELETE" }),
    visitRequests: (museum: string) =>
      request<Paginated<VisitRequest>>(
        `/tariku/visit-requests/?museum=${museum}&page_size=100`,
      ),
    approveVisitRequest: (id: string, note = "") =>
      request<VisitRequest>(`/tariku/visit-requests/${id}/approve/`, {
        method: "POST",
        body: JSON.stringify({ note }),
      }),
    rejectVisitRequest: (id: string, note = "") =>
      request<VisitRequest>(`/tariku/visit-requests/${id}/reject/`, {
        method: "POST",
        body: JSON.stringify({ note }),
      }),
    convertVisitRequest: (id: string) =>
      request<Booking>(`/tariku/visit-requests/${id}/convert-to-booking/`, {
        method: "POST",
        body: JSON.stringify({}),
      }),
    activities: (museum: string) =>
      request<Paginated<Activity>>(
        `/tariku/activities/?museum=${museum}&page_size=100`,
      ),
    createActivity: (museum: string, payload: Record<string, unknown>) =>
      request<Activity>(`/tariku/activities/?museum=${museum}`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    updateActivity: (id: string, payload: Record<string, unknown>) =>
      request<Activity>(`/tariku/activities/${id}/`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    publishActivity: (id: string) =>
      request<Activity>(`/tariku/activities/${id}/publish/`, {
        method: "POST",
        body: JSON.stringify({}),
      }),
    createActivitySession: (museum: string, payload: Record<string, unknown>) =>
      request<ActivitySession>(`/tariku/activity-sessions/?museum=${museum}`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    updateActivitySession: (id: string, payload: Record<string, unknown>) =>
      request<ActivitySession>(`/tariku/activity-sessions/${id}/`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    deleteActivitySession: (id: string) =>
      request<void>(`/tariku/activity-sessions/${id}/`, { method: "DELETE" }),
    deleteActivity: (id: string) =>
      request<void>(`/tariku/activities/${id}/`, { method: "DELETE" }),
    ticketCategories: (museum: string) =>
      request<Paginated<TicketCategory>>(
        `/tariku/ticket-categories/?museum=${museum}&page_size=100`,
      ),
    createTicketCategory: (museum: string, payload: Record<string, unknown>) =>
      request<TicketCategory>(`/tariku/ticket-categories/?museum=${museum}`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    updateTicketCategory: (id: string, payload: Record<string, unknown>) =>
      request<TicketCategory>(`/tariku/ticket-categories/${id}/`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    deleteTicketCategory: (id: string) =>
      request<void>(`/tariku/ticket-categories/${id}/`, { method: "DELETE" }),
    ticketTypes: (museum: string) =>
      request<Paginated<TicketType>>(
        `/tariku/ticket-types/?museum=${museum}&page_size=100`,
      ),
    createTicketType: (museum: string, payload: Record<string, unknown>) =>
      request<TicketType>(`/tariku/ticket-types/?museum=${museum}`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    updateTicketType: (id: string, payload: Record<string, unknown>) =>
      request<TicketType>(`/tariku/ticket-types/${id}/`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    deleteTicketType: (id: string) =>
      request<void>(`/tariku/ticket-types/${id}/`, { method: "DELETE" }),
    bookings: (museum: string, status = "") =>
      request<Paginated<Booking>>(
        `/tariku/bookings/?museum=${museum}&page_size=100${
          status ? `&status=${status}` : ""
        }`,
      ),
    updateBooking: (id: string, payload: Record<string, unknown>) =>
      request<Booking>(`/tariku/bookings/${id}/`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    deleteBooking: (id: string) =>
      request<void>(`/tariku/bookings/${id}/`, { method: "DELETE" }),
    markPaid: (id: string) =>
      request<Booking>(`/tariku/bookings/${id}/mark-paid/`, {
        method: "POST",
        body: JSON.stringify({}),
      }),
    cancel: (id: string, reason = "") =>
      request<Booking>(`/tariku/bookings/${id}/cancel/`, {
        method: "POST",
        body: JSON.stringify({ reason }),
      }),
    checkIn: (museum: string, code: string) =>
      request<{ status: string; ticket_code: string; booking_reference: string }>(
        "/tariku/check-in/validate/",
        {
          method: "POST",
          body: JSON.stringify({ museum, code }),
        },
      ),
    dashboard: (museum: string) =>
      request<BookingDashboard>(`/tariku/booking-dashboard/?museum=${museum}`),
  },
  collections: {
    list: (museum: string) =>
      request<Paginated<Collection>>(`/tariku/collections/?museum=${museum}&page_size=100`),
    create: (payload: { museum_id: string; name: string; description?: string }) =>
      request<Collection>("/tariku/collections/", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    update: (id: string, payload: { name?: string; description?: string }) =>
      request<Collection>(`/tariku/collections/${id}/`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    remove: (id: string) =>
      request<void>(`/tariku/collections/${id}/`, { method: "DELETE" }),
  },
  artworks: {
    list: (
      museum: string,
      filters: { search?: string; collection?: string; status?: string } = {},
    ) => {
      const params = new URLSearchParams({ museum, page_size: "100" });
      if (filters.search) params.set("search", filters.search);
      if (filters.collection) params.set("collection", filters.collection);
      if (filters.status) params.set("status", filters.status);
      return request<Paginated<Artwork>>(`/tariku/artworks/?${params.toString()}`);
    },
    get: (id: string) => request<Artwork>(`/tariku/artworks/${id}/`),
    create: (payload: Partial<Artwork> & { museum_id: string; title: string }) =>
      request<Artwork>("/tariku/artworks/", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    update: (id: string, payload: Partial<Artwork>) =>
      request<Artwork>(`/tariku/artworks/${id}/`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    remove: (id: string) =>
      request<void>(`/tariku/artworks/${id}/`, { method: "DELETE" }),
    uploadMedia: (
      id: string,
      file: File,
      meta: {
        alt_text?: string;
        caption?: string;
        title?: string;
        is_cover?: boolean;
        kind?: string;
      } = {},
    ) => {
      const form = new FormData();
      form.append("file", file);
      if (meta.title) form.append("title", meta.title);
      if (meta.alt_text) form.append("alt_text", meta.alt_text);
      if (meta.caption) form.append("caption", meta.caption);
      if (meta.kind) form.append("kind", meta.kind);
      if (meta.is_cover) form.append("is_cover", "true");
      return request<ArtworkMedia>(`/tariku/artworks/${id}/media/`, {
        method: "POST",
        body: form,
      });
    },
    updateMedia: (
      id: string,
      mediaId: string,
      payload: {
        alt_text?: string;
        caption?: string;
        title?: string;
        sort_order?: number;
        is_cover?: boolean;
      },
    ) =>
      request<ArtworkMedia>(`/tariku/artworks/${id}/media/${mediaId}/`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    removeMedia: (id: string, mediaId: string) =>
      request<void>(`/tariku/artworks/${id}/media/${mediaId}/`, { method: "DELETE" }),
    reorderMedia: (id: string, mediaIds: string[]) =>
      request<ArtworkMedia[]>(`/tariku/artworks/${id}/media/reorder/`, {
        method: "POST",
        body: JSON.stringify({ media_ids: mediaIds }),
      }),
    indexVisual: (id: string) =>
      request<{ indexed: number; failed: number; media: ArtworkMedia[] }>(
        `/tariku/artworks/${id}/index-visual/`,
        { method: "POST", body: JSON.stringify({}) },
      ),
    analytics: (id: string) =>
      request<ArtworkAnalytics>(`/tariku/artworks/${id}/analytics/`),
    visualSearch: (
      museumSlug: string,
      image: File,
      filters: {
        collection?: string;
        limit?: number;
        source?: string;
        sessionKey?: string;
      } = {},
    ) => {
      const form = new FormData();
      form.append("museum_slug", museumSlug);
      form.append("image", image);
      if (filters.collection) form.append("collection", filters.collection);
      if (filters.limit) form.append("limit", String(filters.limit));
      if (filters.source) form.append("source", filters.source);
      if (filters.sessionKey) form.append("session_key", filters.sessionKey);
      return request<ArtworkVisualSearchResponse>("/tariku/public/artworks/visual-search/", {
        method: "POST",
        body: form,
        auth: false,
      });
    },

  },
  museums: {
    list: () => request<Paginated<Museum>>("/tariku/museums/?page_size=100"),
    get: (id: string) => request<Museum>(`/tariku/museums/${id}/`),
    create: (payload: MuseumPayload) =>
      request<Museum>("/tariku/museums/", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    update: (id: string, payload: Partial<MuseumPayload>) =>
      request<Museum>(`/tariku/museums/${id}/`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    overview: (id: string) =>
      request<MuseumOverview>(`/tariku/museums/${id}/overview/`),
    members: (id: string) =>
      request<MuseumMember[]>(`/tariku/museums/${id}/members/`),
    updateMember: (id: string, memberId: string, role: string) =>
      request<MuseumMember>(`/tariku/museums/${id}/members/${memberId}/`, {
        method: "PATCH",
        body: JSON.stringify({ role }),
      }),
    removeMember: (id: string, memberId: string) =>
      request<void>(`/tariku/museums/${id}/members/${memberId}/`, {
        method: "DELETE",
      }),
    invitations: (id: string) =>
      request<MuseumInvitation[]>(`/tariku/museums/${id}/invitations/`),
    invite: (id: string, payload: { email: string; role: string }) =>
      request<MuseumInvitation>(`/tariku/museums/${id}/invitations/`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    resendInvitation: (id: string, invitationId: string) =>
      request<MuseumInvitation>(
        `/tariku/museums/${id}/invitations/${invitationId}/resend/`,
        { method: "POST", body: JSON.stringify({}) },
      ),
    revokeInvitation: (id: string, invitationId: string) =>
      request<MuseumInvitation>(
        `/tariku/museums/${id}/invitations/${invitationId}/revoke/`,
        { method: "POST", body: JSON.stringify({}) },
      ),
    roles: (id: string) =>
      request<MuseumRolesResponse>(`/tariku/museums/${id}/roles/`),
    updateRolePermissions: (id: string, role: string, permissions: string[]) =>
      request<MuseumRolesResponse["roles"][number]>(
        `/tariku/museums/${id}/roles/${role}/permissions/`,
        { method: "PUT", body: JSON.stringify({ permissions }) },
      ),
  },
  cms: {
    sites: () => request<Paginated<CMSSite>>("/tariku/cms/sites/?page_size=100"),
    dashboard: (siteId: string) =>
      request<CMSDashboard>(`/tariku/cms/sites/${siteId}/dashboard/`),
    pages: (
      siteId: string,
      filters: { search?: string; status?: string } = {},
    ) => {
      const params = new URLSearchParams({ site: siteId, page_size: "100" });
      if (filters.search) params.set("search", filters.search);
      if (filters.status) params.set("status", filters.status);
      return request<Paginated<CMSPageListItem>>(
        `/tariku/cms/pages/?${params.toString()}`,
      );
    },
    page: (id: string) => request<CMSPage>(`/tariku/cms/pages/${id}/`),
    createPage: (siteId: string, payload: CMSPagePayload) =>
      request<CMSPage>("/tariku/cms/pages/", {
        method: "POST",
        body: JSON.stringify({ ...payload, site_id: siteId }),
      }),
    updatePage: (id: string, payload: Partial<CMSPagePayload>) =>
      request<CMSPage>(`/tariku/cms/pages/${id}/`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    deletePage: (id: string) =>
      request<void>(`/tariku/cms/pages/${id}/`, { method: "DELETE" }),
    duplicatePage: (id: string) =>
      request<CMSPage>(`/tariku/cms/pages/${id}/duplicate/`, {
        method: "POST",
        body: JSON.stringify({}),
      }),
    publishPage: (id: string) =>
      request<{ page: CMSPage; version: CMSPageVersion }>(
        `/tariku/cms/pages/${id}/publish/`,
        { method: "POST", body: JSON.stringify({}) },
      ),
    unpublishPage: (id: string) =>
      request<CMSPage>(`/tariku/cms/pages/${id}/unpublish/`, {
        method: "POST",
        body: JSON.stringify({}),
      }),
    savePage: (id: string, payload: CMSPageSavePayload) =>
      request<{ page: CMSPage; version: CMSPageVersion }>(
        `/tariku/cms/pages/${id}/save/`,
        { method: "POST", body: JSON.stringify(payload) },
      ),
    autosavePage: (id: string, payload: CMSPageSavePayload) =>
      request<{ status: string; version: number; updated_at: string }>(
        `/tariku/cms/pages/${id}/autosave/`,
        { method: "POST", body: JSON.stringify(payload) },
      ),
    pageVersions: (id: string) =>
      request<CMSPageVersion[]>(`/tariku/cms/pages/${id}/versions/`),
    previewPage: (id: string) =>
      request<{ token: string; url: string; expires_in: number }>(
        `/tariku/cms/pages/${id}/preview-token/`,
      ),
    publicContext: () =>
      request<{ slug: string; name: string; public_url: string }>(
        "/tariku/cms/public-context/",
        { auth: false },
      ),
    assets: (siteId: string, kind?: string) => {
      const params = new URLSearchParams({ site: siteId, page_size: "100" });
      if (kind) params.set("kind", kind);
      return request<Paginated<CMSAsset>>(
        `/tariku/cms/assets/?${params.toString()}`,
      );
    },
    uploadAsset: (
      siteId: string,
      file: File,
      meta: { title?: string; alt?: string; description?: string } = {},
    ) => {
      const form = new FormData();
      form.append("site_id", siteId);
      form.append("file", file);
      if (meta.title) form.append("title", meta.title);
      if (meta.alt) form.append("alt", meta.alt);
      if (meta.description) form.append("description", meta.description);
      return request<CMSAsset>("/tariku/cms/assets/", {
        method: "POST",
        body: form,
      });
    },
    updateAsset: (id: string, payload: Record<string, unknown>) =>
      request<CMSAsset>(`/tariku/cms/assets/${id}/`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    deleteAsset: (id: string) =>
      request<void>(`/tariku/cms/assets/${id}/`, { method: "DELETE" }),
    folders: (siteId: string) =>
      request<Paginated<CMSFolder>>(
        `/tariku/cms/folders/?site=${siteId}&page_size=100`,
      ),
    createFolder: (siteId: string, payload: { name: string; parent?: string | null }) =>
      request<CMSFolder>("/tariku/cms/folders/", {
        method: "POST",
        body: JSON.stringify({ ...payload, site_id: siteId }),
      }),
    deleteFolder: (id: string) =>
      request<void>(`/tariku/cms/folders/${id}/`, { method: "DELETE" }),
    blocks: (siteId: string) =>
      request<Paginated<CMSBlock>>(
        `/tariku/cms/blocks/?site=${siteId}&page_size=100`,
      ),
    createBlock: (
      siteId: string,
      payload: {
        name: string;
        category: string;
        scope: "INDEPENDENT" | "GLOBAL";
        html?: string;
        css?: string;
        project_data?: Record<string, unknown>;
      },
    ) =>
      request<CMSBlock>("/tariku/cms/blocks/", {
        method: "POST",
        body: JSON.stringify({ ...payload, site_id: siteId }),
      }),
    updateBlock: (id: string, payload: Record<string, unknown>) =>
      request<CMSBlock>(`/tariku/cms/blocks/${id}/`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    deleteBlock: (id: string) =>
      request<void>(`/tariku/cms/blocks/${id}/`, { method: "DELETE" }),
    syncBlock: (id: string) =>
      request<{ status: string; version: number }>(
        `/tariku/cms/blocks/${id}/sync/`,
        { method: "POST", body: JSON.stringify({}) },
      ),
    templates: (siteId: string) =>
      request<Paginated<CMSTemplate>>(
        `/tariku/cms/templates/?site=${siteId}&page_size=100`,
      ),
    createTemplate: (
      siteId: string,
      payload: {
        name: string;
        type?: string;
        html?: string;
        css?: string;
        project_data?: Record<string, unknown>;
      },
    ) =>
      request<CMSTemplate>("/tariku/cms/templates/", {
        method: "POST",
        body: JSON.stringify({ ...payload, site_id: siteId }),
      }),
    deleteTemplate: (id: string) =>
      request<void>(`/tariku/cms/templates/${id}/`, { method: "DELETE" }),
    savePageAsTemplate: (
      pageId: string,
      payload: { name: string; type?: string },
    ) =>
      request<CMSTemplate>(`/tariku/cms/pages/${pageId}/save-as-template/`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    menus: (siteId: string) =>
      request<Paginated<CMSMenu>>(
        `/tariku/cms/menus/?site=${siteId}&page_size=100`,
      ),
    createMenu: (
      siteId: string,
      payload: { name: string; location: "HEADER" | "FOOTER" | "SIDEBAR" },
    ) =>
      request<CMSMenu>("/tariku/cms/menus/", {
        method: "POST",
        body: JSON.stringify({ ...payload, site_id: siteId }),
      }),
    updateMenu: (id: string, payload: Record<string, unknown>) =>
      request<CMSMenu>(`/tariku/cms/menus/${id}/`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    deleteMenu: (id: string) =>
      request<void>(`/tariku/cms/menus/${id}/`, { method: "DELETE" }),
    menuItems: (menuId: string) =>
      request<Paginated<CMSMenuItem>>(
        `/tariku/cms/menu-items/?menu=${menuId}&page_size=100`,
      ),
    createMenuItem: (
      menuId: string,
      payload: {
        label: string;
        type: "PAGE" | "ROUTE" | "URL";
        parent?: string | null;
        page?: string | null;
        route?: string | null;
        url?: string;
        target?: "_self" | "_blank";
      },
    ) =>
      request<CMSMenuItem>("/tariku/cms/menu-items/", {
        method: "POST",
        body: JSON.stringify({ ...payload, menu: menuId }),
      }),
    updateMenuItem: (id: string, payload: Record<string, unknown>) =>
      request<CMSMenuItem>(`/tariku/cms/menu-items/${id}/`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    deleteMenuItem: (id: string) =>
      request<void>(`/tariku/cms/menu-items/${id}/`, { method: "DELETE" }),
    reorderMenuItems: (menuId: string, ids: string[]) =>
      request<{ status: string }>("/tariku/cms/menu-items/reorder/", {
        method: "POST",
        body: JSON.stringify({ menu: menuId, ids }),
      }),
    routes: (siteId: string) =>
      request<Paginated<CMSRoute>>(
        `/tariku/cms/routes/?site=${siteId}&page_size=100`,
      ),
    updateRoute: (id: string, payload: Record<string, unknown>) =>
      request<CMSRoute>(`/tariku/cms/routes/${id}/`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    deleteRoute: (id: string) =>
      request<void>(`/tariku/cms/routes/${id}/`, { method: "DELETE" }),
    redirects: (siteId: string) =>
      request<Paginated<CMSRedirect>>(
        `/tariku/cms/redirects/?site=${siteId}&page_size=100`,
      ),
    createRedirect: (
      siteId: string,
      payload: {
        from_path: string;
        to_path: string;
        status_code: 301 | 302;
        is_active?: boolean;
      },
    ) =>
      request<CMSRedirect>("/tariku/cms/redirects/", {
        method: "POST",
        body: JSON.stringify({ ...payload, site_id: siteId }),
      }),
    updateRedirect: (id: string, payload: Record<string, unknown>) =>
      request<CMSRedirect>(`/tariku/cms/redirects/${id}/`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    deleteRedirect: (id: string) =>
      request<void>(`/tariku/cms/redirects/${id}/`, { method: "DELETE" }),
  },
};
