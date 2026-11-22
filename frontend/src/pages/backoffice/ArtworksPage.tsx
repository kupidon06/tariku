import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  BarChart3,
  Image as ImageIcon,
  ListFilter,
  Pencil,
  Plus,
  Search,
  Shapes,
  Trash2,
  X,
} from "lucide-react";
import { EmptyState, Field, Modal, Notice, Spinner } from "@/components/ui";
import { useArtworks, useCollections, useMuseum } from "@/lib/hooks";
import { api } from "@/lib/api";
import { useQueryClient } from "@tanstack/react-query";
import { cn } from "@/lib/cn";
import { getIntlLocale, useI18n } from "@/lib/i18n";
import { useConfirm } from "@/components/ConfirmDialog";
import type { ArtworkStatus } from "@/lib/types";

const STATUS_LABELS: Record<ArtworkStatus, string> = {
  DRAFT: "Brouillon",
  PUBLISHED: "Publiée",
  ARCHIVED: "Archivée",
};

const STATUS_CLASS: Record<ArtworkStatus, string> = {
  DRAFT: "bg-surface-muted text-ink-muted",
  PUBLISHED: "bg-green-500/10 text-green-700 dark:text-green-400",
  ARCHIVED: "bg-amber-500/10 text-amber-700 dark:text-amber-400",
};

function formatDate(value: string) {
  return new Intl.DateTimeFormat(getIntlLocale(), { day: "2-digit", month: "short", year: "numeric" }).format(
    new Date(value),
  );
}

