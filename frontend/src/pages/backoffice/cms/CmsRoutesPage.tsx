import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Link2, Plus, Trash2 } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Field, Modal, Notice, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { useCmsSiteForMuseum } from "@/lib/cms-hooks";
import type { CMSRedirect } from "@/lib/cms-types";
import { useI18n } from "@/lib/i18n";
import { useConfirm } from "@/components/ConfirmDialog";

export function CmsRoutesPage() {
  const { t } = useI18n();
  const { confirm } = useConfirm();
  const { museumId = "" } = useParams();
  const { data: site, isLoading: siteLoading } = useCmsSiteForMuseum(museumId);
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ from_path: "", to_path: "", status_code: 301 as 301 | 302 });

  const { data: routesData, isLoading: routesLoading } = useQuery({
    queryKey: ["cms-routes", site?.id],
    queryFn: () => api.cms.routes(site!.id),
    enabled: !!site?.id,
  });
  const { data: redirectsData } = useQuery({
    queryKey: ["cms-redirects", site?.id],
    queryFn: () => api.cms.redirects(site!.id),
    enabled: !!site?.id,
  });
  const routes = routesData?.results ?? [];
  const redirects = redirectsData?.results ?? [];
  const publicBase = (site?.public_url ?? "").replace(/\/$/, "");

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["cms-routes", site?.id] });
    void queryClient.invalidateQueries({ queryKey: ["cms-redirects", site?.id] });
  };

  const createRedirect = async () => {
    if (!site || !form.from_path.trim() || !form.to_path.trim()) return;
    setError(null);
    try {
      await api.cms.createRedirect(site.id, {
        from_path: form.from_path.trim(),
        to_path: form.to_path.trim(),
        status_code: form.status_code,
      });
      setOpen(false);
      setForm({ from_path: "", to_path: "", status_code: 301 });
      setNotice(t("Redirection créée."));
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Création impossible."));
    }
  };

  const removeRedirect = async (redirect: CMSRedirect) => {
    if (!(await confirm({ message: t("Supprimer la redirection {{path}} ?", { path: redirect.from_path }), destructive: true, confirmLabel: t("Supprimer") }))) return;
    setError(null);
    try {
      await api.cms.deleteRedirect(redirect.id);
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Suppression impossible."));
    }
  };

  const toggleRedirect = async (redirect: CMSRedirect) => {
    await api.cms.updateRedirect(redirect.id, { is_active: !redirect.is_active });
    await refresh();
  };

  if (siteLoading || routesLoading) return <Spinner label={t("Chargement des routes…")} />;
  if (!site) return <Notice title={t("Site CMS indisponible")}>{t("Aucun site CMS configuré.")}</Notice>;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <Link to={`/backoffice/museums/${museumId}/cms`} className="inline-flex items-center gap-2 text-[11px] font-semibold text-ink-muted hover:text-ink">
            <ArrowLeft className="h-3.5 w-3.5" />
            {t("Site web")}
          </Link>
          <p className="eyebrow mt-4">{t("CMS")}</p>
          <h1 className="display-title mt-2">{t("Routes")}</h1>
          <p className="mt-1 text-xs text-ink-muted">{t("Routes des pages, redirections 301/302 et contrôle des conflits.")}</p>
        </div>
        <button type="button" className="btn-primary" onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" />
          {t("Nouvelle redirection")}
        </button>
      </div>

      {error ? <Notice title={t("Action impossible")} onDismiss={() => setError(null)}>{error}</Notice> : null}
      {notice ? <Notice kind="success" title={t("Routes")} onDismiss={() => setNotice(null)}>{notice}</Notice> : null}

      <section className="card overflow-hidden">
        <div className="border-b border-line px-4 py-3">
          <h2 className="text-sm font-semibold text-ink">{t("Routes publiées")}</h2>
          <p className="mt-1 text-[11px] text-ink-muted">
            {t("Les routes de pages sont gérées automatiquement par le slug de la page.")}
          </p>
        </div>
        <div className="divide-y divide-line">
          {routes.map((route) => (
            <div key={route.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <Link2 className="h-4 w-4 shrink-0 text-ink-muted" />
              <span className="min-w-0 flex-1 truncate font-mono text-xs text-ink">
                {publicBase}{route.path === "/" ? "/" : route.path}
              </span>
              <span className="truncate text-[10px] text-ink-muted">{route.page_title || "—"}</span>
              <span className={`rounded-full px-2 py-1 text-[9px] font-semibold ${route.is_active ? "bg-green-500/10 text-green-700 dark:text-green-400" : "bg-surface-muted text-ink-muted"}`}>
                {route.is_active ? t("Active") : t("Inactive")}
              </span>
              <span className="rounded-full bg-surface-muted px-2 py-1 text-[9px] font-semibold text-ink-muted">{route.kind}</span>
            </div>
          ))}
          {!routes.length ? <p className="px-4 py-6 text-center text-xs text-ink-muted">{t("Aucune route.")}</p> : null}
        </div>
      </section>

      <section className="card overflow-hidden">
        <div className="border-b border-line px-4 py-3">
          <h2 className="text-sm font-semibold text-ink">{t("Redirections")}</h2>
          <p className="mt-1 text-[11px] text-ink-muted">{t("Redirections 301 permanentes ou 302 temporaires.")}</p>
        </div>
        <div className="divide-y divide-line">
          {redirects.map((redirect) => (
            <div key={redirect.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <span className="min-w-0 flex-1 truncate font-mono text-xs text-ink">{redirect.from_path}</span>
              <span className="text-ink-muted">→</span>
              <span className="min-w-0 flex-1 truncate font-mono text-xs text-ink">{redirect.to_path}</span>
              <span className="rounded-full bg-surface-muted px-2 py-1 text-[9px] font-semibold text-ink-muted">{redirect.status_code}</span>
              <span className="text-[10px] text-ink-muted">{redirect.hits} {t("hit(s)")}</span>
              <button type="button" onClick={() => void toggleRedirect(redirect)} className="text-[10px] font-semibold text-ink-muted hover:text-ink">
                {redirect.is_active ? t("Désactiver") : t("Activer")}
              </button>
              <button type="button" onClick={() => void removeRedirect(redirect)} className="grid h-8 w-8 place-items-center rounded-lg border border-line text-red-600 hover:bg-red-500/10" title={t("Supprimer")}>
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
          {!redirects.length ? <p className="px-4 py-6 text-center text-xs text-ink-muted">{t("Aucune redirection.")}</p> : null}
        </div>
      </section>

      {open ? (
        <Modal
          title={t("Nouvelle redirection")}
          onClose={() => setOpen(false)}
          footer={
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>{t("Annuler")}</button>
              <button type="button" className="btn-primary" onClick={() => void createRedirect()} disabled={!form.from_path.trim() || !form.to_path.trim()}>{t("Créer")}</button>
            </div>
          }
        >
          <div className="space-y-4">
            <Field label={t("Depuis")} required hint={t("Exemple : /ancienne-page")}>
              <input className="input font-mono" value={form.from_path} onChange={(event) => setForm((current) => ({ ...current, from_path: event.target.value }))} autoFocus />
            </Field>
            <Field label={t("Vers")} required hint={t("Exemple : /nouvelle-page ou https://…")}>
              <input className="input font-mono" value={form.to_path} onChange={(event) => setForm((current) => ({ ...current, to_path: event.target.value }))} />
            </Field>
            <Field label={t("Code HTTP")}>
              <select className="input" value={form.status_code} onChange={(event) => setForm((current) => ({ ...current, status_code: Number(event.target.value) as 301 | 302 }))}>
                <option value={301}>301 — {t("Permanent")}</option>
                <option value={302}>302 — {t("Temporaire")}</option>
              </select>
            </Field>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
