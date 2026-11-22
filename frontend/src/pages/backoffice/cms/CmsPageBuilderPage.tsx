import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import grapesjs from "grapesjs";
import "grapesjs/dist/css/grapes.min.css";
import {
  ArrowLeft,
  Eye,
  ImagePlus,
  Layers,
  Loader2,
  Plus,
  Monitor,
  Redo2,
  Rocket,
  Save,
  Settings,
  Smartphone,
  Tablet,
  Undo2,
  Upload,
} from "lucide-react";
import { Field, Modal, Notice, Spinner } from "@/components/ui";
import { BuilderAIWidget, type BuilderAIApplyMode } from "@/components/BuilderAIWidget";
import { api, ApiError } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { useCmsSiteForMuseum } from "@/lib/cms-hooks";
import type { CMSAsset, CMSPage } from "@/lib/cms-types";
import {
  BASE_CSS,
  BUILDER_BLOCKS,
  BUILDER_DEVICES,
  DEFAULT_HTML,
} from "./builderConfig";

type GrapesEditor = ReturnType<typeof grapesjs.init>;
type SaveState = "saved" | "dirty" | "saving" | "error" | "conflict";

const STATUS_LABELS: Record<string, string> = {
  DRAFT: "Brouillon",
  REVIEW: "En revue",
  PUBLISHED: "Publiée",
  SCHEDULED: "Programmée",
  ARCHIVED: "Archivée",
};

function assetToGrapes(asset: CMSAsset) {
  return {
    src: asset.file_url,
    name: asset.title || asset.alt || "Média",
    type: asset.kind === "VIDEO" ? "video" : "image",
    width: asset.width,
    height: asset.height,
    id: asset.id,
  };
}

function insertAsset(editor: GrapesEditor, asset: CMSAsset) {
  const selected = editor.getSelected();
  const html =
    asset.kind === "VIDEO"
      ? `<video controls src="${asset.file_url}" style="max-width:100%;border-radius:16px;"></video>`
      : `<img src="${asset.file_url}" alt="${(asset.alt || asset.title || "").replace(/"/g, "&quot;")}" style="max-width:100%;height:auto;border-radius:16px;" />`;
  const added = editor.addComponents(html);
  const component = Array.isArray(added) ? added[0] : added;
  if (selected && component) selected.append(component);
}

