import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, BarChart3, Loader2, Plus, Save, ScanSearch, Trash2 } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { Field, Notice, Spinner } from "@/components/ui";
import {
  CKEditorField,
  insertMediaIntoEditor,
  type AIRewriteRequest,
} from "@/components/CKEditorField";
import { ArtworkMediaGallery } from "@/components/ArtworkMediaGallery";
import { useArtwork, useCollections } from "@/lib/hooks";
import { api } from "@/lib/api";
import type { Artwork, ArtworkMedia, ArtworkStatus } from "@/lib/types";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { useConfirm } from "@/components/ConfirmDialog";

const EMPTY = {
  title: "",
  collection_id: "",
  short_description: "",
  description: "",
  history: "",
  origin: "",
  period: "",
  creator: "",
  materials: "",
  dimensions: "",
  status: "PUBLISHED" as ArtworkStatus,
};

export function ArtworkFormPage() {
  const { museumId = "", artworkId } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const isNew = !artworkId;
  const { data: artwork, isLoading, isError, error } = useArtwork(artworkId);
  const { data: collections } = useCollections(museumId);
  const editorRef = useRef<any>(null);
  const { t } = useI18n();
  const { confirm } = useConfirm();

  const [form, setForm] = useState({ ...EMPTY });
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [indexingVisual, setIndexingVisual] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [showCategoryForm, setShowCategoryForm] = useState(false);
  const [categoryName, setCategoryName] = useState("");
  const [categoryBusy, setCategoryBusy] = useState(false);

  useEffect(() => {
    if (!artwork) return;
    setForm({
      title: artwork.title,
      collection_id: artwork.collection_id ?? "",
      short_description: artwork.short_description,
      description: artwork.description,
      history: artwork.history,
      origin: artwork.origin,
      period: artwork.period,
      creator: artwork.creator,
      materials: artwork.materials,
      dimensions: artwork.dimensions,
      status: artwork.status,
    });
  }, [artwork]);

  const set =
    (key: keyof typeof EMPTY) =>
    (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      setForm((current) => ({ ...current, [key]: event.target.value }));

  const updateArtworkCache = (updater: (current: Artwork) => Artwork) => {
    if (!artworkId) return;
    queryClient.setQueryData<Artwork>(["artwork", artworkId], (current) =>
      current ? updater(current) : current,
    );
  };

  const save = async () => {
    if (!form.title.trim()) {
      setFormError(t("Le nom de l'œuvre est requis."));
      return;
    }
    setSaving(true);
    setFormError(null);
    setNotice(null);
    try {
      const payload = {
        title: form.title.trim(),
        collection_id: form.collection_id || null,
        short_description: form.short_description,
        description: form.description,
        history: form.history,
        origin: form.origin,
        period: form.period,
        creator: form.creator,
        materials: form.materials,
        dimensions: form.dimensions,
        status: form.status,
      };
      if (isNew) {
        const created = await api.artworks.create({
          ...payload,
          museum_id: museumId,
        });
        await queryClient.invalidateQueries({ queryKey: ["artworks", museumId] });
        navigate(`/backoffice/museums/${museumId}/artworks/${created.id}`, { replace: true });
      } else if (artworkId) {
        await api.artworks.update(artworkId, payload);
        await queryClient.invalidateQueries({ queryKey: ["artwork", artworkId] });
        await queryClient.invalidateQueries({ queryKey: ["artworks", museumId] });
        setNotice(t("L'œuvre a été enregistrée."));
      }
    } catch (reason) {
      setFormError(reason instanceof Error ? reason.message : t("Enregistrement impossible."));
    } finally {
      setSaving(false);
    }
  };

  const createCategory = async () => {
    if (!categoryName.trim()) return;
    setCategoryBusy(true);
    try {
      const created = await api.collections.create({
        museum_id: museumId,
        name: categoryName.trim(),
      });
      await queryClient.invalidateQueries({ queryKey: ["collections", museumId] });
      setForm((current) => ({ ...current, collection_id: created.id }));
      setCategoryName("");
      setShowCategoryForm(false);
    } catch (reason) {
      setFormError(reason instanceof Error ? reason.message : t("Création de catégorie impossible."));
    } finally {
      setCategoryBusy(false);
    }
  };

  const rewriteSelectedText = async (payload: AIRewriteRequest) => {
    const response = await api.ai.rewriteText({
      museum_id: museumId,
      artwork_id: artworkId,
      text: payload.text,
      action: payload.action,
      target_language: payload.language,
    });
    return response.text;
  };

  const uploadOne = async (file: File) => {
    if (!artworkId) throw new Error(t("Enregistrez d'abord l'œuvre."));
    const item = await api.artworks.uploadMedia(artworkId, file, {
      title: file.name.replace(/\.[^.]+$/, ""),
      caption: file.name,
    });
    updateArtworkCache((current) => ({
      ...current,
      media: [...current.media, item],
      cover_url: current.cover_url ?? item.file_url,
    }));
    return item;
  };

  const insertMedia = (item: ArtworkMedia) => {
    insertMediaIntoEditor(editorRef.current, item);
  };

  const uploadMedia = async (files: File[]) => {
    if (!files.length || !artworkId) return;
    setUploading(true);
    setFormError(null);
    try {
      for (const file of files) {
        await uploadOne(file);
      }
    } catch (reason) {
      setFormError(reason instanceof Error ? reason.message : t("Import du média impossible."));
    } finally {
      setUploading(false);
    }
  };

  const indexVisual = async () => {
    if (!artworkId) return;
    setIndexingVisual(true);
    setFormError(null);
    try {
      const result = await api.artworks.indexVisual(artworkId);
      await queryClient.invalidateQueries({ queryKey: ["artwork", artworkId] });
      const indexed = t("{{count}} média(s) indexé(s)", { count: result.indexed });
      const failed = result.failed
        ? `, ${t("{{count}} échec(s)", { count: result.failed })}`
        : "";
      setNotice(`${indexed}${failed}.`);
    } catch (reason) {
      setFormError(reason instanceof Error ? reason.message : t("Indexation visuelle impossible."));
    } finally {
      setIndexingVisual(false);
    }
  };

  const reorderMedia = async (ids: string[]) => {
    if (!artworkId) return;
    try {
      const ordered = await api.artworks.reorderMedia(artworkId, ids);
      updateArtworkCache((current) => ({ ...current, media: ordered }));
    } catch (reason) {
      setFormError(reason instanceof Error ? reason.message : t("Réorganisation impossible."));
    }
  };

  const setCover = async (mediaId: string) => {
    if (!artworkId) return;
    try {
      await api.artworks.updateMedia(artworkId, mediaId, { is_cover: true });
      updateArtworkCache((current) => {
        const target = current.media.find((item) => item.id === mediaId);
        return {
          ...current,
          cover_url: target?.file_url ?? current.cover_url,
          media: current.media.map((item) => ({ ...item, is_cover: item.id === mediaId })),
        };
      });
    } catch (reason) {
      setFormError(reason instanceof Error ? reason.message : t("Mise à jour impossible."));
    }
  };

  const removeMedia = async (mediaId: string) => {
    if (!artworkId) return;
    if (
      !(await confirm({
        message: t("Supprimer ce média ?"),
        destructive: true,
        confirmLabel: t("Supprimer"),
      }))
    ) {
      return;
    }
    try {
      await api.artworks.removeMedia(artworkId, mediaId);
      updateArtworkCache((current) => {
        const nextMedia = current.media.filter((item) => item.id !== mediaId);
        return {
          ...current,
          media: nextMedia,
          cover_url: current.media.find((item) => item.id === mediaId)?.is_cover
            ? nextMedia.find((item) => item.kind === "IMAGE")?.file_url ?? null
            : current.cover_url,
        };
      });
    } catch (reason) {
      setFormError(reason instanceof Error ? reason.message : "Suppression impossible.");
    }
  };

  const removeArtwork = async () => {
    if (!artworkId || !artwork) return;
    if (
      !(await confirm({
        message: `${t("Supprimer l'œuvre")} « ${artwork.title} » ?`,
        destructive: true,
        confirmLabel: t("Supprimer"),
      }))
    ) {
      return;
    }
    try {
      await api.artworks.remove(artworkId);
      await queryClient.invalidateQueries({ queryKey: ["artworks", museumId] });
      navigate(`/backoffice/museums/${museumId}/artworks`, { replace: true });
    } catch (reason) {
      setFormError(reason instanceof Error ? reason.message : "Suppression impossible.");
    }
  };

  if (!isNew && isLoading) return <Spinner label={t("Chargement de l'œuvre…")} />;
  if (!isNew && (isError || !artwork)) {
    return (
      <Notice title={t("Œuvre indisponible")}>
        {error instanceof Error ? error.message : t("Cette œuvre est introuvable.")}
      </Notice>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link
            to={`/backoffice/museums/${museumId}/artworks`}
            className="inline-flex items-center gap-2 text-[11px] font-semibold text-ink-muted hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {t("Toutes les œuvres")}
          </Link>
          <p className="eyebrow mt-4">{t("Catalogue")}</p>
          <h1 className="display-title mt-2">
            {isNew ? t("Ajouter une œuvre") : t("Modifier l'œuvre")}
          </h1>
          <p className="mt-1 text-xs text-ink-muted">
            {t("Nom, catégorie, statut, description et médias.")}
          </p>
        </div>
        <button type="button" className="btn-primary" onClick={() => void save()} disabled={saving}>
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          {saving ? t("Enregistrement…") : isNew ? t("Créer l'œuvre") : t("Enregistrer")}
        </button>
      </div>

      {notice ? <Notice kind="success" title={t("Enregistré")}>{notice}</Notice> : null}
      {formError ? <Notice title={t("Action impossible")}>{formError}</Notice> : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="order-2 space-y-6 lg:order-1">
          <section className="card p-5 md:p-6">
            <h2 className="text-sm font-semibold text-ink">{t("Informations")}</h2>
            <div className="mt-4">
              <Field label={t("Nom de l'œuvre")} required>
                <input
                  className="input"
                  value={form.title}
                  onChange={set("title")}
                  placeholder={t("Ex. Masque rituel")}
                  autoFocus={isNew}
                />
              </Field>
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Field label={t("Accroche")} hint={t("Résumé court affiché dans les listes.")}>
                <input
                  className="input"
                  value={form.short_description}
                  onChange={set("short_description")}
                  maxLength={300}
                  placeholder={t("Ex. Masque cérémoniel en bois sculpté")}
                />
              </Field>
              <Field label={t("Créateur")}>
                <input
                  className="input"
                  value={form.creator}
                  onChange={set("creator")}
                  placeholder={t("Artiste ou atelier, si connu")}
                />
              </Field>
              <Field label={t("Période")}>
                <input
                  className="input"
                  value={form.period}
                  onChange={set("period")}
                  placeholder={t("Ex. XIXe siècle")}
                />
              </Field>
              <Field label={t("Matériaux")}>
                <input
                  className="input"
                  value={form.materials}
                  onChange={set("materials")}
                  placeholder={t("Bois, pigments…")}
                />
              </Field>
              <Field label={t("Dimensions")}>
                <input
                  className="input"
                  value={form.dimensions}
                  onChange={set("dimensions")}
                  placeholder={t("H × L × P")}
                />
              </Field>
              <Field label={t("Provenance")}>
                <input
                  className="input"
                  value={form.origin}
                  onChange={set("origin")}
                  placeholder={t("Origine ou lieu de collecte")}
                />
              </Field>
            </div>
            <div className="mt-4">
              <Field label={t("Contexte historique")}>
                <textarea
                  className="input min-h-[92px] resize-y"
                  value={form.history}
                  onChange={set("history")}
                  placeholder={t("Contexte documenté, sources et précautions.")}
                />
              </Field>
            </div>
          </section>


          <section className="card p-5 md:p-6">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-ink">{t("Description")}</h2>
                <p className="mt-1 text-[11px] text-ink-muted">
                  {t("Sélectionnez du texte puis clic droit pour le reformuler avec l'assistant IA.")}
                </p>
              </div>
            </div>
            <div className="mt-4">
              <CKEditorField
                value={form.description}
                onChange={(value) => setForm((current) => ({ ...current, description: value }))}
                onUpload={uploadOne}
                onReady={(editor) => {
                  editorRef.current = editor;
                }}
                uploadEnabled={!isNew}
                onAIRewrite={rewriteSelectedText}
              />
            </div>
          </section>

          <section className="card p-5 md:p-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h2 className="text-sm font-semibold text-ink">{t("Médias")}</h2>
                <p className="mt-1 text-[11px] text-ink-muted">
                  {t("Cette galerie est indépendante du contenu de la description. L'index visuel est mis à jour automatiquement après chaque ajout, modification ou suppression.")}
                </p>
              </div>
              {!isNew && artworkId ? (
                <div className="flex items-center gap-3">
                  <span className="text-[10px] font-medium text-ink-muted">
                    {artwork?.media.filter((item) => item.embedding_ready).length ?? 0}/
                    {artwork?.media.filter((item) => item.kind === "IMAGE" || item.kind === "PANORAMA").length ?? 0}{" "}
                    {t("image(s) indexée(s)")}
                  </span>
                  <button
                    type="button"
                    className="btn-secondary shrink-0"
                    onClick={() => void indexVisual()}
                    disabled={indexingVisual}
                  >
                    {indexingVisual ? <Loader2 className="h-4 w-4 animate-spin" /> : <ScanSearch className="h-4 w-4" />}
                    {indexingVisual ? t("Indexation…") : t("Réindexer")}
                  </button>
                </div>
              ) : null}
            </div>
            <div className="mt-4">
              {isNew ? (
                <div className="rounded-xl border border-dashed border-line bg-surface-soft px-4 py-8 text-center">
                  <p className="text-xs text-ink-muted">
                    {t("Enregistrez d'abord l'œuvre pour importer des médias.")}
                  </p>
                </div>
              ) : (
                <ArtworkMediaGallery
                  media={artwork?.media ?? []}
                  uploading={uploading}
                  onUpload={uploadMedia}
                  onRemove={removeMedia}
                  onCover={setCover}
                  onInsert={insertMedia}
                  onReorder={reorderMedia}
                />
              )}
            </div>
          </section>
        </div>

        <aside className="order-1 space-y-6 lg:order-2">
          <section className="card p-5">
            <h2 className="text-sm font-semibold text-ink">{t("Organisation")}</h2>
            <div className="mt-4 space-y-4">
              <div>
                <span className="field-label">{t("Catégorie")}</span>
                <div className="flex gap-2">
                  <select className="input" value={form.collection_id} onChange={set("collection_id")}>
                    <option value="">{t("Sans catégorie")}</option>
                    {(collections ?? []).map((collection) => (
                      <option key={collection.id} value={collection.id}>
                        {collection.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setShowCategoryForm((value) => !value)}
                    className="grid h-[42px] w-[42px] shrink-0 place-items-center rounded-xl border border-line bg-surface text-ink-muted transition hover:text-ink"
                    aria-label={t("Nouvelle catégorie")}
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
                {showCategoryForm ? (
                  <div className="mt-2 flex gap-2">
                    <input
                      className="input h-9"
                      value={categoryName}
                      onChange={(event) => setCategoryName(event.target.value)}
                      placeholder={t("Nom de la catégorie")}
                    />
                    <button
                      type="button"
                      className="btn-primary shrink-0 px-3 py-1.5"
                      onClick={() => void createCategory()}
                      disabled={categoryBusy || !categoryName.trim()}
                    >
                      {categoryBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : t("Ajouter")}
                    </button>
                  </div>
                ) : null}
              </div>

              <Field label={t("Statut")}>
                <select className="input" value={form.status} onChange={set("status")}>
                  <option value="DRAFT">{t("Brouillon")}</option>
                  <option value="PUBLISHED">{t("Publiée")}</option>
                  <option value="ARCHIVED">{t("Archivée")}</option>
                </select>
              </Field>
            </div>
          </section>

          {!isNew ? (
            <button
              type="button"
              onClick={() => void removeArtwork()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-red-200 px-4 py-2.5 text-xs font-semibold text-red-600 transition hover:bg-red-50 dark:border-red-500/20 dark:hover:bg-red-500/10"
            >
              <Trash2 className="h-4 w-4" />
              {t("Supprimer l'œuvre")}
            </button>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
