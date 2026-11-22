export interface AIStatus {
  configured: boolean;
  vision_available: boolean;
  daily_limit: number;
  backend_only: boolean;
  note: string;
  used_today?: number;
  remaining?: number;
  museum?: string;
}

export interface AITestResult {
  ok: boolean;
  reply: string;
  latency_ms: number;
}

export interface ArtworkAISuggestion {
  title: string;
  short_description: string;
  description_html: string;
  category: string;
  object_type: string;
  period: string;
  date_range: string;
  creator: string;
  materials: string;
  dimensions: string;
  provenance: string;
  historical_context: string;
  keywords: string[];
  missing_fields: string[];
  warnings: string[];
  confidence: number;
}

export interface ArtworkAIResponse {
  suggestion: ArtworkAISuggestion;
  remaining: number;
  vision_available: boolean;
}

export interface ArtworkAIRequest {
  museum_id: string;
  artwork_id?: string;
  task: "improve" | "translate" | "check";
  instruction?: string;
  target_language?: "fr" | "en" | "ru";
  fields?: Partial<Record<keyof ArtworkAISuggestion, string>>;
}

export type BuilderAISection = {
  type: string;
  [key: string]: unknown;
};

export interface BuilderAISuggestion {
  title: string;
  slug: string;
  meta_title: string;
  meta_description: string;
  sections: BuilderAISection[];
}

export interface BuilderAIResponse {
  suggestion: BuilderAISuggestion;
  html: string;
  page_status: string | null;
  requires_explicit_save: boolean;
  remaining: number;
}

export interface BuilderAIRequest {
  museum_id: string;
  site_id: string;
  page_id?: string;
  prompt: string;
}


export interface AssistantAIRequest {
  museum_id: string;
  message: string;
  conversation_id?: string;
}

export interface AssistantAIResponse {
  answer: string;
  conversation_id: string;
  remaining: number;
}

export type TextRewriteAction = "reformulate" | "fix" | "translate";

export interface TextRewriteRequest {
  museum_id: string;
  artwork_id?: string;
  text: string;
  action: TextRewriteAction;
  target_language?: "fr" | "en" | "ru";
}

export interface TextRewriteResponse {
  text: string;
  remaining: number;
}
