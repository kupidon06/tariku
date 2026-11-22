import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Camera, Loader2, ScanLine, SwitchCamera } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { ArtworkVisualSearchResult, PublicMuseum } from "@/lib/types";
import { getVisitorKey } from "@/lib/visitor";
import { useI18n } from "@/lib/i18n";
import { LanguageToggle } from "@/components/LanguageToggle";
import {
  usePublicMuseumPaths,
  usePublicMuseumSlug,
} from "./PublicMuseumContext";
import { RecognizedArtworkHUD } from "./RecognizedArtworkHUD";

export function ArtworkARExperiencePage() {
  const museumSlug = usePublicMuseumSlug();
  const paths = usePublicMuseumPaths();
  const { t } = useI18n();
  const [museum, setMuseum] = useState<PublicMuseum | null>(null);
  const [result, setResult] = useState<ArtworkVisualSearchResult | null>(null);
  const [cameraState, setCameraState] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  const [cameraError, setCameraError] = useState("");
  const [scanning, setScanning] = useState(false);
  const [scanNotice, setScanNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [cameraRetry, setCameraRetry] = useState(0);
  const visitorKey = useMemo(() => getVisitorKey(), []);

  const rootRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const reticleRef = useRef<HTMLDivElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanBusyRef = useRef(false);
  const scanFrameRef = useRef<(() => Promise<void>) | null>(null);

  useEffect(() => {
    document.title = "TARIKU — Expérience AR";
    api.public
      .museum(museumSlug)
      .then(setMuseum)
      .catch(() => setError(t("Musée introuvable.")));
  }, [museumSlug, t]);

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  };

  useEffect(() => {
    if (result) return;
    let cancelled = false;
    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraState("error");
        setCameraError(t("La caméra n'est pas disponible dans ce navigateur."));
        return;
      }
      setCameraState("loading");
      setCameraError("");
      stopCamera();
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facing },
            width: { ideal: 1600 },
            height: { ideal: 1200 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setCameraState("ready");
      } catch (reason) {
        const name = (reason as { name?: string })?.name;
        setCameraState("error");
        setCameraError(
          name === "NotAllowedError"
            ? t("Accès à la caméra refusé. Autorisez la caméra pour lancer l'expérience.")
            : t("Caméra indisponible. L'expérience nécessite une caméra."),
        );
      }
    };
    void start();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [facing, cameraRetry, result, t]);

  const recognize = async (file: Blob) => {
    const payload = new File([file], "scan.jpg", { type: "image/jpeg" });
    const data = await api.artworks.visualSearch(museumSlug, payload, {
      limit: 1,
      source: "ar",
      sessionKey: visitorKey,
    });
    if (data.count > 0) {
      const first = data.results[0];
      setResult(first);
      setScanNotice(null);
      setError(null);
      stopCamera();
      void api.public
        .trackArtwork(museumSlug, first.artwork.slug, {
          event: "VIEW",
          source: "ar-3d",
          session_key: visitorKey,
        })
        .catch(() => undefined);
    } else {
      setScanNotice(t("Œuvre non reconnue — ajustez le cadrage."));
    }
    return data;
  };

  const scanFrame = async () => {
    if (scanBusyRef.current || result || !museumSlug || document.hidden) return;
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;
    scanBusyRef.current = true;
    setScanning(true);
    setError(null);
    setScanNotice(null);
    try {
      const root = rootRef.current;
      const reticle = reticleRef.current;
      let sx = 0;
      let sy = 0;
      let sw = video.videoWidth;
      let sh = video.videoHeight;

      if (root && reticle) {
        const rt = root.getBoundingClientRect();
        const rr = reticle.getBoundingClientRect();
        const coverScale = Math.max(
          rt.width / video.videoWidth,
          rt.height / video.videoHeight,
        );
        const ox = (rt.width - video.videoWidth * coverScale) / 2;
        const oy = (rt.height - video.videoHeight * coverScale) / 2;
        const centerX = (rr.left - rt.left + rr.width / 2 - ox) / coverScale;
        const centerY = (rr.top - rt.top + rr.height / 2 - oy) / coverScale;
        sw = Math.min(video.videoWidth, rr.width / coverScale);
        sh = Math.min(video.videoHeight, rr.height / coverScale);
        sx = Math.max(0, Math.min(video.videoWidth - sw, centerX - sw / 2));
        sy = Math.max(0, Math.min(video.videoHeight - sh, centerY - sh / 2));
      }

      const maxSide = 960;
      const outputScale = Math.min(1, maxSide / Math.max(sw, sh));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(sw * outputScale));
      canvas.height = Math.max(1, Math.round(sh * outputScale));
      canvas
        .getContext("2d")
        ?.drawImage(video, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", 0.86),
      );
      if (blob) await recognize(blob);
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 503) {
        setError(t("Le service de reconnaissance est indisponible."));
      } else {
        setError(reason instanceof Error ? reason.message : t("Reconnaissance impossible."));
      }
    } finally {
      setScanning(false);
      scanBusyRef.current = false;
    }
  };

  scanFrameRef.current = scanFrame;

  useEffect(() => {
    if (cameraState !== "ready" || result) return;
    const timer = window.setInterval(() => {
      void scanFrameRef.current?.();
    }, 2200);
    return () => window.clearInterval(timer);
  }, [cameraState, result]);

  const retry = () => {
    setResult(null);
    setCameraState("loading");
    setCameraRetry((value) => value + 1);
    setScanning(false);
    setScanNotice(null);
    setError(null);
  };

  const artwork = result?.artwork ?? null;
  if (error && !museum && cameraState !== "error") {
    return (
      <div className="grid min-h-[100dvh] place-items-center bg-[#08080a] px-6 text-center text-white">
        <div>
          <Camera className="mx-auto h-10 w-10 text-white/40" />
          <h1 className="mt-4 text-lg font-semibold">{t("Expérience indisponible")}</h1>
          <p className="mt-2 text-sm text-white/55">{error}</p>
        </div>
      </div>
    );
  }

  if (artwork && result) {
    return (
      <RecognizedArtworkHUD
        artwork={artwork}
        result={result}
        museumSlug={museumSlug}
        visitorKey={visitorKey}
        homePath={paths.home}
        onScanAnother={retry}
      />
    );
  }

  return (
    <div
      ref={rootRef}
      className="relative h-[100dvh] min-h-[100dvh] w-full overflow-hidden bg-[#08080a] text-white"
    >
      <video
        ref={videoRef}
        playsInline
        muted
        className={
          cameraState === "ready"
            ? "absolute inset-0 h-full w-full object-cover opacity-100 transition-opacity duration-500"
            : "absolute inset-0 h-full w-full object-cover opacity-0"
        }
      />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/45 via-transparent to-black/70" />

      <header className="absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-3 p-4 pt-[calc(env(safe-area-inset-top)+1rem)] md:p-6">
        <div className="min-w-0">
          <Link to={paths.home} className="text-[10px] font-semibold uppercase tracking-[0.18em] text-white/55">
            TARIKU
          </Link>
          <p className="mt-1 truncate text-sm font-semibold text-white">
            {museum?.name || t("Reconnaissance AR")}
          </p>
        </div>
        <div className="flex flex-col items-center gap-2">
          <LanguageToggle variant="dark" />
          <button
            type="button"
            onClick={() =>
              setFacing((value) => (value === "environment" ? "user" : "environment"))
            }
            className="grid h-10 w-10 place-items-center rounded-full bg-black/35 text-white backdrop-blur-md transition hover:bg-black/55"
            aria-label={t("Changer de caméra")}
            title={t("Changer de caméra")}
          >
            <SwitchCamera className="h-4 w-4" />
          </button>
        </div>
      </header>

      {cameraState !== "ready" ? (
        <div className="absolute inset-0 z-10 grid place-items-center bg-black/70 p-6 text-center">
          <div className="max-w-sm">
            {cameraState === "loading" ? (
              <>
                <Loader2 className="mx-auto h-8 w-8 animate-spin text-white/70" />
                <p className="mt-4 text-sm font-medium text-white/75">
                  {t("Ouverture de la caméra…")}
                </p>
              </>
            ) : (
              <>
                <Camera className="mx-auto h-10 w-10 text-white/40" />
                <p className="mt-4 text-sm leading-relaxed text-white/70">
                  {cameraError}
                </p>
                <button
                  type="button"
                  onClick={() => setCameraRetry((value) => value + 1)}
                  className="mt-5 inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-xs font-semibold text-black"
                >
                  <Camera className="h-4 w-4" />
                  {t("Réessayer la caméra")}
                </button>
              </>
            )}
          </div>
        </div>
      ) : null}

      <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center p-6">
        <div ref={reticleRef} className="relative aspect-[4/3] w-full max-w-md">
          <span className="absolute left-0 top-0 h-10 w-10 rounded-tl-xl border-l-[3px] border-t-[3px] border-white/85" />
          <span className="absolute right-0 top-0 h-10 w-10 rounded-tr-xl border-r-[3px] border-t-[3px] border-white/85" />
          <span className="absolute bottom-0 left-0 h-10 w-10 rounded-bl-xl border-b-[3px] border-l-[3px] border-white/85" />
          <span className="absolute bottom-0 right-0 h-10 w-10 rounded-br-xl border-b-[3px] border-r-[3px] border-white/85" />
          {scanning ? <span className="scan-line" /> : null}
        </div>
      </div>

      <div className="absolute inset-x-0 top-24 z-20 flex justify-center px-4">
        <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-black/45 px-4 py-2 text-[11px] font-medium text-white/80 backdrop-blur-md">
          {scanning ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : (
            <ScanLine className="h-3 w-3" />
          )}
          {scanning
            ? t("Analyse de l'image…")
            : scanNotice ?? t("Placez l'œuvre dans le repère")}
        </div>
      </div>

      {error ? (
        <div className="absolute inset-x-5 top-40 z-20 rounded-xl bg-red-600/90 px-3 py-2 text-center text-xs font-medium text-white">
          {error}
        </div>
      ) : null}
    </div>
  );
}