export function CmsPageBuilderPage() {
  const { museumId = "", pageId = "" } = useParams();
  const { t } = useI18n();
  const { data: site, isLoading: siteLoading } = useCmsSiteForMuseum(museumId);
  const [page, setPage] = useState<CMSPage | null>(null);
  const [assets, setAssets] = useState<CMSAsset[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [assetsOpen, setAssetsOpen] = useState(false);
  const [blockOpen, setBlockOpen] = useState(false);
  const [blockBusy, setBlockBusy] = useState(false);
  const [blockForm, setBlockForm] = useState({
    name: "",
    category: "Sélection",
    scope: "INDEPENDENT" as "INDEPENDENT" | "GLOBAL",
    html: "",
    css: "",
  });
  const [settingsForm, setSettingsForm] = useState({
    title: "",
    slug: "",
    meta_title: "",
    meta_description: "",
    robots_index: true,
    robots_follow: true,
    is_home: false,
  });

  const containerRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<GrapesEditor | null>(null);
  const pageRef = useRef<CMSPage | null>(null);
  const versionRef = useRef(1);
  const readyRef = useRef(false);
  const dirtyRef = useRef(false);
  const savingRef = useRef(false);
  const autoTimerRef = useRef<number | null>(null);
  const aiGuardRef = useRef(false);
  const assetsAddedRef = useRef<Set<string>>(new Set());
  const uploadRef = useRef<HTMLInputElement>(null);

  pageRef.current = page;

  useEffect(() => {
    if (!pageId) return;
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    api.cms
      .page(pageId)
      .then((data) => {
        if (cancelled) return;
        setPage(data);
        pageRef.current = data;
        versionRef.current = data.version;
        dirtyRef.current = false;
        readyRef.current = false;
        aiGuardRef.current = false;
        assetsAddedRef.current = new Set();
        setSaveState("saved");
        setSettingsForm({
          title: data.title,
          slug: data.slug,
          meta_title: data.meta_title,
          meta_description: data.meta_description,
          robots_index: data.robots_index,
          robots_follow: data.robots_follow,
          is_home: data.is_home,
        });
      })
      .catch((reason) => {
        if (!cancelled) {
          setLoadError(
            reason instanceof Error ? reason.message : "Impossible de charger la page.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [pageId]);

  useEffect(() => {
    if (!site?.id) return;
    let cancelled = false;
    api.cms
      .assets(site.id)
      .then((data) => {
        if (!cancelled) setAssets(data.results);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [site?.id]);

  const addAssetsToEditor = useCallback((list: CMSAsset[]) => {
    const editor = editorRef.current;
    if (!editor) return;
    const fresh = list.filter(
      (asset) =>
        (asset.kind === "IMAGE" || asset.kind === "VIDEO") &&
        !assetsAddedRef.current.has(asset.id),
    );
    if (!fresh.length) return;
    fresh.forEach((asset) => assetsAddedRef.current.add(asset.id));
    editor.AssetManager.add(fresh.map(assetToGrapes));
  }, []);

  useEffect(() => {
    addAssetsToEditor(assets);
  }, [assets, addAssetsToEditor]);

  const buildPayload = useCallback(() => {
    const editor = editorRef.current;
    if (!editor) return null;
    return {
      project_data: editor.getProjectData() as Record<string, unknown>,
      html: editor.getHtml(),
      css: editor.getCss(),
      version: versionRef.current,
    };
  }, []);

  const autosave = useCallback(async () => {
    if (aiGuardRef.current) return;
    if (!pageRef.current || savingRef.current || editorRef.current === null) return;
    if (!dirtyRef.current) return;
    const payload = buildPayload();
    if (!payload) return;
    savingRef.current = true;
    setSaveState("saving");
    try {
      const result = await api.cms.autosavePage(pageRef.current.id, payload);
      versionRef.current = result.version;
      dirtyRef.current = false;
      setPage((current) =>
        current ? { ...current, version: result.version, updated_at: result.updated_at } : current,
      );
      setSaveState("saved");
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 409) {
        setSaveState("conflict");
        setActionError("La page a été modifiée ailleurs. Rechargez pour éviter d’écraser les changements.");
      } else {
        setSaveState("error");
        setActionError(reason instanceof Error ? reason.message : "Sauvegarde impossible.");
      }
    } finally {
      savingRef.current = false;
    }
  }, [buildPayload]);

  const scheduleAutosave = useCallback(() => {
    if (autoTimerRef.current) window.clearTimeout(autoTimerRef.current);
    autoTimerRef.current = window.setTimeout(() => {
      void autosave();
    }, 1600);
  }, [autosave]);

  useEffect(() => {
    if (!page || !site || !containerRef.current || editorRef.current) return;
    if (!site.capabilities.edit) {
      setLoadError("Droits éditeur requis pour ouvrir le builder.");
      return;
    }

    const editor = grapesjs.init({
      container: containerRef.current,
      height: "100%",
      width: "auto",
      fromElement: false,
      storageManager: false,
      noticeOnUnload: false,
      undoManager: { trackSelection: false },
      deviceManager: { devices: BUILDER_DEVICES },
      assetManager: { assets: [] },
      blockManager: {},
      styleManager: {},
      layerManager: {},
      traitManager: {},
    });
    editorRef.current = editor;

    BUILDER_BLOCKS.forEach((block) => {
      editor.BlockManager.add(block.id, {
        label: block.label,
        category: block.category,
        media: block.media,
        content: block.content,
      });
    });

    try {
      const project = page.project_data as Record<string, unknown> | undefined;
      if (project && Object.keys(project).length) {
        editor.loadProjectData(project);
      } else {
        editor.setComponents(page.html || DEFAULT_HTML);
        editor.setStyle(page.css || BASE_CSS);
      }
    } catch {
      editor.setComponents(page.html || DEFAULT_HTML);
      editor.setStyle(page.css || BASE_CSS);
    }
    if (!(editor.getCss() || "").includes("tariku-base")) {
      editor.addStyle(BASE_CSS);
    }
    addAssetsToEditor(assets);
    void api.cms
      .blocks(site.id)
      .then((list) => {
        list.results.forEach((block) => {
          const global = block.scope === "GLOBAL";
          const instance = global
            ? crypto.randomUUID?.() ?? `block-${Date.now()}-${Math.random().toString(36).slice(2)}`
            : "";
          const content = global
            ? `<div class="cms-museum-placeholder" data-cms-global-block="${block.id}" data-cms-instance="${instance}"><strong>${block.name}</strong>${t("Bloc global synchronisé depuis la bibliothèque.")}</div>`
            : block.html || `<div class="cms-museum-placeholder"><strong>${block.name}</strong>${t("Bloc du site.")}</div>`;
          editor.BlockManager.add(`site-block-${block.id}`, {
            label: block.name,
            category: global ? t("Blocs globaux") : t("Blocs du site"),
            media:
              '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 8h10M7 12h7"/></svg>',
            content,
          });
          if (block.css) {
            try {
              editor.addStyle(block.css);
            } catch {
              /* CSS déjà présent ou invalide */
            }
          }
        });
      })
      .catch(() => undefined);
    const handleUpdate = () => {
      if (!readyRef.current) return;
      dirtyRef.current = true;
      setSaveState("dirty");
      // Une proposition IA doit toujours être relue et enregistrée explicitement.
      if (aiGuardRef.current) return;
      scheduleAutosave();
    };
    editor.on("update", handleUpdate);
    window.setTimeout(() => {
      readyRef.current = true;
    }, 500);

    return () => {
      if (autoTimerRef.current) window.clearTimeout(autoTimerRef.current);
      editor.off("update", handleUpdate);
      editorRef.current = null;
      editor.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page?.id, site?.id]);

  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!dirtyRef.current) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, []);

  const saveNow = async () => {
    if (!pageRef.current) return false;
    if (autoTimerRef.current) window.clearTimeout(autoTimerRef.current);
    const payload = buildPayload();
    if (!payload) return false;
    savingRef.current = true;
    setSaveState("saving");
    setActionError(null);
    try {
      const result = await api.cms.savePage(pageRef.current.id, {
        ...payload,
        note: "Sauvegarde depuis le builder",
      });
      versionRef.current = result.page.version;
      dirtyRef.current = false;
      aiGuardRef.current = false;
      setPage(result.page);
      pageRef.current = result.page;
      setSaveState("saved");
      setNotice("Page enregistrée.");
      return true;
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 409) {
        setSaveState("conflict");
        setActionError("Version obsolète : rechargez la page avant de sauvegarder.");
      } else {
        setSaveState("error");
        setActionError(reason instanceof Error ? reason.message : "Enregistrement impossible.");
      }
      return false;
    } finally {
      savingRef.current = false;
    }
  };

  const publish = async () => {
    if (!pageRef.current) return;
    const saved = await saveNow();
    if (!saved) return;
    try {
      const result = await api.cms.publishPage(pageRef.current.id);
      setPage(result.page);
      pageRef.current = result.page;
      versionRef.current = result.page.version;
      setNotice("Page publiée.");
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : "Publication impossible.");
    }
  };

  const preview = async () => {
    const saved = await saveNow();
    if (!saved) return;
    try {
      const result = await api.cms.previewPage(pageId);
      window.open(result.url, "_blank", "noopener,noreferrer");
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : "Prévisualisation impossible.");
    }
  };

  const openSettings = () => {
    if (!page) return;
    setSettingsForm({
      title: page.title,
      slug: page.slug,
      meta_title: page.meta_title,
      meta_description: page.meta_description,
      robots_index: page.robots_index,
      robots_follow: page.robots_follow,
      is_home: page.is_home,
    });
    setSettingsOpen(true);
  };

  const saveSettings = async () => {
    if (!page) return;
    setActionError(null);
    try {
      const updated = await api.cms.updatePage(page.id, settingsForm);
      setPage(updated);
      pageRef.current = updated;
      versionRef.current = updated.version;
      setSettingsOpen(false);
      setNotice(t("Réglages enregistrés."));
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : "Réglages impossibles.");
    }
  };

  const openBlockFromSelection = () => {
    const editor = editorRef.current;
    const selected = editor?.getSelected();
    if (!editor || !selected) {
      setActionError("Sélectionnez une section dans le canvas pour créer un bloc.");
      return;
    }
    setBlockForm({
      name: "",
      category: "Sélection",
      scope: "INDEPENDENT",
      html: selected.toHTML(),
      css: editor.getCss() || "",
    });
    setBlockOpen(true);
  };

  const saveBlockFromSelection = async () => {
    if (!site || !blockForm.name.trim()) return;
    setBlockBusy(true);
    setActionError(null);
    try {
      await api.cms.createBlock(site.id, blockForm);
      setBlockOpen(false);
      setNotice(t("Bloc enregistré dans la bibliothèque."));
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : "Création du bloc impossible.");
    } finally {
      setBlockBusy(false);
    }
  };

  const uploadMedia = async (files: FileList | null) => {
    if (!files?.length || !site) return;
    setActionError(null);
    try {
      for (const file of Array.from(files)) {
        const asset = await api.cms.uploadAsset(site.id, file, {
          title: file.name.replace(/\.[^.]+$/, ""),
        });
        setAssets((current) => [asset, ...current]);
        addAssetsToEditor([asset]);
      }
      setNotice("Média importé.");
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : "Import média impossible.");
    }
  };

  const insertSelectedAsset = (asset: CMSAsset) => {
    const editor = editorRef.current;
    if (!editor) return;
    insertAsset(editor, asset);
    setAssetsOpen(false);
  };

  const applyBuilderAI = (html: string, mode: BuilderAIApplyMode) => {
    const editor = editorRef.current;
    if (!editor || !html) return;
    aiGuardRef.current = true;
    if (mode === "replace") {
      editor.setComponents(html);
    } else {
      editor.addComponents(html);
    }
    dirtyRef.current = true;
    setSaveState("dirty");
    setNotice(t("Proposition IA appliquée. Vérifiez puis cliquez sur Enregistrer."));
  };

  const statusLabel = useMemo(() => {
    switch (saveState) {
      case "dirty":
        return "Modifications non enregistrées";
      case "saving":
        return "Enregistrement…";
      case "error":
        return "Erreur de sauvegarde";
      case "conflict":
        return "Conflit de version";
      default:
        return "Enregistré";
    }
  }, [saveState]);

  if (siteLoading || loading) return <Spinner label={t("Ouverture du Page Builder…")} />;
  if (loadError || !page || !site) {
    return (
      <div className="grid min-h-[100dvh] place-items-center bg-surface p-6">
        <div className="w-full max-w-lg">
          <Notice title={t("Builder indisponible")}>
            {loadError || "Page introuvable."}
          </Notice>
          <Link to={`/backoffice/museums/${museumId}/cms/pages`} className="btn-primary mt-4">
            {t("Retour aux pages")}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-[100dvh] min-h-[100dvh] flex-col bg-surface">
      <header className="flex flex-none flex-wrap items-center gap-2 border-b border-line bg-surface px-3 py-2.5 md:px-4">
        <Link
          to={`/backoffice/museums/${museumId}/cms/pages`}
          className="grid h-9 w-9 place-items-center rounded-lg border border-line text-ink-muted transition hover:text-ink"
          title={t("Retour aux pages")}
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-semibold text-ink">{page.title}</p>
          <p className="flex items-center gap-2 text-[10px] text-ink-muted">
            <span className="rounded-full bg-surface-muted px-2 py-0.5 font-semibold">
              {STATUS_LABELS[page.status] ?? page.status}
            </span>
            <span>{statusLabel}</span>
          </p>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => editorRef.current?.UndoManager.undo()}
            className="grid h-8 w-8 place-items-center rounded-lg border border-line text-ink-muted transition hover:text-ink"
            title={t("Annuler")}
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editorRef.current?.UndoManager.redo()}
            className="grid h-8 w-8 place-items-center rounded-lg border border-line text-ink-muted transition hover:text-ink"
            title={t("Rétablir")}
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="hidden items-center gap-1 rounded-lg border border-line p-1 sm:flex">
          <button
            type="button"
            onClick={() => editorRef.current?.setDevice("Desktop")}
            className="grid h-7 w-7 place-items-center rounded-md text-ink-muted hover:bg-surface-muted hover:text-ink"
            title="Desktop"
          >
            <Monitor className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editorRef.current?.setDevice("Tablet")}
            className="grid h-7 w-7 place-items-center rounded-md text-ink-muted hover:bg-surface-muted hover:text-ink"
            title="Tablet"
          >
            <Tablet className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editorRef.current?.setDevice("Mobile")}
            className="grid h-7 w-7 place-items-center rounded-md text-ink-muted hover:bg-surface-muted hover:text-ink"
            title="Mobile"
          >
            <Smartphone className="h-3.5 w-3.5" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => setAssetsOpen(true)}
          className="btn-secondary px-3 py-2"
          title={t("Médias")}
        >
          <ImagePlus className="h-4 w-4" />
          <span className="hidden md:inline">{t("Médias")}</span>
        </button>
        <button
          type="button"
          onClick={openSettings}
          className="btn-secondary px-3 py-2"
          title={t("Paramètres de la page")}
        >
          <Settings className="h-4 w-4" />
          <span className="hidden md:inline">{t("Réglages")}</span>
        </button>
        <BuilderAIWidget
          museumId={museumId}
          siteId={site.id}
          pageId={page.id}
          pageStatus={page.status}
          onApply={applyBuilderAI}
        />
        <button
          type="button"
          onClick={openBlockFromSelection}
          className="btn-secondary px-3 py-2"
          title={t("Enregistrer la sélection comme bloc")}
        >
          <Layers className="h-4 w-4" />
          <span className="hidden md:inline">{t("Bloc")}</span>
        </button>
        <button
          type="button"
          onClick={() => void preview()}
          className="btn-secondary px-3 py-2"
          title={t("Prévisualiser")}
        >
          <Eye className="h-4 w-4" />
          <span className="hidden md:inline">{t("Aperçu")}</span>
        </button>
        <button
          type="button"
          onClick={() => void saveNow()}
          disabled={saveState === "saving"}
          className="btn-secondary px-3 py-2"
          title={t("Enregistrer")}
        >
          {saveState === "saving" ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Save className="h-4 w-4" />
          )}
          <span className="hidden md:inline">{t("Enregistrer")}</span>
        </button>
        {site.capabilities.publish ? (
          <button type="button" onClick={() => void publish()} className="btn-primary px-3 py-2">
            <Rocket className="h-4 w-4" />
            <span className="hidden md:inline">{t("Publier")}</span>
          </button>
        ) : null}
      </header>

      {actionError ? (
        <div className="flex-none px-3 pt-2">
          <Notice title={t("Action impossible")} onDismiss={() => setActionError(null)}>
            {actionError}
          </Notice>
        </div>
      ) : null}
      {notice ? (
        <div className="flex-none px-3 pt-2">
          <Notice kind="success" title={t("Builder")} onDismiss={() => setNotice(null)}>
            {notice}
          </Notice>
        </div>
      ) : null}

      <div className="min-h-0 flex-1">
        <div ref={containerRef} className="cms-builder h-full w-full" />
      </div>

      <input
        ref={uploadRef}
        type="file"
        accept="image/*,video/*,.pdf"
        multiple
        className="hidden"
        onChange={(event) => {
          void uploadMedia(event.target.files);
          if (uploadRef.current) uploadRef.current.value = "";
        }}
      />

      <style>{`
        .cms-builder .gjs-pn-commands,
        .cms-builder .gjs-pn-options { display: none !important; }
        .cms-builder .gjs-pn-views-container { top: 0 !important; height: 100% !important; }
        .cms-builder .gjs-cv-canvas { top: 0 !important; height: 100% !important; }
        .cms-builder .gjs-pn-panel { background: rgb(var(--surface)); color: rgb(var(--ink)); }
        .cms-builder .gjs-block { border-radius: 10px; }
        .cms-builder .gjs-block-label { font-size: 11px; }
        .cms-builder .gjs-title { font-size: 11px; }
      `}</style>

      {assetsOpen ? (
        <Modal title={t("Médias du site")} onClose={() => setAssetsOpen(false)} wide>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-ink-muted">
              {t("Cliquez sur un média pour l’insérer dans la page.")}
            </p>
            <button
              type="button"
              onClick={() => uploadRef.current?.click()}
              className="btn-primary"
            >
              <Upload className="h-4 w-4" />
              {t("Importer")}
            </button>
          </div>
          {assets.length ? (
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {assets
                .filter((asset) => asset.kind === "IMAGE" || asset.kind === "VIDEO")
                .map((asset) => (
                  <button
                    key={asset.id}
                    type="button"
                    onClick={() => insertSelectedAsset(asset)}
                    className="overflow-hidden rounded-xl border border-line text-left transition hover:border-ink/30"
                  >
                    <span className="block aspect-[4/3] bg-surface-muted">
                      {asset.kind === "IMAGE" ? (
                        <img src={asset.file_url} alt={asset.alt} className="h-full w-full object-cover" />
                      ) : (
                        <span className="grid h-full w-full place-items-center text-[10px] font-semibold text-ink-muted">
                          {t("VIDÉO")}
                        </span>
                      )}
                    </span>
                    <span className="block truncate px-2 py-1.5 text-[10px] text-ink">
                      {asset.title || asset.alt || "Média"}
                    </span>
                  </button>
                ))}
            </div>
          ) : (
            <p className="mt-5 rounded-xl border border-dashed border-line p-6 text-center text-xs text-ink-muted">
              {t("Aucun média. Importez une image ou une vidéo.")}
            </p>
          )}
        </Modal>
      ) : null}

      {blockOpen ? (
        <Modal
          title={t("Enregistrer comme bloc")}
          onClose={() => setBlockOpen(false)}
          footer={
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setBlockOpen(false)}>
                {t("Annuler")}
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={() => void saveBlockFromSelection()}
                disabled={blockBusy || !blockForm.name.trim()}
              >
                {blockBusy ? t("Enregistrement…") : t("Enregistrer le bloc")}
              </button>
            </div>
          }
        >
          <div className="space-y-4">
            <Field label={t("Nom du bloc")} required>
              <input
                className="input"
                value={blockForm.name}
                onChange={(event) => setBlockForm((current) => ({ ...current, name: event.target.value }))}
                autoFocus
              />
            </Field>
            <Field label={t("Catégorie")}>
              <input
                className="input"
                value={blockForm.category}
                onChange={(event) => setBlockForm((current) => ({ ...current, category: event.target.value }))}
              />
            </Field>
            <Field label={t("Portée")}>
              <select
                className="input"
                value={blockForm.scope}
                onChange={(event) =>
                  setBlockForm((current) => ({
                    ...current,
                    scope: event.target.value as typeof blockForm.scope,
                  }))
                }
              >
                <option value="INDEPENDENT">{t("Indépendant")}</option>
                <option value="GLOBAL">{t("Global")}</option>
              </select>
            </Field>
            <p className="text-[10px] leading-relaxed text-ink-muted">
              Le HTML de la sélection et le CSS du canvas sont enregistrés dans la
              bibliothèque. Le bloc apparaîtra dans le builder à la prochaine ouverture.
            </p>
          </div>
        </Modal>
      ) : null}

      {settingsOpen ? (
        <Modal
          title={t("Paramètres de la page")}
          onClose={() => setSettingsOpen(false)}
          footer={
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setSettingsOpen(false)}>
                {t("Annuler")}
              </button>
              <button type="button" className="btn-primary" onClick={() => void saveSettings()}>
                {t("Enregistrer")}
              </button>
            </div>
          }
        >
          <div className="space-y-4">
            <Field label={t("Titre public")}>
              <input
                className="input"
                value={settingsForm.title}
                onChange={(event) =>
                  setSettingsForm((current) => ({ ...current, title: event.target.value }))
                }
              />
            </Field>
            <Field label="Slug" hint={t("La route publique sera synchronisée.")}>
              <input
                className="input font-mono"
                value={settingsForm.slug}
                onChange={(event) =>
                  setSettingsForm((current) => ({ ...current, slug: event.target.value }))
                }
              />
            </Field>
            <Field label="Meta title">
              <input
                className="input"
                value={settingsForm.meta_title}
                onChange={(event) =>
                  setSettingsForm((current) => ({ ...current, meta_title: event.target.value }))
                }
              />
            </Field>
            <Field label="Meta description">
              <textarea
                className="input min-h-20"
                value={settingsForm.meta_description}
                onChange={(event) =>
                  setSettingsForm((current) => ({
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
                  checked={settingsForm.robots_index}
                  onChange={(event) =>
                    setSettingsForm((current) => ({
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
                  checked={settingsForm.robots_follow}
                  onChange={(event) =>
                    setSettingsForm((current) => ({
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
                  checked={settingsForm.is_home}
                  onChange={(event) =>
                    setSettingsForm((current) => ({
                      ...current,
                      is_home: event.target.checked,
                    }))
                  }
                />
                {t("Page d’accueil")}
              </label>
            </div>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
