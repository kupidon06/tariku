import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, ChevronDown, ChevronUp, Eye, EyeOff, GripVertical, Link2, Plus, Trash2 } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Field, Modal, Notice, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { useCmsSiteForMuseum } from "@/lib/cms-hooks";
import type { CMSMenu, CMSMenuItem } from "@/lib/cms-types";
import { useI18n } from "@/lib/i18n";
import { useConfirm } from "@/components/ConfirmDialog";

const LOCATION_LABELS = {
  HEADER: "Header",
  FOOTER: "Footer",
  SIDEBAR: "Sidebar",
};

export function CmsNavigationPage() {
  const { t } = useI18n();
  const { confirm } = useConfirm();
  const { museumId = "" } = useParams();
  const { data: site, isLoading: siteLoading } = useCmsSiteForMuseum(museumId);
  const queryClient = useQueryClient();
  const [selectedMenuId, setSelectedMenuId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuForm, setMenuForm] = useState({ name: "", location: "HEADER" as keyof typeof LOCATION_LABELS });
  const [itemOpen, setItemOpen] = useState(false);
  const [itemForm, setItemForm] = useState({
    label: "",
    type: "URL" as "PAGE" | "ROUTE" | "URL",
    parent: "",
    page: "",
    url: "",
    target: "_self" as "_self" | "_blank",
  });
  const [dragged, setDragged] = useState<string | null>(null);

  const { data: menusData, isLoading } = useQuery({
    queryKey: ["cms-menus", site?.id],
    queryFn: () => api.cms.menus(site!.id),
    enabled: !!site?.id,
  });
  const menus = menusData?.results ?? [];
  const selectedMenu = menus.find((menu) => menu.id === selectedMenuId) ?? menus[0] ?? null;

  const { data: itemsData } = useQuery({
    queryKey: ["cms-menu-items", selectedMenu?.id],
    queryFn: () => api.cms.menuItems(selectedMenu!.id),
    enabled: !!selectedMenu?.id,
  });
  const { data: pagesData } = useQuery({
    queryKey: ["cms-pages", site?.id, "nav-picker"],
    queryFn: () => api.cms.pages(site!.id),
    enabled: !!site?.id,
  });
  const { data: routesData } = useQuery({
    queryKey: ["cms-routes", site?.id, "nav-picker"],
    queryFn: () => api.cms.routes(site!.id),
    enabled: !!site?.id,
  });
  const items = itemsData?.results ?? [];
  const pages = pagesData?.results ?? [];
  const routes = routesData?.results ?? [];

  const ordered = useMemo(() => {
    const byParent = new Map<string | null, CMSMenuItem[]>();
    items.forEach((item) => {
      const list = byParent.get(item.parent) ?? [];
      list.push(item);
      byParent.set(item.parent, list);
    });
    const out: { item: CMSMenuItem; depth: number }[] = [];
    const walk = (parent: string | null, depth: number) => {
      (byParent.get(parent) ?? []).forEach((item) => {
        out.push({ item, depth });
        walk(item.id, depth + 1);
      });
    };
    walk(null, 0);
    return out;
  }, [items]);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["cms-menus", site?.id] });
    if (selectedMenu) {
      void queryClient.invalidateQueries({ queryKey: ["cms-menu-items", selectedMenu.id] });
    }
  };

  const createMenu = async () => {
    if (!site || !menuForm.name.trim()) return;
    setError(null);
    try {
      const menu = await api.cms.createMenu(site.id, menuForm);
      setSelectedMenuId(menu.id);
      setMenuOpen(false);
      setMenuForm({ name: "", location: "HEADER" });
      setNotice(t("Menu créé."));
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Création du menu impossible."));
    }
  };

  const addItem = async () => {
    if (!selectedMenu || !itemForm.label.trim()) return;
    setError(null);
    try {
      await api.cms.createMenuItem(selectedMenu.id, {
        label: itemForm.label.trim(),
        type: itemForm.type,
        parent: itemForm.parent || null,
        page: itemForm.type === "PAGE" ? itemForm.page || null : null,
        route: itemForm.type === "ROUTE" ? itemForm.page || null : null,
        url: itemForm.type === "URL" ? itemForm.url : "",
        target: itemForm.target,
      });
      setItemOpen(false);
      setItemForm({ label: "", type: "URL", parent: "", page: "", url: "", target: "_self" });
      setNotice(t("Élément ajouté."));
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Ajout impossible."));
    }
  };

  const toggleVisible = async (item: CMSMenuItem) => {
    await api.cms.updateMenuItem(item.id, { is_visible: !item.is_visible });
    await refresh();
  };

  const removeItem = async (item: CMSMenuItem) => {
    if (!(await confirm({ message: t("Supprimer « {{label}} » ?", { label: item.label }), destructive: true, confirmLabel: t("Supprimer") }))) return;
    await api.cms.deleteMenuItem(item.id);
    await refresh();
  };

  const reorder = async (next: CMSMenuItem[]) => {
    if (!selectedMenu) return;
    await api.cms.reorderMenuItems(selectedMenu.id, next.map((item) => item.id));
    await refresh();
  };

  const move = async (index: number, direction: -1 | 1) => {
    const next = [...ordered];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    await reorder(next.map((entry) => entry.item));
  };

  const dropOn = async (targetIndex: number) => {
    if (!dragged) return;
    const sourceIndex = ordered.findIndex((entry) => entry.item.id === dragged);
    if (sourceIndex < 0 || sourceIndex === targetIndex) {
      setDragged(null);
      return;
    }
    const next = [...ordered];
    const [moved] = next.splice(sourceIndex, 1);
    next.splice(targetIndex, 0, moved);
    setDragged(null);
    await reorder(next.map((entry) => entry.item));
  };

  if (siteLoading || isLoading) return <Spinner label={t("Chargement de la navigation…")} />;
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
          <h1 className="display-title mt-2">{t("Navigation")}</h1>
          <p className="mt-1 text-xs text-ink-muted">{t("Menus Header, Footer et Sidebar du site.")}</p>
        </div>
        <button type="button" className="btn-primary" onClick={() => setMenuOpen(true)}>
          <Plus className="h-4 w-4" />
          {t("Nouveau menu")}
        </button>
      </div>

      {error ? <Notice title={t("Action impossible")} onDismiss={() => setError(null)}>{error}</Notice> : null}
      {notice ? <Notice kind="success" title={t("Navigation")} onDismiss={() => setNotice(null)}>{notice}</Notice> : null}

      {menus.length === 0 ? (
        <div className="card p-8 text-center">
          <Link2 className="mx-auto h-8 w-8 text-ink-muted" />
          <p className="mt-3 text-sm font-semibold text-ink">{t("Aucun menu")}</p>
          <p className="mt-1 text-xs text-ink-muted">{t("Créez un menu Header ou Footer pour le site.")}</p>
          <button type="button" className="btn-primary mt-4" onClick={() => setMenuOpen(true)}><Plus className="h-4 w-4" />{t("Créer un menu")}</button>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
          <aside className="card h-fit p-3">
            <p className="px-2 pb-2 text-[10px] font-bold uppercase tracking-wide text-ink-muted">{t("Menus")}</p>
            <div className="space-y-1">
              {menus.map((menu) => (
                <button
                  key={menu.id}
                  type="button"
                  onClick={() => setSelectedMenuId(menu.id)}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition ${selectedMenu?.id === menu.id ? "bg-surface-muted font-semibold text-ink" : "text-ink-muted hover:bg-surface-soft hover:text-ink"}`}
                >
                  <span className="truncate">{menu.name}</span>
                  <span className="text-[9px] uppercase">{LOCATION_LABELS[menu.location]}</span>
                </button>
              ))}
            </div>
          </aside>

          <section className="card p-4 md:p-5">
            {selectedMenu ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-ink">{selectedMenu.name}</h2>
                    <p className="text-[10px] text-ink-muted">{LOCATION_LABELS[selectedMenu.location]} · {ordered.length} {t("élément(s)")}</p>
                  </div>
                  <button type="button" className="btn-primary" onClick={() => setItemOpen(true)}>
                    <Plus className="h-4 w-4" />
                    {t("Ajouter un élément")}
                  </button>
                </div>

                <div className="mt-4 space-y-1">
                  {ordered.map(({ item, depth }, index) => (
                    <div
                      key={item.id}
                      draggable
                      onDragStart={() => setDragged(item.id)}
                      onDragOver={(event) => event.preventDefault()}
                      onDrop={() => void dropOn(index)}
                      className="flex items-center gap-2 rounded-lg border border-line bg-surface px-2.5 py-2"
                      style={{ marginLeft: `${depth * 22}px` }}
                    >
                      <GripVertical className="h-3.5 w-3.5 shrink-0 cursor-grab text-ink-muted/60" />
                      <div className="min-w-0 flex-1">
                        <p className={`truncate text-xs ${item.is_visible ? "font-semibold text-ink" : "text-ink-muted line-through"}`}>{item.label}</p>
                        <p className="truncate text-[9px] text-ink-muted">
                          {item.type === "URL" ? item.url : item.type} · {item.target}
                        </p>
                      </div>
                      <button type="button" onClick={() => void move(index, -1)} className="grid h-7 w-7 place-items-center rounded-md text-ink-muted hover:bg-surface-muted hover:text-ink" title={t("Monter")}>
                        <ChevronUp className="h-3.5 w-3.5" />
                      </button>
                      <button type="button" onClick={() => void move(index, 1)} className="grid h-7 w-7 place-items-center rounded-md text-ink-muted hover:bg-surface-muted hover:text-ink" title={t("Descendre")}>
                        <ChevronDown className="h-3.5 w-3.5" />
                      </button>
                      <button type="button" onClick={() => void toggleVisible(item)} className="grid h-7 w-7 place-items-center rounded-md text-ink-muted hover:bg-surface-muted hover:text-ink" title={item.is_visible ? t("Masquer") : t("Afficher")}>
                        {item.is_visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                      </button>
                      <button type="button" onClick={() => void removeItem(item)} className="grid h-7 w-7 place-items-center rounded-md text-red-600 hover:bg-red-500/10" title={t("Supprimer")}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                  {ordered.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-line p-6 text-center text-xs text-ink-muted">
                      {t("Aucun élément. Ajoutez un lien vers une page, une route ou une URL externe.")}
                    </p>
                  ) : null}
                </div>
              </>
            ) : null}
          </section>
        </div>
      )}

      {menuOpen ? (
        <Modal
          title={t("Nouveau menu")}
          onClose={() => setMenuOpen(false)}
          footer={
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setMenuOpen(false)}>{t("Annuler")}</button>
              <button type="button" className="btn-primary" onClick={() => void createMenu()} disabled={!menuForm.name.trim()}>{t("Créer")}</button>
            </div>
          }
        >
          <div className="space-y-4">
            <Field label={t("Nom")} required>
              <input className="input" value={menuForm.name} onChange={(event) => setMenuForm((current) => ({ ...current, name: event.target.value }))} autoFocus />
            </Field>
            <Field label={t("Emplacement")}>
              <select className="input" value={menuForm.location} onChange={(event) => setMenuForm((current) => ({ ...current, location: event.target.value as keyof typeof LOCATION_LABELS }))}>
                {Object.entries(LOCATION_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </Field>
          </div>
        </Modal>
      ) : null}

      {itemOpen ? (
        <Modal
          title={t("Nouvel élément de menu")}
          onClose={() => setItemOpen(false)}
          footer={
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setItemOpen(false)}>{t("Annuler")}</button>
              <button type="button" className="btn-primary" onClick={() => void addItem()} disabled={!itemForm.label.trim()}>{t("Ajouter")}</button>
            </div>
          }
        >
          <div className="space-y-4">
            <Field label={t("Libellé")} required>
              <input className="input" value={itemForm.label} onChange={(event) => setItemForm((current) => ({ ...current, label: event.target.value }))} autoFocus />
            </Field>
            <Field label={t("Type")}>
              <select className="input" value={itemForm.type} onChange={(event) => setItemForm((current) => ({ ...current, type: event.target.value as typeof itemForm.type }))}>
                <option value="URL">{t("Lien externe")}</option>
                <option value="PAGE">{t("Page CMS")}</option>
                <option value="ROUTE">{t("Route CMS")}</option>
              </select>
            </Field>
            {itemForm.type === "URL" ? (
              <Field label={t("URL")}>
                <input className="input" value={itemForm.url} onChange={(event) => setItemForm((current) => ({ ...current, url: event.target.value }))} placeholder={t("https://… ou /m/miit")} />
              </Field>
            ) : null}
            {itemForm.type === "PAGE" ? (
              <Field label={t("Page")}>
                <select className="input" value={itemForm.page} onChange={(event) => setItemForm((current) => ({ ...current, page: event.target.value }))}>
                  <option value="">{t("Choisir une page…")}</option>
                  {pages.map((page) => <option key={page.id} value={page.id}>{page.title}</option>)}
                </select>
              </Field>
            ) : null}
            {itemForm.type === "ROUTE" ? (
              <Field label={t("Route")}>
                <select className="input" value={itemForm.page} onChange={(event) => setItemForm((current) => ({ ...current, page: event.target.value }))}>
                  <option value="">{t("Choisir une route…")}</option>
                  {routes.map((route) => <option key={route.id} value={route.id}>{route.path}</option>)}
                </select>
              </Field>
            ) : null}
            <Field label={t("Parent")}>
              <select className="input" value={itemForm.parent} onChange={(event) => setItemForm((current) => ({ ...current, parent: event.target.value }))}>
                <option value="">{t("Aucun (niveau racine)")}</option>
                {ordered.map(({ item, depth }) => <option key={item.id} value={item.id}>{"— ".repeat(depth)}{item.label}</option>)}
              </select>
            </Field>
            <Field label={t("Ouverture")}>
              <select className="input" value={itemForm.target} onChange={(event) => setItemForm((current) => ({ ...current, target: event.target.value as typeof itemForm.target }))}>
                <option value="_self">{t("Même fenêtre")}</option>
                <option value="_blank">{t("Nouvelle fenêtre")}</option>
              </select>
            </Field>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
