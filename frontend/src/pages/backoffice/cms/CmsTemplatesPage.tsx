import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, LayoutTemplate, Plus, Trash2 } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { EmptyState, Field, Modal, Notice, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { useCmsSiteForMuseum } from "@/lib/cms-hooks";
import type { CMSTemplate } from "@/lib/cms-types";
import { useI18n } from "@/lib/i18n";
import { useConfirm } from "@/components/ConfirmDialog";

const TYPE_LABELS: Record<string, string> = {
  PAGE: "Page complète",
  HEADER: "Header",
  FOOTER: "Footer",
  SECTION: "Section",
  LANDING: "Landing page",
  EXHIBITION: "Exposition",
  EVENT: "Événement",
  COLLECTION: "Collection",
  ABOUT: "Présentation",
};

export function CmsTemplatesPage() {
  const { t } = useI18n();
  const { confirm } = useConfirm();
  const { museumId = "" } = useParams();
  const navigate = useNavigate();
  const { data: site, isLoading: siteLoading } = useCmsSiteForMuseum(museumId);
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ pageId: "", name: "", type: "PAGE" });
  const [busy, setBusy] = useState(false);

  const { data, isLoading, isError, error: queryError } = useQuery({
    queryKey: ["cms-templates", site?.id],
    queryFn: () => api.cms.templates(site!.id),
    enabled: !!site?.id,
  });
  const { data: pagesData } = useQuery({
    queryKey: ["cms-pages", site?.id, "template-picker"],
    queryFn: () => api.cms.pages(site!.id),
    enabled: !!site?.id,
  });
  const templates = data?.results ?? [];
  const pages = pagesData?.results ?? [];
  const usablePages = useMemo(() => pages.filter((page) => page.status !== "ARCHIVED"), [pages]);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["cms-templates", site?.id] });

  const createFromPage = async () => {
    if (!form.pageId || !form.name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await api.cms.savePageAsTemplate(form.pageId, {
        name: form.name.trim(),
        type: form.type,
      });
      setOpen(false);
      setForm({ pageId: "", name: "", type: "PAGE" });
      setNotice(t("Template créé."));
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Création impossible."));
    } finally {
      setBusy(false);
    }
  };

  const useTemplate = async (template: CMSTemplate) => {
    if (!site) return;
    setError(null);
    setBusy(true);
    try {
      const page = await api.cms.createPage(site.id, {
        name: template.name,
        title: template.name,
        template_id: template.id,
      });
      await queryClient.invalidateQueries({ queryKey: ["cms-pages", site.id] });
      navigate(`/backoffice/museums/${museumId}/cms/pages/${page.id}/builder`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Création de la page impossible."));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (template: CMSTemplate) => {
    if (!(await confirm({ message: t("Supprimer le template « {{name}} » ?", { name: template.name }), destructive: true, confirmLabel: t("Supprimer") }))) return;
    setError(null);
    try {
      await api.cms.deleteTemplate(template.id);
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Suppression impossible."));
    }
  };

  if (siteLoading || isLoading) return <Spinner label={t("Chargement des templates…")} />;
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
          <h1 className="display-title mt-2">{t("Templates")}</h1>
          <p className="mt-1 text-xs text-ink-muted">{templates.length} {t("template(s)")} · {site.name}</p>
        </div>
        <button type="button" className="btn-primary" onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" />
          {t("Template depuis une page")}
        </button>
      </div>

      {error ? <Notice title={t("Action impossible")} onDismiss={() => setError(null)}>{error}</Notice> : null}
      {notice ? <Notice kind="success" title={t("Templates")} onDismiss={() => setNotice(null)}>{notice}</Notice> : null}
      {isError ? <Notice title={t("Templates indisponibles")}>{queryError instanceof Error ? queryError.message : t("Impossible de charger les templates.")}</Notice> : null}

      {templates.length === 0 ? (
        <EmptyState
          icon={<LayoutTemplate className="h-6 w-6" />}
          title={t("Aucun template")}
          message={t("Dupliquez une page existante pour créer votre premier template réutilisable.")}
          action={<button type="button" className="btn-primary" onClick={() => setOpen(true)}><Plus className="h-4 w-4" />{t("Créer un template")}</button>}
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {templates.map((template) => (
            <div key={template.id} className="card p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[9px] font-semibold text-ink-muted">
                    {t(TYPE_LABELS[template.type] ?? template.type)}
                  </span>
                  <h2 className="mt-2 truncate text-sm font-semibold text-ink">{template.name}</h2>
                  <p className="mt-1 text-[10px] text-ink-muted">
                    {template.is_system ? t("Template système · ") : ""}v{template.version}
                  </p>
                </div>
                {!template.is_system ? (
                  <button type="button" onClick={() => void remove(template)} className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-line text-red-600 hover:bg-red-500/10" title={t("Supprimer")}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>
              <p className="mt-3 line-clamp-3 text-[11px] leading-relaxed text-ink-muted">
                {template.html.replace(/<[^>]+>/g, " ").slice(0, 180) || t("Template sans HTML statique.")}
              </p>
              <button type="button" className="btn-secondary mt-4 w-full" onClick={() => void useTemplate(template)} disabled={busy}>
                <Plus className="h-4 w-4" />
                {t("Créer une page depuis ce template")}
              </button>
            </div>
          ))}
        </div>
      )}

      {open ? (
        <Modal
          title={t("Template depuis une page")}
          onClose={() => setOpen(false)}
          footer={
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>{t("Annuler")}</button>
              <button type="button" className="btn-primary" onClick={() => void createFromPage()} disabled={busy || !form.pageId || !form.name.trim()}>
                {busy ? t("Création…") : t("Créer")}
              </button>
            </div>
          }
        >
          <div className="space-y-4">
            <Field label={t("Page source")} required>
              <select className="input" value={form.pageId} onChange={(event) => setForm((current) => ({ ...current, pageId: event.target.value }))}>
                <option value="">{t("Choisir une page…")}</option>
                {usablePages.map((page) => (
                  <option key={page.id} value={page.id}>{page.title} · {page.route_path || page.path}</option>
                ))}
              </select>
            </Field>
            <Field label={t("Nom du template")} required>
              <input className="input" value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} />
            </Field>
            <Field label={t("Type")}>
              <select className="input" value={form.type} onChange={(event) => setForm((current) => ({ ...current, type: event.target.value }))}>
                {Object.entries(TYPE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>{t(label)}</option>
                ))}
              </select>
            </Field>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
