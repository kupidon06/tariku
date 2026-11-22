import { useState } from "react";
import { useParams } from "react-router-dom";
import { CheckCircle2, ScanLine } from "lucide-react";
import { Notice } from "@/components/ui";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";

export function CheckInPage() {
  const { museumId = "" } = useParams();
  const { t } = useI18n();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ ticket_code: string; booking_reference: string } | null>(null);

  const validate = async () => {
    if (!code.trim()) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const data = await api.booking.checkIn(museumId, code.trim());
      setResult(data);
      setCode("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Billet invalide.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="eyebrow">{t("Exploitation")}</p>
        <h1 className="display-title mt-2">{t("Contrôle d'entrée")}</h1>
        <p className="mt-1 text-xs text-ink-muted">
          {t("Saisissez ou scannez le code d'un billet. Un billet ne peut être validé qu'une fois.")}
        </p>
      </div>

      <div className="card max-w-xl p-5 md:p-6">
        <label className="field-label">{t("Code du billet")}</label>
        <div className="flex gap-2">
          <input
            className="input font-mono text-xs"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") void validate();
            }}
            placeholder={t("Collez ou scannez le code…")}
          />
          <button type="button" className="btn-primary shrink-0" onClick={() => void validate()} disabled={busy || !code.trim()}>
            <ScanLine className="h-4 w-4" />
            {busy ? t("Validation…") : t("Valider")}
          </button>
        </div>
        {error ? <div className="mt-3"><Notice title={t("Billet refusé")}>{error}</Notice></div> : null}
        {result ? (
          <div className="mt-3">
            <Notice kind="success" title={t("Entrée validée")} autoDismissMs={8000}>
              <p className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4" />
                {t("Réservation")} {result.booking_reference}
              </p>
              <p className="mt-1 break-all text-[10px] text-ink-muted">{result.ticket_code}</p>
            </Notice>
          </div>
        ) : null}
        <p className="mt-4 text-[10px] leading-relaxed text-ink-muted">
          {t("Le scanner caméra et les terminaux hors ligne seront ajoutés à l'étape contrôle d'accès avancé. La validation manuelle est déjà fonctionnelle et traçée.")}
        </p>
      </div>
    </div>
  );
}
