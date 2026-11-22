import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Modal } from "@/components/ui";
import { useI18n } from "@/lib/i18n";

export interface ConfirmOptions {
  title?: string;
  message: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
}

export interface PromptOptions {
  title?: string;
  message?: ReactNode;
  label?: string;
  placeholder?: string;
  defaultValue?: string;
  multiline?: boolean;
  required?: boolean;
  confirmLabel?: string;
  cancelLabel?: string;
}

type Request =
  | { mode: "confirm"; options: ConfirmOptions; resolve: (value: boolean) => void }
  | { mode: "prompt"; options: PromptOptions; resolve: (value: string | null) => void };

interface ConfirmContextValue {
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  prompt: (options: PromptOptions) => Promise<string | null>;
}

const ConfirmContext = createContext<ConfirmContextValue | null>(null);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const [request, setRequest] = useState<Request | null>(null);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const resolvingRef = useRef(false);

  const confirm = useCallback(
    (options: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        resolvingRef.current = false;
        setError(null);
        setRequest({ mode: "confirm", options, resolve });
      }),
    [],
  );

  const prompt = useCallback(
    (options: PromptOptions) =>
      new Promise<string | null>((resolve) => {
        resolvingRef.current = false;
        setError(null);
        setValue(options.defaultValue ?? "");
        setRequest({ mode: "prompt", options, resolve });
      }),
    [],
  );

  const close = useCallback(
    (accepted: boolean) => {
      if (!request || resolvingRef.current) return;
      resolvingRef.current = true;
      if (request.mode === "confirm") {
        request.resolve(accepted);
      } else {
        request.resolve(accepted ? value : null);
      }
      setRequest(null);
      setError(null);
    },
    [request, value],
  );

  const accept = useCallback(() => {
    if (!request) return;
    if (request.mode === "prompt" && request.options.required && !value.trim()) {
      setError(t("Ce champ est requis."));
      return;
    }
    close(true);
  }, [close, request, t, value]);

  const context = useMemo(() => ({ confirm, prompt }), [confirm, prompt]);

  return (
    <ConfirmContext.Provider value={context}>
      {children}
      {request ? (
        <Modal
          title={request.options.title ?? t("Confirmation")}
          onClose={() => close(false)}
          footer={
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => close(false)}>
                {request.options.cancelLabel ?? t("Annuler")}
              </button>
              <button
                type="button"
                className={
                  request.mode === "confirm" && request.options.destructive
                    ? "btn-primary bg-red-600 hover:bg-red-700"
                    : "btn-primary"
                }
                onClick={accept}
              >
                {request.options.confirmLabel ?? t("Confirmer")}
              </button>
            </div>
          }
        >
          <div className="space-y-3 text-xs leading-relaxed text-ink">
            {request.options.message ? <div>{request.options.message}</div> : null}
            {request.mode === "prompt" ? (
              <label className="block">
                {request.options.label ? (
                  <span className="field-label">{request.options.label}</span>
                ) : null}
                {request.options.multiline ? (
                  <textarea
                    className="input min-h-[96px] resize-y"
                    value={value}
                    placeholder={request.options.placeholder}
                    onChange={(event) => {
                      setValue(event.target.value);
                      setError(null);
                    }}
                    autoFocus
                  />
                ) : (
                  <input
                    className="input"
                    value={value}
                    placeholder={request.options.placeholder}
                    onChange={(event) => {
                      setValue(event.target.value);
                      setError(null);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        accept();
                      }
                    }}
                    autoFocus
                  />
                )}
              </label>
            ) : null}
            {error ? <p className="text-[11px] font-semibold text-red-600">{error}</p> : null}
          </div>
        </Modal>
      ) : null}
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  const context = useContext(ConfirmContext);
  if (!context) throw new Error("useConfirm must be used inside ConfirmProvider");
  return context;
}
