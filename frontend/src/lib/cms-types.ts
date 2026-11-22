export type CMSRole = "OWNER" | "ADMIN" | "EDITOR" | "CURATOR" | "TICKETING" | "VIEWER";

export interface CMSSiteCapabilities {
  view: boolean;
  edit: boolean;
  publish: boolean;
  manage: boolean;
}

export type CMSPageStatus =
  | "DRAFT"
  | "REVIEW"
  | "PUBLISHED"
  | "SCHEDULED"
  | "ARCHIVED";

export interface CMSSiteCounts {
  pages: number;
  published: number;
  drafts: number;
  assets: number;
  blocks: number;
  templates: number;
}

export interface CMSSite {
  id: string;
  museum: string;
  name: string;
  slug: string;
  domain: string;
  public_url: string | null;
  status: "ACTIVE" | "PAUSED" | "ARCHIVED";
  is_default: boolean;
  default_locale: string;
  seo_defaults: Record<string, unknown>;
  settings: Record<string, unknown>;
  role: CMSRole | null;
  capabilities: CMSSiteCapabilities;
  counts: CMSSiteCounts;
  logo_asset: string | null;
  favicon_asset: string | null;
  logo_url: string | null;
  favicon_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface CMSPageListItem {
  id: string;
  site: string;
  parent: string | null;
  name: string;
  title: string;
  slug: string;
  path: string;
  route_path: string | null;
  status: CMSPageStatus;
  is_home: boolean;
  sort_order: number;
  version: number;
  meta_title: string;
  meta_description: string;
  robots_index: boolean;
  robots_follow: boolean;
  author_name: string | null;
  updated_by_name: string | null;
  cover_url: string | null;
  published_at: string | null;
  scheduled_for: string | null;
  created_at: string;
  updated_at: string;
}

export interface CMSPage extends CMSPageListItem {
  project_data: Record<string, unknown>;
  html: string;
  css: string;
  canonical_url: string;
  og_title: string;
  og_description: string;
  og_image: string | null;
  og_image_url: string | null;
  structured_data: Record<string, unknown>;
  cover_asset: string | null;
  author: string | null;
  updated_by: string | null;
}

export interface CMSPublication {
  id: string;
  page: string;
  page_title: string;
  version: string | null;
  action: "PUBLISH" | "UNPUBLISH" | "SCHEDULE" | "ARCHIVE";
  scheduled_for: string | null;
  published_by: string | null;
  published_by_name: string | null;
  published_at: string | null;
  status: string;
  notes: string;
  created_at: string;
}

export interface CMSDashboard {
  site: CMSSite;
  counts: {
    pages: number;
    published: number;
    drafts: number;
    review: number;
    scheduled: number;
    archived: number;
    blocks: number;
    templates: number;
    assets: number;
  };
  recent_pages: CMSPageListItem[];
  recent_publications: CMSPublication[];
}

export interface CMSPageVersion {
  id: string;
  page: string;
  number: number;
  snapshot: Record<string, unknown>;
  created_by: string | null;
  created_by_name: string | null;
  source: string;
  note: string;
  created_at: string;
}

export interface CMSPagePayload {
  name?: string;
  template_id?: string;
  title?: string;
  slug?: string;
  parent?: string | null;
  status?: CMSPageStatus;
  is_home?: boolean;
  sort_order?: number;
  meta_title?: string;
  meta_description?: string;
  canonical_url?: string;
  og_title?: string;
  og_description?: string;
  robots_index?: boolean;
  robots_follow?: boolean;
}


export interface CMSAsset {
  id: string;
  site: string;
  folder: string | null;
  folder_name: string | null;
  file_url: string;
  kind: "IMAGE" | "VIDEO" | "DOCUMENT" | "SVG";
  title: string;
  alt: string;
  description: string;
  mime: string;
  size: number;
  width: number | null;
  height: number | null;
  created_at: string;
  updated_at: string;
}

export interface CMSPageSavePayload {
  project_data?: Record<string, unknown>;
  html?: string;
  css?: string;
  version?: number;
  name?: string;
  title?: string;
  slug?: string;
  meta_title?: string;
  meta_description?: string;
  robots_index?: boolean;
  robots_follow?: boolean;
  note?: string;
}

export type CMSBlockScope = "INDEPENDENT" | "GLOBAL";
export type CMSBlockKind = "SYSTEM" | "CUSTOM";

export interface CMSBlock {
  id: string;
  site: string | null;
  name: string;
  category: string;
  kind: CMSBlockKind;
  scope: CMSBlockScope;
  project_data: Record<string, unknown>;
  html: string;
  css: string;
  thumbnail_asset: string | null;
  thumbnail_url: string | null;
  usage_count: number;
  is_system: boolean;
  version: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface CMSTemplate {
  id: string;
  site: string | null;
  name: string;
  type: string;
  project_data: Record<string, unknown>;
  html: string;
  css: string;
  thumbnail_asset: string | null;
  thumbnail_url: string | null;
  is_system: boolean;
  version: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface CMSFolder {
  id: string;
  site: string;
  parent: string | null;
  name: string;
  slug: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface CMSMenu {
  id: string;
  site: string;
  name: string;
  slug: string;
  location: "HEADER" | "FOOTER" | "SIDEBAR";
  is_active: boolean;
  items_count: number;
  created_at: string;
  updated_at: string;
}

export interface CMSMenuItem {
  id: string;
  menu: string;
  parent: string | null;
  label: string;
  type: "PAGE" | "ROUTE" | "URL";
  page: string | null;
  route: string | null;
  url: string;
  target: "_self" | "_blank";
  sort_order: number;
  is_visible: boolean;
  created_at: string;
  updated_at: string;
}

export interface CMSRoute {
  id: string;
  site: string;
  path: string;
  page: string | null;
  page_title: string | null;
  kind: "PAGE" | "REDIRECT";
  redirect_to: string;
  status_code: 301 | 302;
  is_active: boolean;
  canonical: boolean;
  lastmod: string | null;
  created_at: string;
  updated_at: string;
}

export interface CMSRedirect {
  id: string;
  site: string;
  from_path: string;
  to_path: string;
  status_code: 301 | 302;
  is_active: boolean;
  hits: number;
  created_at: string;
  updated_at: string;
}
