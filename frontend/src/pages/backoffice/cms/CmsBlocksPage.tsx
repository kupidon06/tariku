import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Blocks, Globe2, Lock, Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { EmptyState, Field, Modal, Notice, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { useCmsSiteForMuseum } from "@/lib/cms-hooks";
import type { CMSBlock } from "@/lib/cms-types";
import { useI18n } from "@/lib/i18n";
import { useConfirm } from "@/components/ConfirmDialog";

const EMPTY: {
  name: string;
  category: string;
  scope: "INDEPENDENT" | "GLOBAL";
  html: string;
  css: string;
} = { name: "", category: "Personnalisé", scope: "INDEPENDENT", html: "", css: "" };

export function CmsBlocksPage() {
  const { t } = useI18n();
  const { confirm } = useConfirm();
  const { museumId = "" } = useParams();
  const { data: site, isLoading: siteLoading } = useCmsSiteForMuseum(museumId);
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<CMSBlock | null>(null);
  const [form, setForm] = useState({ ...EMPTY });

  const { data, isLoading, isError, error: queryError } = useQuery({
    queryKey: ["cms-blocks", site?.id],
    queryFn: () => api.cms.blocks(site!.id),
    enabled: !!site?.id,
  });
  const blocks = data?.results ?? [];
  const customCount = useMemo(() => blocks.filter((block) => !block.is_system).length, [blocks]);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["cms-blocks", site?.id] });

  const openCreate = () => {
    setEditing(null);
    setForm({ ...EMPTY, category: t("Personnalisé") });
    setOpen(true);
  };
  const openEdit = (block: CMSBlock) => {
    setEditing(block);
    setForm({
      name: block.name,
      category: block.category,
      scope: block.scope,
      html: block.html,
      css: block.css,
    });
    setOpen(true);
  };

  const save = async () => {
    if (!site || !form.name.trim()) return;
    setError(null);
    try {
      if (editing) {
        await api.cms.updateBlock(editing.id, form);
        setNotice(t("Bloc mis à jour."));
      } else {
        await api.cms.createBlock(site.id, form);
        setNotice(t("Bloc créé."));
      }
      setOpen(false);
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Enregistrement impossible."));
    }
  };

  const remove = async (block: CMSBlock) => {
    if (!(await confirm({ message: t("Supprimer le bloc « {{name}} » ?", { name: block.name }), destructive: true, confirmLabel: t("Supprimer") }))) return;
    setError(null);
    try {
      await api.cms.deleteBlock(block.id);
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Suppression impossible."));
    }
  };

  const sync = async (block: CMSBlock) => {
    setError(null);
    try {
      const result = await api.cms.syncBlock(block.id);
      setNotice(t("Bloc synchronisé — version {{version}}.", { version: result.version }));
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Synchronisation impossible."));
    }
  };

  if (siteLoading || isLoading) return <Spinner label={t("Chargement des blocs…")} />;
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
          <h1 className="display-title mt-2">{t("Blocs")}</h1>
          <p className="mt-1 text-xs text-ink-muted">
            {customCount} {t("bloc(s) personnalisé(s)")} · {blocks.length - customCount} {t("bloc(s) système")}
          </p>
        </div>
        <button type="button" className="btn-primary" onClick={openCreate}>
          <Plus className="h-4 w-4" />
          {t("Nouveau bloc")}
        </button>
      </div>

      {error ? <Notice title={t("Action impossible")} onDismiss={() => setError(null)}>{error}</Notice> : null}
      {notice ? <Notice kind="success" title={t("Blocs")} onDismiss={() => setNotice(null)}>{notice}</Notice> : null}
      {isError ? <Notice title={t("Blocs indisponibles")}>{queryError instanceof Error ? queryError.message : t("Impossible de charger les blocs.")}</Notice> : null}

      {blocks.length === 0 ? (
        <EmptyState
          icon={<Blocks className="h-6 w-6" />}
          title={t("Aucun bloc")}
          message={t("Créez un bloc réutilisable ou enregistrez une sélection depuis le builder.")}
          action={<button type="button" className="btn-primary" onClick={openCreate}><Plus className="h-4 w-4" />{t("Créer un bloc")}</button>}
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {blocks.map((block) => (
            <div key={block.id} className="card p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[9px] font-semibold text-ink-muted">{block.category}</span>
                    {block.scope === "GLOBAL" ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-blue-500/10 px-2 py-0.5 text-[9px] font-semibold text-blue-600 dark:text-blue-400">
                        <Globe2 className="h-2.5 w-2.5" /> {t("Global")}
                      </span>
                    ) : null}
                    {block.is_system ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-surface-muted px-2 py-0.5 text-[9px] font-semibold text-ink-muted">
                        <Lock className="h-2.5 w-2.5" /> {t("Système")}
                      </span>
                    ) : null}
                  </div>
                  <h2 className="mt-2 truncate text-sm font-semibold text-ink">{block.name}</h2>
                  <p className="mt-1 text-[10px] text-ink-muted">
                    {block.usage_count} {t("utilisation(s)")} · v{block.version}
                  </p>
                </div>
                {!block.is_system ? (
                  <div className="flex shrink-0 gap-1">
                    <button type="button" onClick={() => openEdit(block)} className="grid h-8 w-8 place-items-center rounded-lg border border-line text-ink-muted hover:text-ink" title={t("Modifier")}>
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    {block.scope === "GLOBAL" ? (
                      <button type="button" onClick={() => void sync(block)} className="grid h-8 w-8 place-items-center rounded-lg border border-line text-ink-muted hover:text-ink" title={t("Synchroniser")}>
                        <RefreshCw className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                    <button type="button" onClick={() => void remove(block)} className="grid h-8 w-8 place-items-center rounded-lg border border-line text-red-600 hover:bg-red-500/10" title={t("Supprimer")}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : null}
              </div>
              <p className="mt-3 line-clamp-3 text-[11px] leading-relaxed text-ink-muted">
                {block.html.replace(/<[^>]+>/g, " ").slice(0, 180) || t("Bloc sans contenu.")}
              </p>
            </div>
          ))}
        </div>
      )}

      {open ? (
        <Modal
          title={editing ? t("Modifier le bloc") : t("Nouveau bloc")}
          onClose={() => setOpen(false)}
          wide
          footer={
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>{t("Annuler")}</button>
              <button type="button" className="btn-primary" onClick={() => void save()} disabled={!form.name.trim()}>{t("Enregistrer")}</button>
            </div>
          }
        >
          <div className="space-y-4">
            <div className="grid gap-3 md:grid-cols-2">
              <Field label={t("Nom")} required>
                <input className="input" value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} autoFocus />
              </Field>
              <Field label={t("Catégorie")}>
                <input className="input" value={form.category} onChange={(event) => setForm((current) => ({ ...current, category: event.target.value }))} />
              </Field>
            </div>
            <Field label={t("Portée")}>
              <select className="input" value={form.scope} onChange={(event) => setForm((current) => ({ ...current, scope: event.target.value as typeof form.scope }))}>
                <option value="INDEPENDENT">{t("Indépendant — chaque insertion est modifiable")}</option>
                <option value="GLOBAL">{t("Global — synchronisé sur toutes les pages")}</option>
              </select>
            </Field>
            <Field label={t("HTML")} hint={t("Le HTML est réutilisé dans le builder. Utilisez des classes CSS pour le style.")}>
              <textarea className="input min-h-36 font-mono text-[11px]" value={form.html} onChange={(event) => setForm((current) => ({ ...current, html: event.target.value }))} />
            </Field>
            <Field label={t("CSS")}>
              <textarea className="input min-h-28 font-mono text-[11px]" value={form.css} onChange={(event) => setForm((current) => ({ ...current, css: event.target.value }))} />
            </Field>
            {form.scope === "GLOBAL" ? (
              <p className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-[11px] text-blue-700 dark:border-blue-500/20 dark:bg-blue-500/10 dark:text-blue-300">
                {t("Un bloc global inséré dans une page est un placeholder. Modifier ce bloc puis cliquer sur « Synchroniser » met à jour toutes les pages sans les réécrire.")}
              </p>
            ) : null}
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
