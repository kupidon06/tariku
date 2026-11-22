import { useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  FileText,
  FolderPlus,
  Image as ImageIcon,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import { EmptyState, Field, Modal, Notice, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { useCmsSiteForMuseum } from "@/lib/cms-hooks";
import type { CMSAsset, CMSFolder } from "@/lib/cms-types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useI18n } from "@/lib/i18n";
import { useConfirm } from "@/components/ConfirmDialog";

const KIND_LABELS: Record<string, string> = {
  IMAGE: "Image",
  VIDEO: "Vidéo",
  DOCUMENT: "Document",
  SVG: "SVG",
};

export function CmsMediaPage() {
  const { t } = useI18n();
  const { confirm } = useConfirm();
  const { museumId = "" } = useParams();
  const { data: site, isLoading: siteLoading } = useCmsSiteForMuseum(museumId);
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState("");
  const [folder, setFolder] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState<CMSAsset | null>(null);
  const [editForm, setEditForm] = useState({ title: "", alt: "", description: "" });
  const [folderOpen, setFolderOpen] = useState(false);
  const [folderName, setFolderName] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const { data: assetsData, isLoading, isError, error: queryError } = useQuery({
    queryKey: ["cms-assets", site?.id, search, kind, folder],
    queryFn: () => api.cms.assets(site!.id, kind || undefined),
    enabled: !!site?.id,
  });
  const { data: foldersData } = useQuery({
    queryKey: ["cms-folders", site?.id],
    queryFn: () => api.cms.folders(site!.id),
    enabled: !!site?.id,
  });

  const assets = useMemo(() => {
    let rows = assetsData?.results ?? [];
    if (search.trim()) {
      const value = search.trim().toLowerCase();
      rows = rows.filter((asset) =>
        [asset.title, asset.alt, asset.description, asset.file_url]
          .join(" ")
          .toLowerCase()
          .includes(value),
      );
    }
    if (folder) rows = rows.filter((asset) => asset.folder === folder);
    return rows;
  }, [assetsData, search, folder]);
  const folders: CMSFolder[] = foldersData?.results ?? [];

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["cms-assets", site?.id] });
    await queryClient.invalidateQueries({ queryKey: ["cms-folders", site?.id] });
  };

  const upload = async (files: FileList | null) => {
    if (!files?.length || !site) return;
    setError(null);
    try {
      for (const file of Array.from(files)) {
        await api.cms.uploadAsset(site.id, file, {
          title: file.name.replace(/\.[^.]+$/, ""),
        });
      }
      setNotice(t("{{count}} média(s) importé(s).", { count: files.length }));
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Import impossible."));
    } finally {
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const remove = async (asset: CMSAsset) => {
    if (!(await confirm({ message: t("Supprimer « {{name}} » ?", { name: asset.title || asset.alt || t("ce média") }), destructive: true, confirmLabel: t("Supprimer") }))) return;
    setError(null);
    try {
      await api.cms.deleteAsset(asset.id);
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Suppression impossible."));
    }
  };

  const openEdit = (asset: CMSAsset) => {
    setEditing(asset);
    setEditForm({
      title: asset.title,
      alt: asset.alt,
      description: asset.description,
    });
  };

  const saveEdit = async () => {
    if (!editing) return;
    setError(null);
    try {
      await api.cms.updateAsset(editing.id, editForm);
      setEditing(null);
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Enregistrement impossible."));
    }
  };

  const createFolder = async () => {
    if (!site || !folderName.trim()) return;
    setError(null);
    try {
      await api.cms.createFolder(site.id, { name: folderName.trim() });
      setFolderName("");
      setFolderOpen(false);
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Création du dossier impossible."));
    }
  };

  if (siteLoading) return <Spinner label={t("Ouverture de la médiathèque…")} />;
  if (!site) return <Notice title={t("Site CMS indisponible")}>{t("Aucun site CMS configuré.")}</Notice>;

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
          <p className="eyebrow mt-4">{t("CMS")}</p>
          <h1 className="display-title mt-2">{t("Médias")}</h1>
          <p className="mt-1 text-xs text-ink-muted">
            {assets.length} {t("média(s)")} · {site.name}
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" className="btn-secondary" onClick={() => setFolderOpen(true)}>
            <FolderPlus className="h-4 w-4" />
            {t("Dossier")}
          </button>
          <button type="button" className="btn-primary" onClick={() => inputRef.current?.click()}>
            <Upload className="h-4 w-4" />
            {t("Importer")}
          </button>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept="image/*,video/*,.pdf,.doc,.docx,.txt,.csv,.xlsx,.zip"
            className="hidden"
            onChange={(event) => void upload(event.target.files)}
          />
        </div>
      </div>

      {error ? <Notice title={t("Action impossible")} onDismiss={() => setError(null)}>{error}</Notice> : null}
      {notice ? <Notice kind="success" title={t("Médiathèque")} onDismiss={() => setNotice(null)}>{notice}</Notice> : null}

      <div className="flex flex-col gap-3 lg:flex-row">
        <div className="flex h-11 flex-1 items-center gap-2 rounded-xl border border-line bg-surface px-3">
          <Search className="h-4 w-4 text-ink-muted" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t("Rechercher un média…")}
            className="h-full flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-ink-muted"
          />
        </div>
        <select
          className="input h-11 w-full lg:w-44"
          value={kind}
          onChange={(event) => setKind(event.target.value)}
        >
          <option value="">{t("Tous les types")}</option>
          {Object.entries(KIND_LABELS).map(([value, label]) => (
            <option key={value} value={value}>{t(label)}</option>
          ))}
        </select>
        <select
          className="input h-11 w-full lg:w-56"
          value={folder}
          onChange={(event) => setFolder(event.target.value)}
        >
          <option value="">{t("Tous les dossiers")}</option>
          {folders.map((item) => (
            <option key={item.id} value={item.id}>{item.name}</option>
          ))}
        </select>
      </div>

      {isLoading ? <Spinner label={t("Chargement des médias…")} /> : null}
      {isError ? (
        <Notice title={t("Médias indisponibles")}>
          {queryError instanceof Error ? queryError.message : t("Impossible de charger les médias.")}
        </Notice>
      ) : null}

      {!isLoading && !isError && assets.length === 0 ? (
        <EmptyState
          icon={<ImageIcon className="h-6 w-6" />}
          title={t("Aucun média")}
          message={t("Importez des images, vidéos ou documents pour les utiliser dans le builder.")}
          action={
            <button type="button" className="btn-primary" onClick={() => inputRef.current?.click()}>
              <Upload className="h-4 w-4" />
              {t("Importer un média")}
            </button>
          }
        />
      ) : null}

      {assets.length ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {assets.map((asset) => (
            <div key={asset.id} className="group overflow-hidden rounded-2xl border border-line bg-surface">
              <button
                type="button"
                onClick={() => openEdit(asset)}
                className="block aspect-[4/3] w-full bg-surface-muted"
                title={t("Modifier les métadonnées")}
              >
                {asset.kind === "IMAGE" ? (
                  <img src={asset.file_url} alt={asset.alt} className="h-full w-full object-cover" />
                ) : (
                  <span className="grid h-full w-full place-items-center text-ink-muted">
                    {asset.kind === "VIDEO" ? <FilmIcon /> : <FileText className="h-8 w-8" />}
                  </span>
                )}
              </button>
              <div className="p-2.5">
                <div className="flex items-center gap-1.5">
                  <span className="rounded bg-surface-muted px-1.5 py-0.5 text-[8px] font-bold uppercase text-ink-muted">
                    {asset.kind}
                  </span>
                  {asset.folder_name ? (
                    <span className="truncate text-[9px] text-ink-muted">{asset.folder_name}</span>
                  ) : null}
                </div>
                <p className="mt-1 truncate text-[11px] font-semibold text-ink">
                  {asset.title || asset.alt || t("Sans titre")}
                </p>
                <div className="mt-1 flex items-center justify-between">
                  <span className="text-[9px] text-ink-muted">
                    {Math.round(asset.size / 1024)} {t("Ko")}
                  </span>
                  <button
                    type="button"
                    onClick={() => void remove(asset)}
                    className="text-ink-muted transition hover:text-red-600"
                    title={t("Supprimer")}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {editing ? (
        <Modal
          title={t("Métadonnées du média")}
          onClose={() => setEditing(null)}
          footer={
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setEditing(null)}>{t("Annuler")}</button>
              <button type="button" className="btn-primary" onClick={() => void saveEdit()}>{t("Enregistrer")}</button>
            </div>
          }
        >
          <div className="space-y-4">
            <Field label={t("Titre")}>
              <input className="input" value={editForm.title} onChange={(event) => setEditForm((current) => ({ ...current, title: event.target.value }))} />
            </Field>
            <Field label={t("Texte alternatif")}>
              <input className="input" value={editForm.alt} onChange={(event) => setEditForm((current) => ({ ...current, alt: event.target.value }))} />
            </Field>
            <Field label={t("Description")}>
              <textarea className="input min-h-24" value={editForm.description} onChange={(event) => setEditForm((current) => ({ ...current, description: event.target.value }))} />
            </Field>
            <p className="text-[10px] text-ink-muted">
              {editing.width && editing.height ? `${editing.width} × ${editing.height} px · ` : ""}
              {editing.mime}
            </p>
          </div>
        </Modal>
      ) : null}

      {folderOpen ? (
        <Modal
          title={t("Nouveau dossier")}
          onClose={() => setFolderOpen(false)}
          footer={
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setFolderOpen(false)}>{t("Annuler")}</button>
              <button type="button" className="btn-primary" onClick={() => void createFolder()} disabled={!folderName.trim()}>{t("Créer")}</button>
            </div>
          }
        >
          <Field label={t("Nom du dossier")} required>
            <input className="input" value={folderName} onChange={(event) => setFolderName(event.target.value)} autoFocus />
          </Field>
        </Modal>
      ) : null}
    </div>
  );
}

function FilmIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-8 w-8" fill="none" stroke="currentColor" strokeWidth="1.5">
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m10 9 5 3-5 3z" />
    </svg>
  );
}
