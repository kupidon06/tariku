import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  BarChart3,
  Camera,
  Image as ImageIcon,
  Loader2,
  Pencil,
  RefreshCw,
  Search,
  Sparkles,
  SwitchCamera,
  UploadCloud,
  X,
} from "lucide-react";
import { EmptyState, Notice, Spinner } from "@/components/ui";
import { useMuseum } from "@/lib/hooks";
import { api, ApiError } from "@/lib/api";
import type { ArtworkVisualSearchResponse } from "@/lib/types";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";

const MAX_BYTES = 20 * 1024 * 1024;

function useIsMobile() {
  const [mobile, setMobile] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia("(max-width: 767px)").matches : false,
  );
  useEffect(() => {
    const query = window.matchMedia("(max-width: 767px)");
    const update = () => setMobile(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return mobile;
}

export function ArtworkVisualSearchPage() {
  const { t } = useI18n();
  const { museumId = "" } = useParams();
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const { data: museum } = useMuseum(museumId);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [results, setResults] = useState<ArtworkVisualSearchResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [visionUnavailable, setVisionUnavailable] = useState(false);
  const [cameraActive, setCameraActive] = useState(true);
  const [cameraState, setCameraState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [cameraError, setCameraError] = useState("");
  const [facing, setFacing] = useState<"environment" | "user">("environment");

  useEffect(() => {
    if (!file) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const item = Array.from(event.clipboardData?.items ?? []).find((entry) =>
        entry.type.startsWith("image/"),
      );
      const pasted = item?.getAsFile();
      if (pasted) {
        event.preventDefault();
        choose(pasted);
      }
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, []);

  const choose = (next: File | null) => {
    if (!next) return;
    setError(null);
    setResults(null);
    setVisionUnavailable(false);
    if (!next.type.startsWith("image/")) {
      setError(t("Choisissez une image JPEG, PNG ou WebP."));
      return;
    }
    if (next.size > MAX_BYTES) {
      setError(t("Cette image est trop volumineuse (20 Mo maximum)."));
      return;
    }
    setFile(next);
  };

  const search = async () => {
    if (!file || !museum) return;
    setLoading(true);
    setError(null);
    setVisionUnavailable(false);
    try {
      const response = await api.artworks.visualSearch(museum.slug, file, { limit: 24 });
      setResults(response);
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 503) {
        setVisionUnavailable(true);
        setError(t("Le service de recherche visuelle est momentanément indisponible."));
      } else {
        setError(reason instanceof Error ? reason.message : t("Recherche impossible."));
      }
    } finally {
      setLoading(false);
    }
  };

  const reset = () => {
    setFile(null);
    setResults(null);
    setError(null);
  };

  if (!museum) return <Spinner label={t("Ouverture du musée…")} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <Link
            to={`/backoffice/museums/${museumId}/artworks`}
            className="inline-flex items-center gap-2 text-[11px] font-semibold text-ink-muted hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {t("Toutes les œuvres")}
          </Link>
          <p className="eyebrow mt-4">{t("Recherche visuelle")}</p>
          <h1 className="display-title mt-2">{t("Retrouver une œuvre par photo")}</h1>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-ink-muted">
            {t("Importez, glissez-déposez ou collez une photo. La recherche compare l'image aux œuvres publiées et affiche uniquement les correspondances fiables.")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href={`/m/${museum.slug}`}
            target="_blank"
            rel="noreferrer"
            className="btn-secondary"
          >
            <Camera className="h-4 w-4" />
            {t("Expérience client")}
          </a>
          {results ? (
            <button type="button" className="btn-secondary" onClick={reset}>
              <RefreshCw className="h-4 w-4" />
              {t("Nouvelle recherche")}
            </button>
          ) : null}
        </div>
      </div>

      {error ? (
        <Notice title={t("Recherche visuelle")} onDismiss={() => setError(null)}>
          {error}
          {visionUnavailable ? (
            <p className="mt-1">
              {t("Vérifiez que le service de vision est démarré.")}
            </p>
          ) : null}
        </Notice>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <section className="card p-5 md:p-6">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-ink">{t("Image à rechercher")}</h2>
              <p className="mt-1 text-[11px] text-ink-muted">
                {t("JPG, PNG ou WebP · 20 Mo maximum.")}
              </p>
            </div>
            {file ? (
              <button
                type="button"
                onClick={() => setFile(null)}
                className="grid h-8 w-8 place-items-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink"
                aria-label={t("Retirer l'image")}
              >
                <X className="h-4 w-4" />
              </button>
            ) : null}
          </div>

          {preview ? (
            <div className="mt-4 overflow-hidden rounded-xl border border-line bg-black/5">
              <img src={preview} alt={t("Image à rechercher")} className="max-h-[360px] w-full object-contain" />
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragging(false);
                choose(event.dataTransfer.files?.[0] ?? null);
              }}
              className={cn(
                "mt-4 flex min-h-[300px] w-full flex-col items-center justify-center rounded-xl border-2 border-dashed p-6 text-center transition",
                dragging
                  ? "border-ink/40 bg-surface-muted"
                  : "border-line bg-surface-soft hover:border-ink/25",
              )}
            >
              <span className="grid h-14 w-14 place-items-center rounded-2xl bg-surface-muted text-ink-muted">
                <ImageIcon className="h-7 w-7" />
              </span>
              <span className="mt-4 text-sm font-semibold text-ink">
                {t("Glissez-déposez une image")}
              </span>
              <span className="mt-1 text-[11px] text-ink-muted">
                {t("ou cliquez pour choisir un fichier")}
              </span>
              <span className="mt-3 text-[10px] text-ink-muted">
                {t("Vous pouvez aussi coller avec Ctrl+V")}
              </span>
            </button>
          )}

          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="btn-secondary"
            >
              <UploadCloud className="h-4 w-4" />
              {t("Choisir une image")}
            </button>
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              className="btn-secondary sm:hidden"
            >
              <Camera className="h-4 w-4" />
              {t("Prendre une photo")}
            </button>
          </div>

          <button
            type="button"
            className="btn-primary mt-4 w-full"
            onClick={() => void search()}
            disabled={!file || loading}
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
            {loading ? t("Recherche en cours…") : t("Rechercher cette œuvre")}
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(event) => choose(event.target.files?.[0] ?? null)}
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(event) => choose(event.target.files?.[0] ?? null)}
          />
        </section>

        <section className="card p-5 md:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-ink">{t("Résultats")}</h2>
              <p className="mt-1 text-[11px] text-ink-muted">
                {t("Les résultats sous le seuil de confiance ne sont pas affichés.")}
              </p>
            </div>
            {results ? (
              <span className="rounded-full bg-surface-muted px-2.5 py-1 text-[10px] font-semibold text-ink-muted">
                {results.took_ms} ms
              </span>
            ) : null}
          </div>

          {loading ? <Spinner label={t("Comparaison des images…")} /> : null}

          {!loading && !results ? (
            <div className="mt-5">
              <EmptyState
                icon={<Sparkles className="h-6 w-6" />}
                title={t("Aucune recherche lancée")}
                message={t("Sélectionnez une photo pour retrouver les œuvres visuellement proches.")}
              />
            </div>
          ) : null}

          {!loading && results && results.count === 0 ? (
            <div className="mt-5">
              <EmptyState
                icon={<Search className="h-6 w-6" />}
                title={t("Aucune correspondance fiable")}
                message={t("Aucune œuvre ne dépasse le seuil de confiance. Essayez un autre angle ou une photo plus nette.")}
              />
            </div>
          ) : null}

          {!loading && results && results.count > 0 ? (
            <div className="mt-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted">
                <span className="font-semibold text-ink">
                  {results.count} {t("œuvre(s) trouvée(s)")}
                </span>
                <span>
                  {t("Seuil")} {Math.round(results.threshold * 100)} % · {results.provider} ·{" "}
                  {results.model_version}
                </span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
                {results.results.map((item) => (
                  <article
                    key={item.artwork.id}
                    className="overflow-hidden rounded-xl border border-line bg-surface"
                  >
                    <div className="aspect-[4/3] overflow-hidden bg-surface-muted">
                      <img
                        src={item.reference_image_url ?? item.artwork.cover_url ?? ""}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="space-y-3 p-3.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-ink">{item.artwork.title}</p>
                          <p className="truncate text-[10px] text-ink-muted">
                            {item.artwork.collection_name || t("Sans catégorie")}
                          </p>
                        </div>
                        <span
                          className={cn(
                            "shrink-0 rounded-full px-2 py-1 text-[9px] font-bold uppercase",
                            item.match_type === "exact"
                              ? "bg-green-500/10 text-green-700 dark:text-green-400"
                              : "bg-surface-muted text-ink-muted",
                          )}
                        >
                          {item.match_type === "exact" ? t("Exact") : t("Similaire")}
                        </span>
                      </div>
                      <div>
                        <div className="flex items-center justify-between text-[10px] text-ink-muted">
                          <span>{t("Confiance")}</span>
                          <span className="font-semibold text-ink">
                            {Math.round(item.visual_score * 100)} %
                          </span>
                        </div>
                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-muted">
                          <div
                            className="h-full rounded-full bg-ink"
                            style={{ width: `${Math.round(item.visual_score * 100)}%` }}
                          />
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <Link
                          to={`/backoffice/museums/${museumId}/artworks/${item.artwork.id}`}
                          className="btn-secondary flex-1 px-2 py-2 text-[10px]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          {t("Ouvrir")}
                        </Link>
                        <Link
                          to={`/backoffice/museums/${museumId}/artworks/${item.artwork.id}/analytics`}
                          className="grid h-9 w-9 place-items-center rounded-lg border border-line text-ink-muted hover:text-ink"
                          title={t("Analytics")}
                        >
                          <BarChart3 className="h-4 w-4" />
                        </Link>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}
