import { useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { Check, ClipboardList, Pencil, Trash2, X } from "lucide-react";
import { EmptyState, Field, Modal, Notice, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { useConfirm } from "@/components/ConfirmDialog";
import { useVisitRequests } from "@/lib/hooks";
import type { VisitRequest } from "@/lib/types";
import { formatDate, formatDateTime, statusLabel } from "@/public/publicUtils";

export function VisitRequestsPage() {
  const { museumId = "" } = useParams();
  const { data, isLoading, isError, error, refetch } = useVisitRequests(museumId);
  const { t } = useI18n();
  const { confirm, prompt } = useConfirm();
  const [filter, setFilter] = useState("");
  const [selected, setSelected] = useState<VisitRequest | null>(null);
  const [editing, setEditing] = useState<VisitRequest | null>(null);
  const [editForm, setEditForm] = useState({
    kind: "APPOINTMENT",
    organization: "",
    contact_name: "",
    email: "",
    phone: "",
    participants_count: "1",
    chaperones_count: "0",
    preferred_date: "",
    preferred_start_time: "",
    preferred_end_time: "",
    age_range: "",
    objective: "",
    special_needs: "",
    message: "",
    decision_note: "",
    quoted_amount: "",
    deposit_required: false,
    deposit_amount: "",
  });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const openEdit = (request: VisitRequest) => {
    setEditing(request);
    setEditForm({
      kind: request.kind,
      organization: request.organization,
      contact_name: request.contact_name,
      email: request.email,
      phone: request.phone,
      participants_count: String(request.participants_count),
      chaperones_count: String(request.chaperones_count),
      preferred_date: request.preferred_date,
      preferred_start_time: request.preferred_start_time?.slice(0, 5) ?? "",
      preferred_end_time: request.preferred_end_time?.slice(0, 5) ?? "",
      age_range: request.age_range,
      objective: request.objective,
      special_needs: request.special_needs,
      message: request.message,
      decision_note: request.decision_note,
      quoted_amount: request.quoted_amount ?? "",
      deposit_required: request.deposit_required,
      deposit_amount: request.deposit_amount ?? "",
    });
  };

  const saveEdit = async () => {
    if (!editing) return;
    setBusy(true);
    setActionError(null);
    try {
      await api.booking.updateVisitRequest(editing.id, {
        ...editForm,
        participants_count: Number(editForm.participants_count) || 1,
        chaperones_count: Number(editForm.chaperones_count) || 0,
        preferred_start_time: editForm.preferred_start_time || null,
        preferred_end_time: editForm.preferred_end_time || null,
        quoted_amount: editForm.quoted_amount || null,
        deposit_amount: editForm.deposit_amount || null,
      });
      await refetch();
      setEditing(null);
      setNotice(t("Demande modifiée."));
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : "Modification impossible.");
    } finally {
      setBusy(false);
    }
  };

  const removeRequest = async (request: VisitRequest) => {
    if (
      !(await confirm({
        message: t("Supprimer la demande {{reference}} ?", { reference: request.reference }),
        destructive: true,
        confirmLabel: t("Supprimer"),
      }))
    ) {
      return;
    }
    setBusy(true);
    setActionError(null);
    try {
      await api.booking.deleteVisitRequest(request.id);
      await refetch();
      setSelected(null);
      setNotice(t("Demande supprimée."));
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : "Suppression impossible.");
    } finally {
      setBusy(false);
    }
  };

  const rows = useMemo(
    () => (data ?? []).filter((request) => !filter || request.status === filter),
    [data, filter],
  );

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

  if (isLoading) return <Spinner label={t("Chargement des demandes…")} />;
  if (isError) {
    return (
      <Notice title={t("Demandes indisponibles")}>
        {error instanceof Error ? error.message : "Impossible de charger les demandes."}
      </Notice>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="eyebrow">{t("Visites")}</p>
        <h1 className="display-title mt-2">{t("Demandes de visite")}</h1>
        <p className="mt-1 text-xs text-ink-muted">
          {t("Une demande n'est pas une réservation confirmée.")}
        </p>
      </div>

      {notice ? <Notice kind="success" title={t("Action effectuée")}>{notice}</Notice> : null}
      {actionError ? <Notice title={t("Action impossible")}>{actionError}</Notice> : null}

      <div className="flex flex-wrap items-center gap-2">
        <select className="input h-10 w-56" value={filter} onChange={(event) => setFilter(event.target.value)}>
          <option value="">{t("Tous les statuts")}</option>
          {["PENDING", "UNDER_REVIEW", "ALTERNATIVE_PROPOSED", "APPROVED", "REJECTED", "CONVERTED", "CANCELLED"].map((status) => (
            <option key={status} value={status}>{statusLabel(status)}</option>
          ))}
        </select>
        <span className="text-[11px] text-ink-muted">{rows.length} {t("demande(s)")}</span>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          icon={<ClipboardList className="h-6 w-6" />}
          title={t("Aucune demande")}
          message={t("Les demandes envoyées depuis la fiche publique apparaîtront ici.")}
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-line bg-surface">
          <div className="hidden grid-cols-[130px_1fr_120px_110px_110px_90px] gap-3 border-b border-line px-4 py-2.5 text-[10px] font-bold uppercase tracking-wide text-ink-muted lg:grid">
            <span>{t("Référence")}</span>
            <span>{t("Contact")}</span>
            <span>{t("Type")}</span>
            <span>{t("Date")}</span>
            <span>{t("Statut")}</span>
            <span className="text-right">{t("Actions")}</span>
          </div>
          <div className="divide-y divide-line">
            {rows.map((request) => (
              <button
                key={request.id}
                type="button"
                onClick={() => setSelected(request)}
                className="grid w-full gap-2 px-4 py-3 text-left transition hover:bg-surface-soft lg:grid-cols-[130px_1fr_120px_110px_110px_90px] lg:items-center"
              >
                <span className="text-[11px] font-semibold">{request.reference}</span>
                <span className="min-w-0">
                  <span className="block truncate text-xs font-medium">{request.contact_name}</span>
                  <span className="block truncate text-[10px] text-ink-muted">{request.email}</span>
                </span>
                <span className="text-[11px] text-ink-muted">{request.kind}</span>
                <span className="text-[11px] text-ink-muted">{formatDate(request.preferred_date)}</span>
                <span className="text-[11px] font-medium">{statusLabel(request.status)}</span>
                <span className="text-right text-[11px] text-ink-muted">{t("Voir →")}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {selected ? (
        <Modal title={`Demande ${selected.reference}`} onClose={() => setSelected(null)} wide>
          <div className="grid gap-3 text-xs sm:grid-cols-2">
            <p><span className="text-ink-muted">{t("Contact")} :</span> {selected.contact_name}</p>
            <p><span className="text-ink-muted">{t("Email")} :</span> {selected.email}</p>
            <p><span className="text-ink-muted">{t("Téléphone")} :</span> {selected.phone || "—"}</p>
            <p><span className="text-ink-muted">{t("Organisation")} :</span> {selected.organization || "—"}</p>
            <p><span className="text-ink-muted">{t("Participants")} :</span> {selected.participants_count} + {selected.chaperones_count} accompagnateur(s)</p>
            <p><span className="text-ink-muted">{t("Date souhaitée")} :</span> {formatDate(selected.preferred_date)}</p>
            <p><span className="text-ink-muted">{t("Créée le")} :</span> {formatDateTime(selected.created_at)}</p>
            <p><span className="text-ink-muted">{t("Statut")} :</span> {statusLabel(selected.status)}</p>
          </div>
          {selected.message ? (
            <div className="mt-3 rounded-xl bg-surface-soft p-3 text-[11px] leading-relaxed text-ink-muted">
              {selected.message}
            </div>
          ) : null}
          {selected.date_options.length ? (
            <div className="mt-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-muted">{t("Date alternative")}</p>
              <div className="mt-1 flex flex-wrap gap-2">
                {selected.date_options.map((option) => (
                  <span key={option.id} className="rounded-full bg-surface-muted px-2.5 py-1 text-[10px]">
                    {formatDate(option.date)}
                  </span>
                ))}
              </div>
            </div>
          ) : null}
          {selected.status_history.length ? (
            <div className="mt-4">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-muted">{t("Historique")}</p>
              <div className="mt-2 space-y-1">
                {selected.status_history.map((item) => (
                  <p key={item.id} className="text-[10px] text-ink-muted">
                    {formatDateTime(item.created_at)} — {statusLabel(item.to_status)}
                    {item.note ? ` · ${item.note}` : ""}
                  </p>
                ))}
              </div>
            </div>
          ) : null}
          <div className="mt-5 flex flex-wrap gap-2">
            <button
              type="button"
              className="btn-primary"
              disabled={busy || ["APPROVED", "CONVERTED", "REJECTED", "CANCELLED"].includes(selected.status)}
              onClick={() =>
                void run(
                  () => api.booking.approveVisitRequest(selected.id, "Demande acceptée"),
                  t("Demande acceptée."),
                )
              }
            >
              <Check className="h-4 w-4" />
              {t("Accepter")}
            </button>
            <button
              type="button"
              className="btn-secondary"
              disabled={busy || ["APPROVED", "CONVERTED", "REJECTED", "CANCELLED"].includes(selected.status)}
              onClick={() => {
                void (async () => {
                  const note = await prompt({
                    title: t("Refuser la demande"),
                    message: t("Motif du refus ?"),
                    label: t("Note interne"),
                    multiline: true,
                  });
                  if (note === null) return;
                  void run(
                    () => api.booking.rejectVisitRequest(selected.id, note),
                    t("Demande refusée."),
                  );
                })();
              }}
            >
              <X className="h-4 w-4" />
              {t("Refuser")}
            </button>
            <button
              type="button"
              className="btn-secondary"
              disabled={busy || !["APPROVED", "ALTERNATIVE_PROPOSED"].includes(selected.status)}
              onClick={() =>
                void run(
                  () => api.booking.convertVisitRequest(selected.id),
                  t("Demande convertie en réservation."),
                )
              }
            >
              {t("Convertir en réservation")}
            </button>
            <button
              type="button"
              className="btn-secondary"
              disabled={busy}
              onClick={() => openEdit(selected)}
            >
              <Pencil className="h-4 w-4" />
              {t("Modifier")}
            </button>
            <button
              type="button"
              className="inline-flex items-center gap-2 rounded-xl border border-red-200 px-4 py-2.5 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50 dark:border-red-500/20 dark:hover:bg-red-500/10"
              disabled={busy}
              onClick={() => void removeRequest(selected)}
            >
              <Trash2 className="h-4 w-4" />
              {t("Supprimer")}
            </button>
          </div>
        </Modal>
      ) : null}

      {editing ? (
        <Modal
          title={`${t("Modifier")} ${editing.reference}`}
          onClose={() => setEditing(null)}
          wide
          footer={
            <button type="button" className="btn-primary w-full" onClick={() => void saveEdit()} disabled={busy}>
              {busy ? t("Enregistrement…") : t("Enregistrer les modifications")}
            </button>
          }
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("Type")}>
              <select className="input" value={editForm.kind} onChange={(e) => setEditForm({ ...editForm, kind: e.target.value })}>
                <option value="APPOINTMENT">{t("Rendez-vous")}</option>
                <option value="GROUP">{t("Groupe")}</option>
                <option value="SCHOOL">{t("Scolaire")}</option>
                <option value="OTHER">{t("Autre")}</option>
              </select>
            </Field>
            <Field label={t("Organisation")}>
              <input className="input" value={editForm.organization} onChange={(e) => setEditForm({ ...editForm, organization: e.target.value })} />
            </Field>
            <Field label={t("Contact")} required>
              <input className="input" value={editForm.contact_name} onChange={(e) => setEditForm({ ...editForm, contact_name: e.target.value })} />
            </Field>
            <Field label={t("Email")} required>
              <input className="input" type="email" value={editForm.email} onChange={(e) => setEditForm({ ...editForm, email: e.target.value })} />
            </Field>
            <Field label={t("Téléphone")}>
              <input className="input" value={editForm.phone} onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })} />
            </Field>
            <Field label={t("Date souhaitée")} required>
              <input className="input" type="date" value={editForm.preferred_date} onChange={(e) => setEditForm({ ...editForm, preferred_date: e.target.value })} />
            </Field>
            <Field label={t("Début")}>
              <input className="input" type="time" value={editForm.preferred_start_time} onChange={(e) => setEditForm({ ...editForm, preferred_start_time: e.target.value })} />
            </Field>
            <Field label={t("Fin")}>
              <input className="input" type="time" value={editForm.preferred_end_time} onChange={(e) => setEditForm({ ...editForm, preferred_end_time: e.target.value })} />
            </Field>
            <Field label={t("Participants")}>
              <input className="input" type="number" min={1} value={editForm.participants_count} onChange={(e) => setEditForm({ ...editForm, participants_count: e.target.value })} />
            </Field>
            <Field label={t("Accompagnateurs")}>
              <input className="input" type="number" min={0} value={editForm.chaperones_count} onChange={(e) => setEditForm({ ...editForm, chaperones_count: e.target.value })} />
            </Field>
            <Field label={t("Tranche d'âge")}>
              <input className="input" value={editForm.age_range} onChange={(e) => setEditForm({ ...editForm, age_range: e.target.value })} />
            </Field>
            <Field label={t("Objectif")}>
              <input className="input" value={editForm.objective} onChange={(e) => setEditForm({ ...editForm, objective: e.target.value })} />
            </Field>
            <Field label={t("Devis (€)")}>
              <input className="input" type="number" step="0.01" value={editForm.quoted_amount} onChange={(e) => setEditForm({ ...editForm, quoted_amount: e.target.value })} />
            </Field>
            <Field label={t("Acompte (€)")}>
              <input className="input" type="number" step="0.01" value={editForm.deposit_amount} onChange={(e) => setEditForm({ ...editForm, deposit_amount: e.target.value })} />
            </Field>
          </div>
          <div className="mt-3 grid gap-3">
            <Field label={t("Besoins particuliers")}>
              <textarea className="input min-h-20" value={editForm.special_needs} onChange={(e) => setEditForm({ ...editForm, special_needs: e.target.value })} />
            </Field>
            <Field label={t("Message")}>
              <textarea className="input min-h-20" value={editForm.message} onChange={(e) => setEditForm({ ...editForm, message: e.target.value })} />
            </Field>
            <Field label={t("Note interne")}>
              <textarea className="input min-h-20" value={editForm.decision_note} onChange={(e) => setEditForm({ ...editForm, decision_note: e.target.value })} />
            </Field>
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={editForm.deposit_required} onChange={(e) => setEditForm({ ...editForm, deposit_required: e.target.checked })} />
              {t("Acompte requis")}
            </label>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
