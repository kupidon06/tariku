import { useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  Copy,
  Eye,
  EyeOff,
  FileText,
  LayoutTemplate,
  Pencil,
  Plus,
  Search,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { EmptyState, Field, Modal, Notice, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import {
  useCmsPages,
  useCmsSiteForMuseum,
  useCreateCmsPage,
  useDeleteCmsPage,
  useDuplicateCmsPage,
  usePublishCmsPage,
  useUnpublishCmsPage,
  useUpdateCmsPage,
} from "@/lib/cms-hooks";
import type { CMSPageListItem, CMSPageStatus } from "@/lib/cms-types";
import { cn } from "@/lib/cn";
import { getIntlLocale, useI18n } from "@/lib/i18n";
import { useConfirm } from "@/components/ConfirmDialog";

const STATUS_LABELS: Record<CMSPageStatus, string> = {
  DRAFT: "Brouillon",
  REVIEW: "En revue",
  PUBLISHED: "Publiée",
  SCHEDULED: "Programmée",
  ARCHIVED: "Archivée",
};

const STATUS_CLASS: Record<CMSPageStatus, string> = {
  DRAFT: "bg-surface-muted text-ink-muted",
  REVIEW: "bg-amber-500/10 text-amber-700 dark:text-amber-400",
  PUBLISHED: "bg-green-500/10 text-green-700 dark:text-green-400",
  SCHEDULED: "bg-blue-500/10 text-blue-700 dark:text-blue-400",
  ARCHIVED: "bg-surface-muted text-ink-muted",
};

function formatDate(value: string) {
  return new Intl.DateTimeFormat(getIntlLocale(), {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

const EMPTY_FORM = {
  name: "",
  title: "",
  slug: "",
  meta_title: "",
  meta_description: "",
  robots_index: true,
  robots_follow: true,
  is_home: false,
};

export function CmsPagesPage() {
  const { museumId = "" } = useParams();
  const { t } = useI18n();
  const { confirm } = useConfirm();
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: site, isLoading: siteLoading } = useCmsSiteForMuseum(museumId);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const { data, isLoading, isError, error } = useCmsPages(site?.id, {
    search: search || undefined,
    status: status || undefined,
  });

  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<CMSPageListItem | null>(null);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [actionError, setActionError] = useState<string | null>(null);

  const createPage = useCreateCmsPage(site?.id ?? "");
  const updatePage = useUpdateCmsPage(site?.id ?? "", editing?.id ?? "");
  const deletePage = useDeleteCmsPage(site?.id ?? "");
  const duplicatePage = useDuplicateCmsPage(site?.id ?? "");
  const publishPage = usePublishCmsPage(site?.id ?? "");
  const unpublishPage = useUnpublishCmsPage(site?.id ?? "");

  const canEdit = Boolean(site?.capabilities.edit);
  const canPublish = Boolean(site?.capabilities.publish);
  const createRequested = searchParams.get("create") === "1";

  useEffect(() => {
    if (!createRequested || !canEdit) return;
    setCreateOpen(true);
    setSearchParams({}, { replace: true });
  }, [createRequested, canEdit, setSearchParams]);

  const pages = useMemo(() => data?.results ?? [], [data]);

  const openCreate = () => {
    setForm({ ...EMPTY_FORM });
    setCreateOpen(true);
    setActionError(null);
  };

  const openEdit = (page: CMSPageListItem) => {
    setEditing(page);
    setForm({
      name: page.name,
      title: page.title,
      slug: page.slug,
      meta_title: page.meta_title,
      meta_description: page.meta_description,
      robots_index: page.robots_index,
      robots_follow: page.robots_follow,
      is_home: page.is_home,
    });
    setActionError(null);
  };

  const submitCreate = async () => {
    setActionError(null);
    try {
      await createPage.mutateAsync({
        name: form.name.trim(),
        title: form.title.trim() || form.name.trim(),
        slug: form.slug.trim() || undefined,
        is_home: form.is_home,
      });
      setCreateOpen(false);
      setForm({ ...EMPTY_FORM });
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : "Création impossible.");
    }
  };

  const submitEdit = async () => {
    if (!editing) return;
    setActionError(null);
    try {
      await updatePage.mutateAsync({
        name: form.name.trim(),
        title: form.title.trim(),
        slug: form.slug.trim(),
        meta_title: form.meta_title,
        meta_description: form.meta_description,
        robots_index: form.robots_index,
        robots_follow: form.robots_follow,
        is_home: form.is_home,
      });
      setEditing(null);
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : "Enregistrement impossible.");
    }
  };

  const runAction = async (action: () => Promise<unknown>, message: string) => {
    setActionError(null);
    try {
      await action();
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : message);
    }
  };

  if (siteLoading) return <Spinner label={t("Ouverture du site CMS…")} />;
  if (!site) {
    return (
      <Notice title={t("Site CMS indisponible")}>
        {t("Aucun site CMS n'est configuré pour ce musée.")}
      </Notice>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <Link
            to={`/backoffice/museums/${museumId}/cms`}
            className="inline-flex items-center gap-2 text-[11px] font-semibold text-ink-muted hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {t("Site web")}
          </Link>
          <p className="eyebrow mt-4">CMS</p>
          <h1 className="display-title mt-2">{t("Pages")}</h1>
          <p className="mt-1 text-xs text-ink-muted">
            {site.name} · {site.slug} · {t("{{count}} page(s)", { count: pages.length })}
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          disabled={!canEdit}
          className="btn-primary disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          {t("Nouvelle page")}
        </button>
      </div>

      {actionError ? (
        <Notice title={t("Action impossible")} onDismiss={() => setActionError(null)}>
          {actionError}
        </Notice>
      ) : null}

      <div className="flex flex-col gap-3 lg:flex-row">
        <div className="flex h-11 flex-1 items-center gap-2 rounded-xl border border-line bg-surface px-3">
          <Search className="h-4 w-4 text-ink-muted" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t("Rechercher une page…")}
            className="h-full flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-ink-muted"
          />
        </div>
        <select
          className="input h-11 w-full lg:w-56"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
        >
          <option value="">{t("Tous les statuts")}</option>
          {Object.entries(STATUS_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {t(label)}
            </option>
          ))}
        </select>
      </div>

      {isLoading ? <Spinner label={t("Chargement des pages…")} /> : null}
      {isError ? (
        <Notice title={t("Pages indisponibles")}>
          {error instanceof Error ? error.message : t("Impossible de charger les pages.")}
        </Notice>
      ) : null}

      {!isLoading && !isError && pages.length === 0 ? (
        <EmptyState
          icon={<FileText className="h-6 w-6" />}
          title={t("Aucune page")}
          message={t("Créez une première page pour construire le site du musée.")}
          action={
            canEdit ? (
              <button type="button" onClick={openCreate} className="btn-primary">
                <Plus className="h-4 w-4" />
                {t("Créer une page")}
              </button>
            ) : undefined
          }
        />
      ) : null}

      {pages.length ? (
        <div className="overflow-hidden rounded-2xl border border-line bg-surface">
          <div className="hidden grid-cols-[minmax(0,1fr)_150px_130px_110px_220px] gap-4 border-b border-line px-4 py-2.5 text-[10px] font-bold uppercase tracking-wide text-ink-muted lg:grid">
            <span>{t("Page")}</span>
            <span>{t("Route")}</span>
            <span>{t("Statut")}</span>
            <span>{t("Modifiée")}</span>
            <span className="text-right">{t("Actions")}</span>
          </div>
          <div className="divide-y divide-line">
            {pages.map((page) => (
              <div
                key={page.id}
                className="grid gap-3 px-4 py-3 transition hover:bg-surface-soft/60 lg:grid-cols-[minmax(0,1fr)_150px_130px_110px_220px] lg:items-center"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-surface-muted text-ink-muted">
                      <FileText className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-ink">
                        {page.title}
                      </p>
                      <p className="truncate text-[10px] text-ink-muted">
                        {page.name}
                        {page.is_home ? ` · ${t("page d'accueil")}` : ""}
                      </p>
                    </div>
                  </div>
                </div>
                <span className="truncate font-mono text-[10px] text-ink-muted">
                  {page.route_path || page.path}
                </span>
                <span
                  className={cn(
                    "w-fit rounded-full px-2 py-1 text-[9px] font-semibold",
                    STATUS_CLASS[page.status],
                  )}
                >
                  {t(STATUS_LABELS[page.status])}
                </span>
                <span className="text-[10px] text-ink-muted">
                  {formatDate(page.updated_at)}
                </span>
                <div className="flex flex-wrap justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      void runAction(async () => {
                        const preview = await api.cms.previewPage(page.id);
                        window.open(preview.url, "_blank", "noopener,noreferrer");
                      }, "Prévisualisation impossible.")
                    }
                    className="grid h-8 w-8 place-items-center rounded-lg border border-line text-ink-muted transition hover:text-ink"
                    title={t("Prévisualiser")}
                  >
                    <Eye className="h-3.5 w-3.5" />
                  </button>
                  {canEdit ? (
                    <button
                      type="button"
                      onClick={() => openEdit(page)}
                      className="grid h-8 w-8 place-items-center rounded-lg border border-line text-ink-muted transition hover:text-ink"
                      title={t("Modifier les informations")}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                  {canEdit ? (
                    <button
                      type="button"
                      onClick={() =>
                        void runAction(
                          () => duplicatePage.mutateAsync(page.id),
                          "Duplication impossible.",
                        )
                      }
                      className="grid h-8 w-8 place-items-center rounded-lg border border-line text-ink-muted transition hover:text-ink"
                      title={t("Dupliquer")}
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                  {canPublish && page.status === "PUBLISHED" ? (
                    <button
                      type="button"
                      onClick={() =>
                        void runAction(
                          () => unpublishPage.mutateAsync(page.id),
                          "Dépublication impossible.",
                        )
                      }
                      className="grid h-8 w-8 place-items-center rounded-lg border border-line text-amber-600 transition hover:bg-amber-500/10"
                      title={t("Dépublier")}
                    >
                      <EyeOff className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                  {canPublish && page.status !== "PUBLISHED" ? (
                    <button
                      type="button"
                      onClick={() =>
                        void runAction(
                          () => publishPage.mutateAsync(page.id),
                          "Publication impossible.",
                        )
                      }
                      className="grid h-8 w-8 place-items-center rounded-lg border border-line text-green-600 transition hover:bg-green-500/10"
                      title={t("Publier")}
                    >
                      <UploadCloud className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                  {canEdit ? (
                    <button
                      type="button"
                      onClick={() => {
                        void (async () => {
                          const accepted = await confirm({
                            message: t("Supprimer la page « {{title}} » ? Cette action est définitive.", {
                              title: page.title,
                            }),
                            destructive: true,
                            confirmLabel: t("Supprimer"),
                          });
                          if (!accepted) return;
                          void runAction(
                            () => deletePage.mutateAsync(page.id),
                            "Suppression impossible.",
                          );
                        })();
                      }}
                      className="grid h-8 w-8 place-items-center rounded-lg border border-line text-red-600 transition hover:bg-red-500/10"
                      title={t("Supprimer")}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                  {canEdit ? (
                    <Link
                      to={`/backoffice/museums/${museumId}/cms/pages/${page.id}/builder`}
                      className="grid h-8 w-8 place-items-center rounded-lg border border-line text-ink transition hover:bg-surface-muted"
                      title={t("Ouvrir le Page Builder")}
                    >
                      <LayoutTemplate className="h-3.5 w-3.5" />
                    </Link>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {createOpen ? (
        <Modal
          title={t("Nouvelle page")}
          onClose={() => setCreateOpen(false)}
          footer={
            <div className="flex justify-end gap-2">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setCreateOpen(false)}
              >
                {t("Annuler")}
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={() => void submitCreate()}
                disabled={createPage.isPending || !form.name.trim()}
              >
                {createPage.isPending ? t("Création…") : t("Créer la page")}
              </button>
            </div>
          }
        >
          <div className="space-y-4">
            <Field label={t("Nom interne")} required>
              <input
                className="input"
                value={form.name}
                onChange={(event) =>
                  setForm((current) => ({ ...current, name: event.target.value }))
                }
                placeholder={t("À propos")}
                autoFocus
              />
            </Field>
            <Field label={t("Titre public")}>
              <input
                className="input"
                value={form.title}
                onChange={(event) =>
                  setForm((current) => ({ ...current, title: event.target.value }))
                }
                placeholder={t("À propos du musée")}
              />
            </Field>
            <Field
              label="Slug"
              hint={t("Laissez vide pour générer automatiquement. La route sera créée automatiquement.")}
            >
              <input
                className="input font-mono"
                value={form.slug}
                onChange={(event) =>
                  setForm((current) => ({ ...current, slug: event.target.value }))
                }
                placeholder="about"
              />
            </Field>
            <label className="flex items-center gap-2 text-xs text-ink">
              <input
                type="checkbox"
                checked={form.is_home}
                onChange={(event) =>
                  setForm((current) => ({ ...current, is_home: event.target.checked }))
                }
              />
              {t("Définir comme page d'accueil")}
            </label>
          </div>
        </Modal>
      ) : null}

      {editing ? (
        <Modal
          title={t("Modifier — {{title}}", { title: editing.title })}
          onClose={() => setEditing(null)}
          footer={
            <div className="flex justify-end gap-2">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setEditing(null)}
              >
                {t("Annuler")}
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={() => void submitEdit()}
                disabled={updatePage.isPending || !form.name.trim()}
              >
                {updatePage.isPending ? t("Enregistrement…") : t("Enregistrer")}
              </button>
            </div>
          }
        >
          <div className="space-y-4">
            <Field label={t("Nom interne")} required>
              <input
                className="input"
                value={form.name}
                onChange={(event) =>
                  setForm((current) => ({ ...current, name: event.target.value }))
                }
              />
            </Field>
            <Field label={t("Titre public")}>
              <input
                className="input"
                value={form.title}
                onChange={(event) =>
                  setForm((current) => ({ ...current, title: event.target.value }))
                }
              />
            </Field>
            <Field label="Slug" hint={t("Modifier le slug modifiera la route publique.")}>
              <input
                className="input font-mono"
                value={form.slug}
                onChange={(event) =>
                  setForm((current) => ({ ...current, slug: event.target.value }))
                }
              />
            </Field>
            <Field label="Meta title">
              <input
                className="input"
                value={form.meta_title}
                onChange={(event) =>
                  setForm((current) => ({ ...current, meta_title: event.target.value }))
                }
              />
            </Field>
            <Field label="Meta description">
              <textarea
                className="input min-h-20"
                value={form.meta_description}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    meta_description: event.target.value,
                  }))
                }
              />
            </Field>
            <div className="flex flex-wrap gap-4 text-xs text-ink">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={form.robots_index}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      robots_index: event.target.checked,
                    }))
                  }
                />
                {t("Indexation")}
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={form.robots_follow}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      robots_follow: event.target.checked,
                    }))
                  }
                />
                {t("Suivre les liens")}
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={form.is_home}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, is_home: event.target.checked }))
                  }
                />
                {t("Page d'accueil")}
              </label>
            </div>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