export function ArtworksPage() {
  const { museumId = "" } = useParams();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [collection, setCollection] = useState("");
  const [status, setStatus] = useState("");
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { data: collections } = useCollections(museumId);
  const { data: museum } = useMuseum(museumId);
  const { t } = useI18n();
  const { confirm } = useConfirm();
  const permissions = museum?.permissions ?? [];
  const canCreate = permissions.includes("objects.create");
  const canUpdate = permissions.includes("objects.update");
  const canDelete = permissions.includes("objects.delete");
  const canViewAnalytics = permissions.includes("analytics.view");
  const canViewCollections = permissions.includes("collections.view");
  const filters = useMemo(
    () => ({ search: search || undefined, collection: collection || undefined, status: status || undefined }),
    [search, collection, status],
  );
  const { data, isLoading, isError, error: queryError } = useArtworks(museumId, filters);

  const remove = async (id: string, title: string) => {
    if (
      !(await confirm({
        message: `${t("Supprimer l'œuvre")} « ${title} » ? ${t("Cette action est définitive.")}`,
        destructive: true,
        confirmLabel: t("Supprimer"),
      }))
    ) {
      return;
    }
    try {
      await api.artworks.remove(id);
      await queryClient.invalidateQueries({ queryKey: ["artworks", museumId] });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Suppression impossible."));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">{t("Catalogue")}</p>
          <h1 className="display-title mt-2">{t("Œuvres")}</h1>
          <p className="mt-2 text-xs text-ink-muted">
            {data?.count ?? 0} {t("œuvre(s) dans ce musée.")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canViewCollections ? (
            <button type="button" className="btn-secondary" onClick={() => setCategoriesOpen(true)}>
              <Shapes className="h-4 w-4" />
              {t("Catégories")}
            </button>
          ) : null}
          {canCreate ? (
            <Link to={`/backoffice/museums/${museumId}/artworks/new`} className="btn-primary">
              <Plus className="h-4 w-4" />
              {t("Nouvelle œuvre")}
            </Link>
          ) : null}
        </div>
      </div>

      {error ? <Notice title={t("Action impossible")} onDismiss={() => setError(null)}>{error}</Notice> : null}
      {isError ? (
        <Notice title={t("Œuvres indisponibles")}>
          {queryError instanceof Error ? queryError.message : t("Impossible de charger les œuvres.")}
        </Notice>
      ) : null}

      <div className="flex flex-col gap-3 lg:flex-row">
        <div className="flex h-11 flex-1 items-center gap-2 rounded-xl border border-line bg-surface px-3">
          <Search className="h-4 w-4 text-ink-muted" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t("Rechercher une œuvre, un numéro d'inventaire, un auteur…")}
            className="h-full flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-ink-muted"
          />
          {search ? (
            <button type="button" onClick={() => setSearch("")} className="text-ink-muted hover:text-ink">
              <X className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>
        <div className="flex gap-2">
          <div className="relative flex-1 lg:w-52">
            <ListFilter className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
            <select
              className="input h-11 appearance-none pl-9"
              value={collection}
              onChange={(event) => setCollection(event.target.value)}
            >
              <option value="">{t("Toutes les catégories")}</option>
              {(collections ?? []).map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </div>
          <select
            className="input h-11 w-40 appearance-none"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
          >
            <option value="">{t("Tous les statuts")}</option>
            <option value="DRAFT">{t("Brouillons")}</option>
            <option value="PUBLISHED">{t("Publiées")}</option>
            <option value="ARCHIVED">{t("Archivées")}</option>
          </select>
        </div>
      </div>

      {isLoading ? <Spinner label={t("Chargement des œuvres…")} /> : null}

      {!isLoading && !isError && data?.results.length === 0 ? (
        <EmptyState
          icon={<ImageIcon className="h-6 w-6" />}
          title={t("Aucune œuvre")}
          message={t("Créez une première œuvre pour commencer à construire le catalogue du musée.")}
          action={
            <Link to={`/backoffice/museums/${museumId}/artworks/new`} className="btn-primary">
              <Plus className="h-4 w-4" />
              {t("Créer une œuvre")}
            </Link>
          }
        />
      ) : null}

      {!isLoading && !!data?.results.length ? (
        <div className="overflow-hidden rounded-2xl border border-line bg-surface">
          <div className="hidden grid-cols-[minmax(0,1fr)_150px_120px_90px_150px] gap-4 border-b border-line px-4 py-2.5 text-[10px] font-bold uppercase tracking-wide text-ink-muted lg:grid">
            <span>{t("Œuvre")}</span>
            <span>{t("Catégorie")}</span>
            <span>{t("Statut")}</span>
            <span>{t("Visites")}</span>
            <span className="text-right">{t("Actions")}</span>
          </div>
          <div className="divide-y divide-line">
            {data.results.map((artwork) => (
              <div
                key={artwork.id}
                className="grid gap-4 px-4 py-3 transition hover:bg-surface-soft/60 lg:grid-cols-[minmax(0,1fr)_150px_120px_90px_150px] lg:items-center"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-line bg-surface-muted">
                    {artwork.cover_url ? (
                      <img src={artwork.cover_url} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <span className="grid h-full w-full place-items-center text-sm font-semibold text-ink-muted">
                        {artwork.title.charAt(0).toUpperCase()}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <Link
                      to={`/backoffice/museums/${museumId}/artworks/${artwork.id}`}
                      className="block truncate text-sm font-semibold text-ink hover:underline"
                    >
                      {artwork.title}
                    </Link>
                    <p className="truncate text-[11px] text-ink-muted">
                      {t("Mise à jour le")} {formatDate(artwork.updated_at)}
                    </p>
                  </div>
                </div>

                <div className="text-xs text-ink-muted">
                  {artwork.collection_name || t("Sans catégorie")}
                </div>

                <div>
                  <span
                    className={cn(
                      "inline-flex rounded-full px-2.5 py-1 text-[10px] font-semibold",
                      STATUS_CLASS[artwork.status],
                    )}
                  >
                    {t(STATUS_LABELS[artwork.status])}
                  </span>
                </div>

                <div className="text-xs font-semibold text-ink">{artwork.visit_count}</div>

                <div className="flex items-center gap-1 lg:justify-end">
                  {canViewAnalytics ? (
                    <Link
                      to={`/backoffice/museums/${museumId}/artworks/${artwork.id}/analytics`}
                      className="grid h-8 w-8 place-items-center rounded-lg text-ink-muted transition hover:bg-surface-muted hover:text-ink"
                      title={t("Analytics")}
                    >
                      <BarChart3 className="h-4 w-4" />
                    </Link>
                  ) : null}
                  {canUpdate ? (
                    <Link
                      to={`/backoffice/museums/${museumId}/artworks/${artwork.id}`}
                      className="grid h-8 w-8 place-items-center rounded-lg text-ink-muted transition hover:bg-surface-muted hover:text-ink"
                      title={t("Modifier")}
                    >
                      <Pencil className="h-4 w-4" />
                    </Link>
                  ) : null}
                  {canDelete ? (
                    <button
                      type="button"
                      onClick={() => void remove(artwork.id, artwork.title)}
                      className="grid h-8 w-8 place-items-center rounded-lg text-ink-muted transition hover:bg-red-500/10 hover:text-red-600"
                      title={t("Supprimer")}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {categoriesOpen ? (
        <CategoriesModal
          museumId={museumId}
          onClose={() => setCategoriesOpen(false)}
          onChanged={() => {
            void queryClient.invalidateQueries({ queryKey: ["collections", museumId] });
            void queryClient.invalidateQueries({ queryKey: ["artworks", museumId] });
          }}
        />
      ) : null}
    </div>
  );
}

function CategoriesModal({
  museumId,
  onClose,
  onChanged,
}: {
  museumId: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { t } = useI18n();
  const { confirm } = useConfirm();
  const queryClient = useQueryClient();
  const { data: collections, isLoading } = useCollections(museumId);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.collections.create({ museum_id: museumId, name, description });
      setName("");
      setDescription("");
      await queryClient.invalidateQueries({ queryKey: ["collections", museumId] });
      onChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Création impossible.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string, label: string) => {
    if (
      !(await confirm({
        message: t("Supprimer la catégorie « {{name}} » ? Les œuvres seront conservées sans catégorie.", { name: label }),
        destructive: true,
        confirmLabel: t("Supprimer"),
      }))
    ) {
      return;
    }
    try {
      await api.collections.remove(id);
      await queryClient.invalidateQueries({ queryKey: ["collections", museumId] });
      onChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Suppression impossible."));
    }
  };

  return (
    <Modal title={`${t("Catégories")} — ${t("Œuvres")}`} onClose={onClose}>
      <div className="space-y-5">
        {error ? <Notice title={t("Action impossible")}>{error}</Notice> : null}
        <form onSubmit={create} className="space-y-3">
          <Field label={t("Nouvelle catégorie")} required>
            <input
              className="input"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={t("Ex. Antiquités égyptiennes")}
              required
            />
          </Field>
          <Field label={t("Description")}>
            <input
              className="input"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder={t("Facultatif")}
            />
          </Field>
          <button type="submit" className="btn-primary" disabled={busy || !name.trim()}>
            <Plus className="h-4 w-4" />
            {busy ? t("Création…") : t("Ajouter la catégorie")}
          </button>
        </form>

        <div className="border-t border-line pt-4">
          {isLoading ? <Spinner label={t("Chargement…")} /> : null}
          <div className="space-y-1">
            {(collections ?? []).map((item) => (
              <div key={item.id} className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-surface-soft">
                <span className="grid h-7 w-7 place-items-center rounded-lg bg-surface-muted text-ink-muted">
                  <Shapes className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-ink">{item.name}</p>
                  <p className="text-[10px] text-ink-muted">{item.artworks_count} œuvre(s)</p>
                </div>
                <button
                  type="button"
                  onClick={() => void remove(item.id, item.name)}
                  className="grid h-7 w-7 place-items-center rounded-lg text-ink-muted hover:bg-red-500/10 hover:text-red-600"
                  aria-label={`Supprimer ${item.name}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
            {!isLoading && collections?.length === 0 ? (
              <p className="px-2 py-4 text-center text-xs text-ink-muted">{t("Aucune catégorie pour l'instant.")}</p>
            ) : null}
          </div>
        </div>
      </div>
    </Modal>
  );
}
