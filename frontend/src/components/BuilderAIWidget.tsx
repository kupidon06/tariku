import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  KeyRound,
  Loader2,
  RefreshCw,
  Sparkles,
  Wand2,
  X,
} from "lucide-react";
import { Modal } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import type { AIStatus, BuilderAIResponse } from "@/lib/ai-types";
import { BASE_CSS } from "@/pages/backoffice/cms/builderConfig";
import { useI18n } from "@/lib/i18n";
import { useConfirm } from "@/components/ConfirmDialog";

export type BuilderAIApplyMode = "append" | "replace";

export function BuilderAIWidget({
  museumId,
  siteId,
  pageId,
  pageStatus,
  onApply,
}: {
  museumId: string;
  siteId: string;
  pageId: string;
  pageStatus: string;
  onApply: (html: string, mode: BuilderAIApplyMode) => void;
}) {
  const { t } = useI18n();
  const { confirm } = useConfirm();
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<AIStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<BuilderAIResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadStatus = async () => {
    setStatusLoading(true);
    setError(null);
    try {
      setStatus(await api.ai.status(museumId));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Statut IA indisponible."));
    } finally {
      setStatusLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    void loadStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, museumId]);

  const previewDocument = useMemo(() => {
    if (!result?.html) return "";
    return `<!doctype html><html><head><meta charset="utf-8"><style>${BASE_CSS}</style></head><body>${result.html}</body></html>`;
  }, [result?.html]);

  const generate = async () => {
    if (!prompt.trim() || !status?.configured || busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    setResult(null);
    try {
      const response = await api.ai.generateBuilder({
        museum_id: museumId,
        site_id: siteId,
        page_id: pageId,
        prompt: prompt.trim(),
      });
      setResult(response);
    } catch (reason) {
      if (reason instanceof ApiError) {
        const data = reason.data as { code?: string; detail?: string } | null;
        if (data?.code === "ai_not_configured") {
          setError(
            t("L'assistant IA n'est pas configuré. Contactez l'administrateur."),
          );
          void loadStatus();
        } else {
          setError(data?.detail || reason.message);
        }
      } else {
        setError(reason instanceof Error ? reason.message : t("Génération IA impossible."));
      }
    } finally {
      setBusy(false);
    }
  };

  const apply = async (mode: BuilderAIApplyMode) => {
    if (!result?.html) return;
    if (mode === "replace") {
      const published = pageStatus === "PUBLISHED";
      const message = published
        ? t("Cette page est publiée. Remplacer son contenu dans l'éditeur ? Rien ne sera publié avant votre enregistrement explicite.")
        : t("Remplacer tout le contenu de la page par cette proposition ?");
      const accepted = await confirm({
        title: t("Remplacer la page"),
        message,
        destructive: true,
        confirmLabel: t("Remplacer"),
      });
      if (!accepted) return;
    }
    onApply(result.html, mode);
    setNotice(
      mode === "append"
        ? t("Sections ajoutées dans l'éditeur. Enregistrez pour conserver.")
        : t("Contenu remplacé dans l'éditeur. Enregistrez pour conserver."),
    );
    setOpen(false);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="btn-secondary px-3 py-2"
        title={t("Générer avec l'assistant IA")}
      >
        <Sparkles className="h-4 w-4" />
        <span className="hidden md:inline">{t("IA")}</span>
      </button>

      {open ? (
        <Modal
          title={t("Générer avec l'assistant IA")}
          onClose={() => setOpen(false)}
          wide
          footer={
            result ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="max-w-md text-[10px] leading-relaxed text-ink-muted">
                  {t("Aucun enregistrement automatique : vérifiez l’aperçu puis cliquez sur « Enregistrer » dans le builder.")}
                </p>
                <div className="flex flex-wrap justify-end gap-2">
                  <button type="button" className="btn-secondary" onClick={() => setResult(null)}>
                    <X className="h-4 w-4" /> {t("Refuser")}
                  </button>
                  <button type="button" className="btn-secondary" onClick={() => void apply("append")}>
                    <Check className="h-4 w-4" /> {t("Ajouter à la fin")}
                  </button>
                  <button type="button" className="btn-primary" onClick={() => void apply("replace")}>
                    <Wand2 className="h-4 w-4" /> {t("Remplacer la page")}
                  </button>
                </div>
              </div>
            ) : null
          }
        >
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-[10px] font-semibold">
              {statusLoading ? (
                <span className="inline-flex items-center gap-1 text-ink-muted">
                  <Loader2 className="h-3 w-3 animate-spin" /> {t("Vérification de l’assistant…")}
                </span>
              ) : status?.configured ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-green-50 px-2 py-1 text-green-700 dark:bg-green-500/10 dark:text-green-300">
                  <Sparkles className="h-3 w-3" /> {t("Assistant IA disponible")}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-1 text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
                  <KeyRound className="h-3 w-3" /> {t("Assistant IA non configuré")}
                </span>
              )}
              {typeof status?.remaining === "number" ? (
                <span className="text-ink-muted">
                  {t("{{remaining}} / {{limit}} générations restantes", { remaining: status.remaining, limit: status.daily_limit })}
                </span>
              ) : null}
              <button
                type="button"
                onClick={() => void loadStatus()}
                className="inline-flex items-center gap-1 rounded-full border border-line px-2 py-1 text-ink-muted transition hover:text-ink"
              >
                <RefreshCw className="h-3 w-3" /> {t("Actualiser")}
              </button>
            </div>

            {!status?.configured && !statusLoading ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] text-amber-800 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-200">
                <p className="font-bold">{t("Configuration requise")}</p>
                <p className="mt-1">
                  {t("L’assistant IA n’est pas configuré. Contactez l’administrateur de la plateforme.")}
                </p>
              </div>
            ) : null}

            {pageStatus === "PUBLISHED" ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] text-amber-800 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-200">
                <p className="flex items-start gap-1.5">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>
                    {t("Page publiée : l’IA ne modifiera jamais la version publique sans votre enregistrement puis votre publication explicites.")}
                  </span>
                </p>
              </div>
            ) : null}

            <label className="block">
              <span className="field-label">{t("Décrivez la page ou la section")}</span>
              <textarea
                className="input min-h-[110px] resize-y text-xs"
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                placeholder={t("Ex. Crée une page d’accueil pour présenter la collection, avec un hero, trois œuvres réelles et un appel à préparer sa visite.")}
                maxLength={2500}
                autoFocus
              />
            </label>

            <div className="flex justify-end">
              <button
                type="button"
                className="btn-primary"
                onClick={() => void generate()}
                disabled={busy || !status?.configured || !prompt.trim()}
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                {busy ? t("Génération…") : t("Générer la proposition")}
              </button>
            </div>

            {error ? (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-[11px] text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
                {error}
              </div>
            ) : null}
            {notice ? (
              <div className="rounded-xl border border-green-200 bg-green-50 px-3 py-2.5 text-[11px] text-green-700 dark:border-green-500/20 dark:bg-green-500/10 dark:text-green-300">
                {notice}
              </div>
            ) : null}

            {result ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-ink">{result.suggestion.title}</p>
                    <p className="text-[10px] text-ink-muted">
                      {t("{{count}} section(s)", { count: result.suggestion.sections.length })}
                    </p>
                  </div>
                  <span className="rounded-full bg-surface-muted px-2 py-1 text-[10px] font-semibold text-ink-muted">
                    {t("Aucun enregistrement automatique")}
                  </span>
                </div>
                <iframe
                  title={t("Aperçu de la proposition IA")}
                  sandbox=""
                  srcDoc={previewDocument}
                  className="h-[420px] w-full rounded-xl border border-line bg-white"
                />
              </div>
            ) : null}
          </div>
        </Modal>
      ) : null}
    </>
  );
}
