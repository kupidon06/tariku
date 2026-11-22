import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, CheckCircle2, Loader2, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";

export function Spinner({ label }: { label?: string }) {
  const { t } = useI18n();
  return (
    <div className="flex items-center justify-center gap-2 py-16 text-xs font-semibold text-ink-muted">
      <Loader2 className="h-4 w-4 animate-spin" />
      {label ?? t("Chargement…")}
    </div>
  );
}

export function Notice({
  kind = "error",
  title,
  children,
  onDismiss,
  persistent = false,
  autoDismissMs = 4500,
}: {
  kind?: "error" | "success" | "info";
  title?: string;
  children?: ReactNode;
  onDismiss?: () => void;
  persistent?: boolean;
  autoDismissMs?: number;
}) {
  const [visible, setVisible] = useState(true);
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;
  const signature = `${title ?? ""}|${typeof children === "string" ? children : ""}`;

  useEffect(() => {
    if (kind !== "success" || persistent) {
      setVisible(true);
      return;
    }
    setVisible(true);
    const timer = window.setTimeout(() => {
      setVisible(false);
      dismissRef.current?.();
    }, autoDismissMs);
    return () => window.clearTimeout(timer);
  }, [kind, persistent, autoDismissMs, signature]);

  if (!visible) return null;
  const icon =
    kind === "success" ? (
      <CheckCircle2 className="h-4 w-4" />
    ) : (
      <AlertCircle className="h-4 w-4" />
    );
  const content = (
    <div
      role={kind === "error" ? "alert" : "status"}
      aria-live={kind === "success" ? "polite" : undefined}
      className={cn(
        "flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-xs",
        kind === "error" && "border-red-200 bg-red-50 text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300",
        kind === "success" && "border-green-200 bg-green-50 text-green-700 shadow-2xl dark:border-green-500/20 dark:bg-green-500/10 dark:text-green-300",
        kind === "info" && "border-brand/30 bg-brand-soft/50 text-ink",
      )}
    >
      <span className="mt-0.5 shrink-0">{icon}</span>
      <div className="min-w-0 flex-1">
        {title ? <p className="font-bold">{title}</p> : null}
        {children ? <div className={title ? "mt-0.5" : ""}>{children}</div> : null}
      </div>
      <button
        type="button"
        onClick={() => {
          setVisible(false);
          dismissRef.current?.();
        }}
        className="shrink-0 opacity-60 hover:opacity-100"
        aria-label="Fermer la notification"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );

  if (kind === "success" && !persistent && typeof document !== "undefined") {
    return createPortal(
      <div className="fixed bottom-4 right-4 z-[200] w-[calc(100vw-2rem)] max-w-md">
        {content}
      </div>,
      document.body,
    );
  }
  return content;
}

export function Field({
  label,
  hint,
  required,
  children,
}: {
  label: string;
  hint?: string;
  required?: boolean;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="field-label">
        {label} {required ? <span className="text-red-500">*</span> : null}
      </span>
      {children}
      {hint ? <span className="mt-1 block text-[11px] text-ink-muted">{hint}</span> : null}
    </label>
  );
}

export function EmptyState({
  icon,
  title,
  message,
  action,
}: {
  icon: ReactNode;
  title: string;
  message: string;
  action?: ReactNode;
}) {
  return (
    <div className="card grid place-items-center px-6 py-16 text-center">
      <span className="grid h-12 w-12 place-items-center rounded-2xl bg-surface-muted text-ink-muted">
        {icon}
      </span>
      <h2 className="mt-4 text-sm font-black text-ink">{title}</h2>
      <p className="mt-1 max-w-md text-xs leading-relaxed text-ink-muted">{message}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function Modal({
  title,
  children,
  onClose,
  footer,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  footer?: ReactNode;
  wide?: boolean;
}) {
  const { t } = useI18n();
  return (
    <div className="fixed inset-0 z-[100] grid place-items-center p-4">
      <div className="absolute inset-0 bg-black/45" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn(
          "relative max-h-[90dvh] w-full overflow-y-auto rounded-2xl border border-line bg-surface p-5 shadow-card md:p-6",
          wide ? "max-w-3xl" : "max-w-lg",
        )}
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 className="text-base font-semibold text-ink">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="grid h-8 w-8 place-items-center rounded-lg text-ink-muted transition hover:bg-surface-muted hover:text-ink"
            aria-label={t("Fermer")}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
        {footer ? <div className="mt-5 border-t border-line pt-4">{footer}</div> : null}
      </div>
    </div>
  );
}
