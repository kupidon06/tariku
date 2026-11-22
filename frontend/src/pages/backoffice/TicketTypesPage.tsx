import { useState } from "react";
import { useParams } from "react-router-dom";
import { Pencil, Plus, Ticket, Trash2 } from "lucide-react";
import { EmptyState, Field, Modal, Notice, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { useConfirm } from "@/components/ConfirmDialog";
import { useTicketCategories, useTicketTypes } from "@/lib/hooks";
import type { TicketType } from "@/lib/types";
import { formatMoney } from "@/public/publicUtils";

const EMPTY = {
  code: "",
  name: "",
  category: "",
  base_price: "0",
  max_per_booking: "10",
  is_active: true,
};

export function TicketTypesPage() {
  const { museumId = "" } = useParams();
  const { data: ticketTypes, isLoading, isError, error, refetch } = useTicketTypes(museumId);
  const { t } = useI18n();
  const { confirm, prompt } = useConfirm();
  const { data: categories, refetch: refetchCategories } = useTicketCategories(museumId);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<TicketType | null>(null);
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [categoryName, setCategoryName] = useState("");
  const [form, setForm] = useState({ ...EMPTY });

  const openCreate = () => {
    setEditing(null);
    setForm({ ...EMPTY, category: categories?.[0]?.id ?? "" });
    setOpen(true);
  };

  const openEdit = (ticket: TicketType) => {
    setEditing(ticket);
    setForm({
      code: ticket.code,
      name: ticket.name,
      category: ticket.category,
      base_price: ticket.base_price,
      max_per_booking: String(ticket.max_per_booking),
      is_active: ticket.is_active,
    });
    setOpen(true);
  };

  const saveTicket = async () => {
    if (!form.name.trim() || !form.code.trim() || !form.category) {
      setActionError("Renseignez le nom, le code et la catégorie.");
      return;
    }
    setBusy(true);
    setActionError(null);
    setNotice(null);
    try {
      const payload = {
        code: form.code.trim().toUpperCase(),
        name: form.name.trim(),
        category: form.category,
        base_price: form.base_price || "0",
        max_per_booking: Number(form.max_per_booking) || 10,
        is_active: form.is_active,
      };
      if (editing) {
        await api.booking.updateTicketType(editing.id, payload);
        setNotice(t("Billet modifié."));
      } else {
        await api.booking.createTicketType(museumId, {
          ...payload,
          currency: "EUR",
          sort_order: ticketTypes?.length ?? 0,
        });
        setNotice(t("Billet créé."));
      }
      await refetch();
      setOpen(false);
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : "Enregistrement impossible.");
    } finally {
      setBusy(false);
    }
  };

  const removeTicket = async (ticket: TicketType) => {
    if (
      !(await confirm({
        message: t("Supprimer le billet « {{name}} » ?", { name: ticket.name }),
        destructive: true,
        confirmLabel: t("Supprimer"),
      }))
    ) {
      return;
    }
    setActionError(null);
    setNotice(null);
    try {
      await api.booking.deleteTicketType(ticket.id);
      await refetch();
      setNotice(t("Billet supprimé."));
    } catch (reason) {
      setActionError(
        reason instanceof Error
          ? reason.message
          : "Suppression impossible. Désactivez le billet s'il est utilisé.",
      );
    }
  };

  const createCategory = async () => {
    if (!categoryName.trim()) return;
    setBusy(true);
    setActionError(null);
    try {
      const category = await api.booking.createTicketCategory(museumId, {
        code: categoryName.trim().toUpperCase().replace(/[^A-Z0-9]+/g, "_"),
        name: categoryName.trim(),
        is_active: true,
      });
      await refetchCategories();
      setForm((current) => ({ ...current, category: category.id }));
      setCategoryName("");
      setCategoryOpen(false);
      setNotice(t("Catégorie créée."));
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : "Création de catégorie impossible.");
    } finally {
      setBusy(false);
    }
  };

  const editCategory = async (id: string, currentName: string) => {
    const name = await prompt({
      title: t("Modifier la catégorie"),
      message: t("Nom de la catégorie"),
      label: t("Nom"),
      defaultValue: currentName,
      required: true,
    });
    if (name === null || !name.trim() || name.trim() === currentName) return;
    setActionError(null);
    try {
      await api.booking.updateTicketCategory(id, { name: name.trim() });
      await refetchCategories();
      setNotice(t("Catégorie modifiée."));
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : "Modification impossible.");
    }
  };

  const removeCategory = async (id: string, name: string) => {
    if (
      !(await confirm({
        message: t("Supprimer la catégorie « {{name}} » ?", { name }),
        destructive: true,
        confirmLabel: t("Supprimer"),
      }))
    ) {
      return;
    }
    setActionError(null);
    try {
      await api.booking.deleteTicketCategory(id);
      await refetchCategories();
      setNotice(t("Catégorie supprimée."));
    } catch (reason) {
      setActionError(
        reason instanceof Error
          ? reason.message
          : "Suppression impossible. La catégorie est peut-être utilisée.",
      );
    }
  };

  if (isLoading) return <Spinner label={t("Chargement de la billetterie…")} />;
  if (isError) {
    return (
      <Notice title={t("Billetterie indisponible")}>
        {error instanceof Error ? error.message : t("Impossible de charger les billets.")}
      </Notice>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="eyebrow">{t("Visites")}</p>
          <h1 className="display-title mt-2">{t("Billetterie & tarifs")}</h1>
          <p className="mt-1 text-xs text-ink-muted">
            {t("Catégories et types de billets configurables par musée.")}
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" className="btn-secondary" onClick={() => setCategoryOpen(true)}>
            <Plus className="h-4 w-4" />
            {t("Catégorie")}
          </button>
          <button type="button" className="btn-primary" onClick={openCreate}>
            <Plus className="h-4 w-4" />
            {t("Nouveau billet")}
          </button>
        </div>
      </div>

      {notice ? <Notice kind="success" title={t("Enregistré")}>{notice}</Notice> : null}
      {actionError ? <Notice title={t("Action impossible")}>{actionError}</Notice> : null}

      {!ticketTypes?.length ? (
        <EmptyState
          icon={<Ticket className="h-6 w-6" />}
          title={t("Aucun billet")}
          message={t("Créez des catégories et des types de billets pour activer la billetterie.")}
          action={
            <button type="button" className="btn-primary" onClick={openCreate}>
              <Plus className="h-4 w-4" />
              {t("Créer un billet")}
            </button>
          }
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-line bg-surface">
          <div className="hidden grid-cols-[70px_1fr_130px_90px_80px_150px] gap-3 border-b border-line px-4 py-2.5 text-[10px] font-bold uppercase tracking-wide text-ink-muted lg:grid">
            <span>{t("Code")}</span>
            <span>{t("Billet")}</span>
            <span>{t("Catégorie")}</span>
            <span>{t("Prix")}</span>
            <span>{t("Max / résa")}</span>
            <span className="text-right">{t("Actions")}</span>
          </div>
          <div className="divide-y divide-line">
            {ticketTypes.map((ticket) => (
              <div key={ticket.id} className="grid gap-2 px-4 py-3 text-xs lg:grid-cols-[70px_1fr_130px_90px_80px_150px] lg:items-center">
                <span className="font-mono text-[10px] text-ink-muted">{ticket.code}</span>
                <span className="min-w-0">
                  <span className="flex items-center gap-2 font-medium">
                    {ticket.name}
                    {!ticket.is_active ? (
                      <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[9px] text-ink-muted">{t("Inactif")}</span>
                    ) : null}
                  </span>
                  {ticket.description ? <span className="block text-[10px] text-ink-muted">{ticket.description}</span> : null}
                </span>
                <span className="text-ink-muted">{ticket.category_name}</span>
                <span className="font-semibold">{formatMoney(ticket.base_price, ticket.currency)}</span>
                <span className="text-ink-muted">{ticket.max_per_booking}</span>
                <span className="flex justify-end gap-1.5">
                  <button
                    type="button"
                    className="grid h-8 w-8 place-items-center rounded-lg border border-line text-ink-muted hover:text-ink"
                    onClick={() => openEdit(ticket)}
                    title={t("Modifier")}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    className="grid h-8 w-8 place-items-center rounded-lg border border-red-200 text-red-600 hover:bg-red-50 dark:border-red-500/20 dark:hover:bg-red-500/10"
                    onClick={() => void removeTicket(ticket)}
                    title={t("Supprimer")}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <section className="card p-5">
        <h2 className="text-sm font-semibold">{t("Catégorie")}s</h2>
        <p className="mt-1 text-[11px] text-ink-muted">
          {t("Les catégories utilisées par des billets ne peuvent pas être supprimées.")}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {(categories ?? []).map((category) => (
            <div key={category.id} className="flex items-center gap-1.5 rounded-full border border-line bg-surface-soft px-2.5 py-1 text-[11px]">
              <span>{category.name}</span>
              <button
                type="button"
                className="text-ink-muted hover:text-ink"
                onClick={() => void editCategory(category.id, category.name)}
                title={t("Modifier")}
              >
                <Pencil className="h-3 w-3" />
              </button>
              <button
                type="button"
                className="text-red-500 hover:text-red-700"
                onClick={() => void removeCategory(category.id, category.name)}
                title={t("Supprimer")}
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          ))}
          {!categories?.length ? <p className="text-[11px] text-ink-muted">{t("Aucune catégorie.")}</p> : null}
        </div>
      </section>

      {open ? (
        <Modal
          title={editing ? t("Modifier le billet") : t("Nouveau billet")}
          onClose={() => setOpen(false)}
          footer={
            <button type="button" className="btn-primary w-full" onClick={() => void saveTicket()} disabled={busy}>
              {busy ? t("Enregistrement…") : editing ? t("Enregistrer") : t("Créer le billet")}
            </button>
          }
        >
          <div className="space-y-3">
            <Field label={t("Nom")} required>
              <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
            <Field label={t("Code")} required hint={t("Ex. ADULT, CHILD, STUDENT")}>
              <input className="input" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} />
            </Field>
            <Field label={t("Catégorie")} required>
              <select className="input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                <option value="">{t("Choisir…")}</option>
                {(categories ?? []).map((category) => (
                  <option key={category.id} value={category.id}>{category.name}</option>
                ))}
              </select>
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t("Prix")}>
                <input type="number" step="0.01" className="input" value={form.base_price} onChange={(e) => setForm({ ...form, base_price: e.target.value })} />
              </Field>
              <Field label={t("Max par réservation")}>
                <input type="number" className="input" value={form.max_per_booking} onChange={(e) => setForm({ ...form, max_per_booking: e.target.value })} />
              </Field>
            </div>
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
              />
              {t("Billet actif et visible publiquement")}
            </label>
          </div>
        </Modal>
      ) : null}

      {categoryOpen ? (
        <Modal
          title={t("Nouvelle catégorie")}
          onClose={() => setCategoryOpen(false)}
          footer={
            <button type="button" className="btn-primary w-full" onClick={() => void createCategory()} disabled={busy}>
              {busy ? t("Création…") : t("Créer la catégorie")}
            </button>
          }
        >
          <Field label={t("Nom")} required>
            <input className="input" value={categoryName} onChange={(e) => setCategoryName(e.target.value)} />
          </Field>
        </Modal>
      ) : null}
    </div>
  );
}
