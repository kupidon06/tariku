import { useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { CheckCircle2, Pencil, Receipt, Trash2, XCircle } from "lucide-react";
import { EmptyState, Field, Modal, Notice, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { useConfirm } from "@/components/ConfirmDialog";
import { useBookings } from "@/lib/hooks";
import type { Booking } from "@/lib/types";
import { formatDateTime, formatMoney, statusLabel } from "@/public/publicUtils";

export function BookingsPage() {
  const { museumId = "" } = useParams();
  const [status, setStatus] = useState("");
  const { data, isLoading, isError, error, refetch } = useBookings(museumId, status);
  const { t } = useI18n();
  const { confirm, prompt } = useConfirm();
  const [selected, setSelected] = useState<Booking | null>(null);
  const [editing, setEditing] = useState<Booking | null>(null);
  const [editForm, setEditForm] = useState({
    customer_name: "",
    customer_email: "",
    customer_phone: "",
    language: "fr",
    notes: "",
  });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const openEdit = (booking: Booking) => {
    setEditing(booking);
    setEditForm({
      customer_name: booking.customer_name,
      customer_email: booking.customer_email,
      customer_phone: booking.customer_phone,
      language: booking.language,
      notes: booking.notes,
    });
  };

  const saveEdit = async () => {
    if (!editing) return;
    setBusy(true);
    setActionError(null);
    try {
      await api.booking.updateBooking(editing.id, editForm);
      await refetch();
      setEditing(null);
      setNotice(t("Réservation modifiée."));
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : "Modification impossible.");
    } finally {
      setBusy(false);
    }
  };

  const removeBooking = async (booking: Booking) => {
    if (
      !(await confirm({
        message: t("Supprimer la réservation {{reference}} ?", { reference: booking.reference }),
        destructive: true,
        confirmLabel: t("Supprimer"),
      }))
    ) {
      return;
    }
    setBusy(true);
    setActionError(null);
    try {
      await api.booking.deleteBooking(booking.id);
      await refetch();
      setSelected(null);
      setNotice(t("Réservation supprimée."));
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : "Suppression impossible.");
    } finally {
      setBusy(false);
    }
  };

  const rows = useMemo(() => data ?? [], [data]);

  const run = async (fn: () => Promise<unknown>, message: string) => {
    setBusy(true);
    setActionError(null);
    setNotice(null);
    try {
      await fn();
      await refetch();
      setNotice(message);
      setSelected(null);
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : "Action impossible.");
    } finally {
      setBusy(false);
    }
  };

  if (isLoading) return <Spinner label={t("Chargement des réservations…")} />;
  if (isError) {
    return (
      <Notice title={t("Réservations indisponibles")}>
        {error instanceof Error ? error.message : "Impossible de charger les réservations."}
      </Notice>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="eyebrow">{t("Visites")}</p>
        <h1 className="display-title mt-2">{t("Réservations")}</h1>
        <p className="mt-1 text-xs text-ink-muted">
          {t("Billets, activités, groupes et demandes converties.")}
        </p>
      </div>

      {notice ? <Notice kind="success" title={t("Action effectuée")}>{notice}</Notice> : null}
      {actionError ? <Notice title={t("Action impossible")}>{actionError}</Notice> : null}

      <div className="flex flex-wrap items-center gap-2">
        <select className="input h-10 w-56" value={status} onChange={(event) => setStatus(event.target.value)}>
          <option value="">{t("Tous les statuts")}</option>
          {["PENDING_PAYMENT", "CONFIRMED", "CANCELLED", "COMPLETED", "REFUNDED"].map((value) => (
            <option key={value} value={value}>{statusLabel(value)}</option>
          ))}
        </select>
        <span className="text-[11px] text-ink-muted">{rows.length} {t("réservation(s)")}</span>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          icon={<Receipt className="h-6 w-6" />}
          title={t("Aucune réservation")}
          message={t("Les réservations créées depuis la fiche publique apparaîtront ici.")}
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-line bg-surface">
          <div className="hidden grid-cols-[130px_1fr_120px_100px_110px_100px] gap-3 border-b border-line px-4 py-2.5 text-[10px] font-bold uppercase tracking-wide text-ink-muted lg:grid">
            <span>{t("Référence")}</span>
            <span>{t("Client")}</span>
            <span>{t("Mode")}</span>
            <span>{t("Montant")}</span>
            <span>{t("Statut")}</span>
            <span className="text-right">{t("Actions")}</span>
          </div>
          <div className="divide-y divide-line">
            {rows.map((booking) => (
              <button
                key={booking.id}
                type="button"
                onClick={() => setSelected(booking)}
                className="grid w-full gap-2 px-4 py-3 text-left transition hover:bg-surface-soft lg:grid-cols-[130px_1fr_120px_100px_110px_100px] lg:items-center"
              >
                <span className="text-[11px] font-semibold">{booking.reference}</span>
                <span className="min-w-0">
                  <span className="block truncate text-xs font-medium">{booking.customer_name}</span>
                  <span className="block truncate text-[10px] text-ink-muted">{booking.customer_email}</span>
                </span>
                <span className="text-[11px] text-ink-muted">{booking.mode}</span>
                <span className="text-[11px] font-medium">{formatMoney(booking.total, booking.currency)}</span>
                <span className="text-[11px] font-medium">{statusLabel(booking.status)}</span>
                <span className="text-right text-[11px] text-ink-muted">{t("Voir →")}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {selected ? (
        <Modal title={`Réservation ${selected.reference}`} onClose={() => setSelected(null)} wide>
          <div className="grid gap-2 text-xs sm:grid-cols-2">
            <p><span className="text-ink-muted">{t("Client")} :</span> {selected.customer_name}</p>
            <p><span className="text-ink-muted">{t("Email")} :</span> {selected.customer_email}</p>
            <p><span className="text-ink-muted">{t("Téléphone")} :</span> {selected.customer_phone || "—"}</p>
            <p><span className="text-ink-muted">{t("Mode")} :</span> {selected.mode}</p>
            <p><span className="text-ink-muted">{t("Date")} :</span> {selected.slot_label || selected.activity_title || "—"}</p>
            <p><span className="text-ink-muted">{t("Statut")} :</span> {statusLabel(selected.status)}</p>
            <p><span className="text-ink-muted">{t("Total")} :</span> {formatMoney(selected.total, selected.currency)}</p>
            <p><span className="text-ink-muted">{t("Reste à payer")} :</span> {formatMoney(selected.amount_due, selected.currency)}</p>
            <p><span className="text-ink-muted">{t("Créée le")} :</span> {formatDateTime(selected.created_at)}</p>
            <p><span className="text-ink-muted">{t("Billets")} :</span> {selected.tickets_count}</p>
          </div>
          <div className="mt-4 space-y-2">
            {selected.items.map((item) => (
              <div key={item.id} className="rounded-xl border border-line p-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-medium">{item.label} × {item.quantity}</span>
                  <span>{formatMoney(item.total, selected.currency)}</span>
                </div>
                {item.tickets.length ? (
                  <div className="mt-2 grid gap-2 sm:grid-cols-3">
                    {item.tickets.map((ticket) => (
                      <div key={ticket.id} className="rounded-lg bg-surface-soft p-2 text-center">
                        <img src={ticket.qr_svg} alt="" className="mx-auto h-20 w-20" />
                        <p className="mt-1 break-all text-[8px] text-ink-muted">{ticket.code}</p>
                        <p className="text-[9px]">{statusLabel(ticket.status)}</p>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
          {selected.status_history.length ? (
            <div className="mt-4">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-muted">{t("Historique")}</p>
              {selected.status_history.map((item) => (
                <p key={item.id} className="mt-1 text-[10px] text-ink-muted">
                  {formatDateTime(item.created_at)} — {statusLabel(item.to_status)}
                  {item.note ? ` · ${item.note}` : ""}
                </p>
              ))}
            </div>
          ) : null}
          <div className="mt-5 flex flex-wrap gap-2">
            {selected.status === "PENDING_PAYMENT" ? (
              <button
                type="button"
                className="btn-primary"
                disabled={busy}
                onClick={() => void run(() => api.booking.markPaid(selected.id), t("Paiement confirmé."))}
              >
                <CheckCircle2 className="h-4 w-4" />
                {t("Marquer comme payé")}
              </button>
            ) : null}
            {!["CANCELLED", "REFUNDED"].includes(selected.status) ? (
              <button
                type="button"
                className="btn-secondary"
                disabled={busy}
                onClick={() => {
                  void (async () => {
                    const reason = await prompt({
                      title: t("Annuler la réservation"),
                      message: t("Indiquez le motif de l'annulation."),
                      label: t("Motif"),
                      multiline: true,
                    });
                    if (reason === null) return;
                    void run(
                      () => api.booking.cancel(selected.id, reason),
                      t("Réservation annulée."),
                    );
                  })();
                }}
              >
                <XCircle className="h-4 w-4" />
                {t("Annuler")}
              </button>
            ) : null}
            <button type="button" className="btn-secondary" disabled={busy} onClick={() => openEdit(selected)}>
              <Pencil className="h-4 w-4" />
              {t("Modifier")}
            </button>
            {selected.can_delete ? (
              <button
                type="button"
                className="inline-flex items-center gap-2 rounded-xl border border-red-200 px-4 py-2.5 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50 dark:border-red-500/20 dark:hover:bg-red-500/10"
                disabled={busy}
                onClick={() => void removeBooking(selected)}
              >
                <Trash2 className="h-4 w-4" />
                {t("Supprimer")}
              </button>
            ) : null}
          </div>
        </Modal>
      ) : null}

      {editing ? (
        <Modal
          title={`${t("Modifier")} ${editing.reference}`}
          onClose={() => setEditing(null)}
          footer={
            <button type="button" className="btn-primary w-full" onClick={() => void saveEdit()} disabled={busy}>
              {busy ? "Enregistrement…" : "Enregistrer les modifications"}
            </button>
          }
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("Nom")} required>
              <input className="input" value={editForm.customer_name} onChange={(e) => setEditForm({ ...editForm, customer_name: e.target.value })} />
            </Field>
            <Field label={t("Email")} required>
              <input className="input" type="email" value={editForm.customer_email} onChange={(e) => setEditForm({ ...editForm, customer_email: e.target.value })} />
            </Field>
            <Field label={t("Téléphone")}>
              <input className="input" value={editForm.customer_phone} onChange={(e) => setEditForm({ ...editForm, customer_phone: e.target.value })} />
            </Field>
            <Field label={t("Langue")}>
              <select className="input" value={editForm.language} onChange={(e) => setEditForm({ ...editForm, language: e.target.value })}>
                <option value="fr">{t("Français")}</option>
                <option value="en">{t("Anglais")}</option>
                <option value="ru">{t("Russe")}</option>
              </select>
            </Field>
          </div>
          <Field label={t("Notes internes")}>
            <textarea className="input mt-3 min-h-24" value={editForm.notes} onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })} />
          </Field>
        </Modal>
      ) : null}
    </div>
  );
}
