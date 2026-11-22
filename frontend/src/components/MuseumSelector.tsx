import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Check, ChevronDown, Plus } from "lucide-react";
import { useMuseums } from "@/lib/hooks";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";

export function MuseumSelector() {
  const { data: museums, isLoading } = useMuseums();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const { t, statusLabel } = useI18n();
  const match = location.pathname.match(/^\/backoffice\/museums\/([^/]+)/);
  const museumId = match?.[1] === "new" ? undefined : match?.[1];
  const current = museums?.find((museum) => museum.id === museumId);

  if (isLoading) {
    return (
      <div className="mx-3 mb-3 rounded-xl border border-dashed border-line px-3 py-2.5 text-[11px] text-ink-muted">
        {t("Chargement des musées…")}
      </div>
    );
  }

  if (!current) {
    return (
      <button
        type="button"
        onClick={() => navigate("/onboarding")}
        className="mx-3 mb-3 flex items-center gap-2 rounded-2xl border border-dashed border-line px-3 py-2.5 text-xs font-semibold text-ink-muted transition hover:border-brand hover:text-ink"
      >
        <Plus className="h-4 w-4" />
        {t("Créer un musée")}
      </button>
    );
  }

  return (
    <div className="mx-3 mb-2">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-center gap-2 rounded-2xl border border-line/70 bg-surface px-3 py-2 transition hover:bg-line/40"
      >
        <span className="grid h-7 w-7 shrink-0 place-items-center overflow-hidden rounded-xl bg-brand text-[10px] font-bold text-brand-ink">
          {current.name.charAt(0).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1 text-left">
          <div className="truncate text-xs font-semibold text-ink">{current.name}</div>
          <div className="text-[9px] font-medium uppercase tracking-wide text-ink-muted">
            {statusLabel(current.status)}
          </div>
        </div>
        <ChevronDown
          className={cn("h-3.5 w-3.5 text-ink-muted transition", open && "rotate-180")}
        />
      </button>

      {open ? (
        <div className="mt-1 max-h-64 space-y-0.5 overflow-y-auto rounded-2xl border border-line bg-surface p-1">
          {(museums ?? []).map((museum) => (
            <button
              type="button"
              key={museum.id}
              onClick={() => {
                setOpen(false);
                navigate(`/backoffice/museums/${museum.id}`);
              }}
              className={cn(
                "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left transition",
                museum.id === current.id ? "bg-brand-soft" : "hover:bg-surface-soft",
              )}
            >
              <span className="grid h-5 w-5 shrink-0 place-items-center overflow-hidden rounded-md bg-surface-muted text-[9px] font-bold text-ink">
                {museum.name.charAt(0).toUpperCase()}
              </span>
              <span className="min-w-0 flex-1 truncate text-[11px] font-medium text-ink">
                {museum.name}
              </span>
              {museum.id === current.id ? (
                <Check className="h-3 w-3 shrink-0 text-ink" />
              ) : null}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              navigate("/onboarding");
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-[11px] font-semibold text-ink-muted transition hover:bg-surface-soft hover:text-ink"
          >
            <Plus className="h-3 w-3" />
            {t("Nouveau musée")}
          </button>
        </div>
      ) : null}
    </div>
  );
}
