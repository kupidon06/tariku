import { useEffect, useRef, useState } from "react";
import {
  Bot,
  KeyRound,
  Loader2,
  Send,
  Sparkles,
  User as UserIcon,
} from "lucide-react";
import { Modal } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import type { AIStatus } from "@/lib/ai-types";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

const SUGGESTIONS = [
  "Résume l'état du musée et les points à compléter.",
  "Quelles pages CMS sont encore en brouillon ?",
  "Propose un plan de fiche pour une œuvre de la collection.",
];

export function AssistantAIWidget({ museumId }: { museumId: string }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<AIStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conversationId, setConversationId] = useState<string | undefined>();
  const scrollRef = useRef<HTMLDivElement>(null);

  const loadStatus = async () => {
    setStatusLoading(true);
    try {
      setStatus(await api.ai.status(museumId));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Statut IA indisponible."));
    } finally {
      setStatusLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    void loadStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, museumId]);

  useEffect(() => {
    if (!open) return;
    const node = scrollRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages, busy, open]);

  const send = async (text?: string) => {
    const message = (text ?? input).trim();
    if (!message || busy || !status?.configured) return;
    setBusy(true);
    setError(null);
    setInput("");
    setMessages((current) => [...current, { role: "user", content: message }]);
    try {
      const response = await api.ai.assistant({
        museum_id: museumId,
        message,
        conversation_id: conversationId,
      });
      setConversationId(response.conversation_id);
      setMessages((current) => [
        ...current,
        { role: "assistant", content: response.answer },
      ]);
      setStatus((current) =>
        current ? { ...current, remaining: response.remaining } : current,
      );
    } catch (reason) {
      if (reason instanceof ApiError) {
        const data = reason.data as { code?: string; detail?: string } | null;
        if (data?.code === "ai_not_configured") {
          setError(t("L'assistant IA n'est pas configuré. Contactez l'administrateur."));
          void loadStatus();
        } else {
          setError(data?.detail || reason.message);
        }
      } else {
        setError(reason instanceof Error ? reason.message : t("Réponse IA impossible."));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 rounded-full bg-ink px-4 py-3 text-xs font-bold text-surface shadow-xl transition hover:scale-[1.03] focus:outline-none focus:ring-2 focus:ring-brand/40"
        title={t("Assistant IA")}
      >
        <Sparkles className="h-4 w-4" />
        <span className="hidden sm:inline">{t("Assistant IA")}</span>
      </button>

      {open ? (
        <Modal
          title={t("Assistant IA TARIKU")}
          onClose={() => setOpen(false)}
          wide
          footer={
            <div className="flex items-end gap-2">
              <textarea
                className="input min-h-[44px] flex-1 resize-none text-xs"
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    void send();
                  }
                }}
                placeholder={
                  status?.configured
                    ? t("Posez une question sur le musée…")
                    : t("Service IA indisponible")
                }
                rows={2}
                disabled={!status?.configured || busy}
                autoFocus
              />
              <button
                type="button"
                className="btn-primary h-[44px] px-3"
                onClick={() => void send()}
                disabled={!status?.configured || busy || !input.trim()}
                title={t("Envoyer")}
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              </button>
            </div>
          }
        >
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-[10px] font-semibold">
              {statusLoading ? (
                <span className="inline-flex items-center gap-1 text-ink-muted">
                  <Loader2 className="h-3 w-3 animate-spin" /> {t("Vérification de l'assistant…")}
                </span>
              ) : status?.configured ? (
                <>
                  <span className="inline-flex items-center gap-1 rounded-full bg-green-50 px-2 py-1 text-green-700 dark:bg-green-500/10 dark:text-green-300">
                    <Sparkles className="h-3 w-3" /> {t("Assistant IA disponible")}
                  </span>
                  {typeof status.remaining === "number" ? (
                    <span className="text-ink-muted">
                      {status.remaining} / {status.daily_limit} {t("requêtes restantes")}
                    </span>
                  ) : null}
                </>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-1 text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
                  <KeyRound className="h-3 w-3" /> {t("Assistant IA non configuré")}
                </span>
              )}
            </div>

            {!status?.configured && !statusLoading ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] text-amber-800 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-200">
                {t("L’assistant IA n’est pas configuré. Contactez l’administrateur de la plateforme.")}
              </div>
            ) : null}

            <div
              ref={scrollRef}
              className="max-h-[46dvh] min-h-[220px] space-y-3 overflow-y-auto rounded-xl border border-line bg-surface-soft/40 p-3"
            >
              {messages.length ? (
                messages.map((message, index) => (
                  <div
                    key={`${message.role}-${index}`}
                    className={cn(
                      "flex items-start gap-2",
                      message.role === "user" && "flex-row-reverse",
                    )}
                  >
                    <span
                      className={cn(
                        "grid h-7 w-7 shrink-0 place-items-center rounded-full",
                        message.role === "user"
                          ? "bg-brand-soft text-ink"
                          : "bg-ink text-surface",
                      )}
                    >
                      {message.role === "user" ? (
                        <UserIcon className="h-3.5 w-3.5" />
                      ) : (
                        <Bot className="h-3.5 w-3.5" />
                      )}
                    </span>
                    <div
                      className={cn(
                        "max-w-[85%] whitespace-pre-wrap rounded-xl px-3 py-2 text-xs leading-relaxed",
                        message.role === "user"
                          ? "bg-brand-soft text-ink"
                          : "border border-line bg-surface text-ink",
                      )}
                    >
                      {message.content}
                    </div>
                  </div>
                ))
              ) : (
                <div className="space-y-2">
                  <p className="text-xs text-ink-muted">
                    {t("L'assistant utilise uniquement les données réelles du musée. Il ne peut pas exécuter d'action à votre place.")}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {SUGGESTIONS.map((suggestion) => (
                      <button
                        key={suggestion}
                        type="button"
                        onClick={() => void send(t(suggestion))}
                        disabled={!status?.configured || busy}
                        className="rounded-full border border-line bg-surface px-2.5 py-1.5 text-[10px] font-semibold text-ink-muted transition hover:text-ink disabled:opacity-50"
                      >
                        {t(suggestion)}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {busy ? (
                <p className="flex items-center gap-2 text-[10px] font-semibold text-ink-muted">
                  <Loader2 className="h-3 w-3 animate-spin" /> {t("L'assistant réfléchit…")}
                </p>
              ) : null}
            </div>

            {error ? (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-[11px] text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
                {error}
              </div>
            ) : null}
            <p className="text-[10px] leading-relaxed text-ink-muted">
              {t("L'IA peut se tromper. Vérifiez les informations importantes avant publication.")}
            </p>
          </div>
        </Modal>
      ) : null}
    </>
  );
}
