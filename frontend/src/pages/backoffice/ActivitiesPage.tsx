import { useState } from "react";
import { useParams } from "react-router-dom";
import { CalendarPlus, Map, Pencil, Plus, Trash2 } from "lucide-react";
import { EmptyState, Field, Modal, Notice, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { useActivities } from "@/lib/hooks";
import { useI18n } from "@/lib/i18n";
import { useConfirm } from "@/components/ConfirmDialog";
import type { Activity } from "@/lib/types";
import { formatDateTime, formatMoney } from "@/public/publicUtils";

const KINDS = [
  ["GUIDED_TOUR", "Visite guidée"],
  ["EXCURSION", "Excursion"],
  ["EVENT", "Événement"],
  ["EXHIBITION", "Exposition"],
  ["WORKSHOP", "Atelier"],
  ["CONFERENCE", "Conférence"],
  ["OTHER", "Autre"],
];

export function ActivitiesPage() {
  const { museumId = "" } = useParams();
  const { data, isLoading, isError, error, refetch } = useActivities(museumId);
  const { t } = useI18n();
  const { confirm } = useConfirm();
  const [createOpen, setCreateOpen] = useState(false);
  const [editingActivity, setEditingActivity] = useState<Activity | null>(null);
  const [sessionFor, setSessionFor] = useState<Activity | null>(null);
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [form, setForm] = useState({
    title: "",
    kind: "GUIDED_TOUR",
    description: "",
    meeting_point: "",
    duration_minutes: "60",
    max_participants: "20",
  });
  const [sessionForm, setSessionForm] = useState({
    start_at: "",
    end_at: "",
    capacity: "20",
    price: "0",
  });

  const openCreateActivity = () => {
    setEditingActivity(null);
    setForm({
      title: "",
      kind: "GUIDED_TOUR",
      description: "",
      meeting_point: "",
      duration_minutes: "60",
      max_participants: "20",
    });
    setCreateOpen(true);
  };

  const openEditActivity = (activity: Activity) => {
    setEditingActivity(activity);
    setForm({
      title: activity.title,
      kind: activity.kind,
      description: activity.description,
      meeting_point: activity.meeting_point,
      duration_minutes: String(activity.duration_minutes),
      max_participants: String(activity.max_participants),
    });
    setCreateOpen(true);
  };

  const saveActivity = async () => {
    if (!form.title.trim()) {
      setActionError(t("Le titre est requis."));
      return;
    }
    setBusy(true);
    setActionError(null);
    setNotice(null);
    try {
      const payload = {
        title: form.title.trim(),
        kind: form.kind,
        description: form.description,
        meeting_point: form.meeting_point,
        duration_minutes: Number(form.duration_minutes) || 60,
        max_participants: Number(form.max_participants) || 20,
        languages: ["fr"],
      };
      if (editingActivity) {
        await api.booking.updateActivity(editingActivity.id, payload);
        setNotice(t("Activité modifiée."));
      } else {
        await api.booking.createActivity(museumId, { ...payload, is_published: false });
        setNotice(t("Activité créée. Ajoutez une session puis publiez-la."));
      }
      await refetch();
      setCreateOpen(false);
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : t("Enregistrement impossible."));
    } finally {
      setBusy(false);
    }
  };

  const removeActivity = async (activity: Activity) => {
    if (
      !(await confirm({
        message: `${t("Supprimer")} ${activity.title} ?`,
        destructive: true,
        confirmLabel: t("Supprimer"),
      }))
    ) {
      return;
    }
    setBusy(true);
    setActionError(null);
    try {
      await api.booking.deleteActivity(activity.id);
      await refetch();
      setNotice(t("Activité supprimée."));
    } catch (reason) {
      setActionError(
        reason instanceof Error
          ? reason.message
          : t("Suppression impossible. Dépubliez l'activité si elle est utilisée."),
      );
    } finally {
      setBusy(false);
    }
  };

  const openCreateSession = (activity: Activity) => {
    setSessionFor(activity);
    setEditingSessionId(null);
    setSessionForm({ start_at: "", end_at: "", capacity: "20", price: "0" });
  };

  const openEditSession = (activity: Activity, sessionId: string) => {
    const session = activity.sessions.find((row) => row.id === sessionId);
    if (!session) return;
    setSessionFor(activity);
    setEditingSessionId(session.id);
    setSessionForm({
      start_at: session.start_at.slice(0, 16),
      end_at: session.end_at.slice(0, 16),
      capacity: String(session.capacity),
      price: session.price,
    });
  };

  const saveSession = async () => {
    if (!sessionFor || !sessionForm.start_at || !sessionForm.end_at) {
      setActionError(t("Renseignez le début et la fin de la session."));
      return;
    }
    setBusy(true);
    setActionError(null);
    setNotice(null);
    try {
      const payload = {
        activity: sessionFor.id,
        start_at: new Date(sessionForm.start_at).toISOString(),
        end_at: new Date(sessionForm.end_at).toISOString(),
        capacity: Number(sessionForm.capacity) || 20,
        price: sessionForm.price || "0",
        status: "SCHEDULED",
        languages: ["fr"],
      };
      if (editingSessionId) {
        await api.booking.updateActivitySession(editingSessionId, payload);
        setNotice(t("Session modifiée."));
      } else {
        await api.booking.createActivitySession(museumId, payload);
        setNotice(t("Session ajoutée."));
      }
      await refetch();
      setSessionFor(null);
      setEditingSessionId(null);
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : t("Enregistrement de session impossible."));
    } finally {
      setBusy(false);
    }
  };

  const removeSession = async (sessionId: string) => {
    if (
      !(await confirm({
        message: t("Supprimer cette session ?"),
        destructive: true,
        confirmLabel: t("Supprimer"),
      }))
    ) {
      return;
    }
    setBusy(true);
    setActionError(null);
    try {
      await api.booking.deleteActivitySession(sessionId);
      await refetch();
      setNotice(t("Session supprimée."));
    } catch (reason) {
      setActionError(
        reason instanceof Error
          ? reason.message
          : t("Suppression impossible. La session possède des réservations."),
      );
    } finally {
      setBusy(false);
    }
  };

  if (isLoading) return <Spinner label={t("Chargement des activités…")} />;
  if (isError) {
    return (
      <Notice title={t("Activités indisponibles")}>
        {error instanceof Error ? error.message : t("Impossible de charger les activités.")}
      </Notice>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="eyebrow">{t("Visites")}</p>
          <h1 className="display-title mt-2">{t("Activités & événements")}</h1>
          <p className="mt-1 text-xs text-ink-muted">
            {t("Excursions, visites guidées, ateliers et expositions.")}
          </p>
        </div>
        <button type="button" className="btn-primary" onClick={openCreateActivity}>
          <Plus className="h-4 w-4" />
          {t("Nouvelle activité")}
        </button>
      </div>

      {notice ? <Notice kind="success" title={t("Enregistré")}>{notice}</Notice> : null}
      {actionError ? <Notice title={t("Action impossible")}>{actionError}</Notice> : null}

      {!data?.length ? (
        <EmptyState
          icon={<Map className="h-6 w-6" />}
          title={t("Aucune activité")}
          message={t("Créez une excursion, une visite guidée ou un événement.")}
          action={
            <button type="button" className="btn-primary" onClick={openCreateActivity}>
              <Plus className="h-4 w-4" />
              {t("Créer une activité")}
            </button>
          }
        />
      ) : (
        <div className="space-y-3">
          {data.map((activity) => (
            <section key={activity.id} className="card p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
                    {t(activity.kind)}
                  </p>
                  <h2 className="mt-1 text-sm font-semibold">{activity.title}</h2>
                  <p className="mt-1 max-w-2xl text-[11px] leading-relaxed text-ink-muted">
                    {activity.description}
                  </p>
                  <p className="mt-2 text-[10px] text-ink-muted">
                    {activity.duration_minutes} min · {activity.max_participants} {t("places")} ·{" "}
                    {activity.meeting_point || t("Lieu à préciser")}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {!activity.is_published ? (
                    <button
                      type="button"
                      className="btn-primary"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await api.booking.publishActivity(activity.id);
                          await refetch();
                          setNotice(t("Activité publiée."));
                        } catch (reason) {
                          setActionError(reason instanceof Error ? reason.message : t("Publication impossible."));
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      {t("Publier")}
                    </button>
                  ) : (
                    <span className="rounded-full bg-green-500/10 px-2.5 py-1 text-[10px] font-semibold text-green-700 dark:text-green-400">
                      {t("Publiée")}
                    </span>
                  )}
                  <button type="button" className="btn-secondary" onClick={() => openEditActivity(activity)}>
                    <Pencil className="h-4 w-4" />
                    {t("Modifier")}
                  </button>
                  <button
                    type="button"
                    className="grid h-9 w-9 place-items-center rounded-lg border border-red-200 text-red-600 hover:bg-red-50 dark:border-red-500/20 dark:hover:bg-red-500/10"
                    onClick={() => void removeActivity(activity)}
                    title={t("Supprimer l'activité")}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                  <button type="button" className="btn-secondary" onClick={() => openCreateSession(activity)}>
                    <CalendarPlus className="h-4 w-4" />
                    {t("Session")}
                  </button>
                </div>
              </div>
              <div className="mt-4 grid gap-2 md:grid-cols-2">
                {activity.sessions.map((session) => (
                  <div key={session.id} className="rounded-xl border border-line p-3 text-[11px]">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold">{formatDateTime(session.start_at)}</p>
                        <p className="text-ink-muted">
                          {session.remaining}/{session.capacity} {t("places")} ·{" "}
                          {formatMoney(session.price)}
                        </p>
                        <p className="text-ink-muted">
                          {t("Statut")} : {t(session.status)}
                        </p>
                      </div>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          className="grid h-7 w-7 place-items-center rounded-md border border-line text-ink-muted hover:text-ink"
                          onClick={() => openEditSession(activity, session.id)}
                          title={t("Modifier la session")}
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          className="grid h-7 w-7 place-items-center rounded-md border border-red-200 text-red-600 hover:bg-red-50 dark:border-red-500/20 dark:hover:bg-red-500/10"
                          onClick={() => void removeSession(session.id)}
                          title={t("Supprimer la session")}
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
                {!activity.sessions.length ? (
                  <p className="text-[11px] text-ink-muted">{t("Aucune session planifiée.")}</p>
                ) : null}
              </div>
            </section>
          ))}
        </div>
      )}

      {createOpen ? (
        <Modal
          title={editingActivity ? t("Modifier l'activité") : t("Nouvelle activité")}
          onClose={() => setCreateOpen(false)}
          footer={
            <button type="button" className="btn-primary w-full" onClick={() => void saveActivity()} disabled={busy}>
              {busy ? t("Enregistrement…") : editingActivity ? t("Enregistrer") : t("Créer l'activité")}
            </button>
          }
        >
          <div className="space-y-3">
            <Field label={t("Titre")} required>
              <input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </Field>
            <Field label={t("Type")}>
              <select className="input" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
                {KINDS.map(([value, label]) => (
                  <option key={value} value={value}>{t(label)}</option>
                ))}
              </select>
            </Field>
            <Field label={t("Description")}>
              <textarea className="input min-h-24" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </Field>
            <Field label={t("Lieu de rendez-vous")}>
              <input className="input" value={form.meeting_point} onChange={(e) => setForm({ ...form, meeting_point: e.target.value })} />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t("Durée (minutes)")}>
                <input type="number" className="input" value={form.duration_minutes} onChange={(e) => setForm({ ...form, duration_minutes: e.target.value })} />
              </Field>
              <Field label={t("Participants max")}>
                <input type="number" className="input" value={form.max_participants} onChange={(e) => setForm({ ...form, max_participants: e.target.value })} />
              </Field>
            </div>
          </div>
        </Modal>
      ) : null}

      {sessionFor ? (
        <Modal
          title={`${editingSessionId ? t("Modifier") : t("Nouvelle")} ${t("Session")} — ${sessionFor.title}`}
          onClose={() => {
            setSessionFor(null);
            setEditingSessionId(null);
          }}
          footer={
            <button type="button" className="btn-primary w-full" onClick={() => void saveSession()} disabled={busy}>
              {busy
                ? t("Enregistrement…")
                : editingSessionId
                  ? t("Enregistrer la session")
                  : t("Ajouter la session")}
            </button>
          }
        >
          <div className="space-y-3">
            <Field label={t("Début")} required>
              <input type="datetime-local" className="input" value={sessionForm.start_at} onChange={(e) => setSessionForm({ ...sessionForm, start_at: e.target.value })} />
            </Field>
            <Field label={t("Fin")} required>
              <input type="datetime-local" className="input" value={sessionForm.end_at} onChange={(e) => setSessionForm({ ...sessionForm, end_at: e.target.value })} />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t("Capacité")}>
                <input type="number" className="input" value={sessionForm.capacity} onChange={(e) => setSessionForm({ ...sessionForm, capacity: e.target.value })} />
              </Field>
              <Field label={t("Prix")}>
                <input type="number" step="0.01" className="input" value={sessionForm.price} onChange={(e) => setSessionForm({ ...sessionForm, price: e.target.value })} />
              </Field>
            </div>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
