import {
  createElement,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePublicMuseumSlug } from "./PublicMuseumContext";
import DOMPurify from "dompurify";
import {
  Box,
  Camera,
  CheckCircle2,
  FileText,
  Headphones,
  Landmark,
  Loader2,
  RefreshCw,
  SwitchCamera,
  Video as VideoIcon,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type {
  ArtworkMedia,
  ArtworkVisualSearchResponse,
  ArtworkVisualSearchResult,
  PublicMuseum,
} from "@/lib/types";
import { cn } from "@/lib/cn";
import { getVisitorKey } from "@/lib/visitor";
import { useI18n } from "@/lib/i18n";
import { LanguageToggle } from "@/components/LanguageToggle";



const TW = 192;
const SEARCH = 14;
const LOST_SAD = 30;
const REFRESH_SAD = 8;

type Gray = { g: Uint8Array; w: number; h: number };
type Track = {
  x: number;
  y: number;
  bw: number;
  bh: number;
  pw: number;
  ph: number;
  tpl: Uint8Array;
  lost: number;
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  init: boolean;
};

function extract(f: Gray, cx: number, cy: number, pw: number, ph: number) {
  const x0 = Math.round(cx) - (pw >> 1);
  const y0 = Math.round(cy) - (ph >> 1);
  if (x0 < 0 || y0 < 0 || x0 + pw > f.w || y0 + ph > f.h) return null;
  const out = new Uint8Array(pw * ph);
  for (let j = 0; j < ph; j++) {
    for (let i = 0; i < pw; i++) out[j * pw + i] = f.g[(y0 + j) * f.w + x0 + i];
  }
  return out;
}

function sad(f: Gray, tpl: Uint8Array, pw: number, ph: number, cx: number, cy: number) {
  const x0 = cx - (pw >> 1);
  const y0 = cy - (ph >> 1);
  if (x0 < 0 || y0 < 0 || x0 + pw > f.w || y0 + ph > f.h) return Infinity;
  let s = 0;
  let n = 0;
  for (let j = 0; j < ph; j += 2) {
    const fr = (y0 + j) * f.w + x0;
    const tr = j * pw;
    for (let i = 0; i < pw; i += 2) {
      s += Math.abs(f.g[fr + i] - tpl[tr + i]);
      n++;
    }
  }
  return s / n;
}

function PanoramaViewer({ src, alt }: { src: string; alt?: string }) {
  const [x, setX] = useState(0);
  const drag = useRef<number | null>(null);
  return (
    <div
      role="img"
      aria-label={alt || "Vue panoramique"}
      className="h-48 w-full cursor-grab touch-none rounded-xl bg-white/5 active:cursor-grabbing"
      style={{
        backgroundImage: `url(${src})`,
        backgroundSize: "auto 100%",
        backgroundRepeat: "repeat-x",
        backgroundPositionX: `${x}px`,
      }}
      onPointerDown={(event) => {
        drag.current = event.clientX;
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        if (drag.current === null) return;
        setX((value) => value + event.clientX - (drag.current ?? event.clientX));
        drag.current = event.clientX;
      }}
      onPointerUp={() => {
        drag.current = null;
      }}
    />
  );
}

let modelViewerLoading = false;
function ModelViewer({ src, poster, alt }: { src: string; poster?: string | null; alt?: string }) {
  useEffect(() => {
    if (modelViewerLoading || customElements.get("model-viewer")) return;
    modelViewerLoading = true;
    const script = document.createElement("script");
    script.type = "module";
    script.src = "https://unpkg.com/@google/model-viewer@3/dist/model-viewer.min.js";
    document.head.appendChild(script);
  }, []);
  return createElement("model-viewer", {
    src,
    poster: poster ?? undefined,
    alt: alt || "Modèle 3D",
    "camera-controls": "",
    "auto-rotate": "",
    "shadow-intensity": "1",
    style: {
      width: "100%",
      height: "260px",
      borderRadius: "12px",
      background: "rgba(255,255,255,.05)",
    },
  });
}

export function ArtworkARExperiencePage() {
  const museumSlug = usePublicMuseumSlug();
  const [museum, setMuseum] = useState<PublicMuseum | null>(null);
  const [result, setResult] = useState<ArtworkVisualSearchResult | null>(null);
  const [response, setResponse] = useState<ArtworkVisualSearchResponse | null>(null);
  const [cameraState, setCameraState] = useState<"loading" | "ready" | "error">("loading");
  const [cameraError, setCameraError] = useState("");
  const [activeFacing, setActiveFacing] = useState<string>("unknown");
  const [scanning, setScanning] = useState(false);
  const [scanNotice, setScanNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [cameraRetry, setCameraRetry] = useState(0);
  const [tracked, setTracked] = useState(false);
  const [drawerState, setDrawerState] = useState<"hidden" | "peek" | "open">("hidden");
  const [selectedMedia, setSelectedMedia] = useState<ArtworkMedia | null>(null);
  const visitorKey = useMemo(() => getVisitorKey(), []);
  const detailTrackedRef = useRef(false);
  const { t } = useI18n();

  const rootRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const reticleRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const workRef = useRef<HTMLCanvasElement | null>(null);
  const trackRef = useRef<Track | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanBusyRef = useRef(false);
  const scanFrameRef = useRef<(() => Promise<void>) | null>(null);
  const scanAttemptRef = useRef(0);
  const grabStartRef = useRef<number | null>(null);

  useEffect(() => {
    document.title = "TARIKU — Expérience";
    api.public
      .museum(museumSlug)
      .then(setMuseum)
      .catch(() => setError(t("Musée introuvable.")));
  }, [museumSlug]);

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  };

  useEffect(() => {
    let cancelled = false;
    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraState("error");
        setCameraError("La caméra n'est pas disponible dans ce navigateur.");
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
        const track = stream.getVideoTracks()[0];
        const settings = track?.getSettings?.() ?? {};
        setActiveFacing(
          settings.facingMode === "user"
            ? "user"
            : settings.facingMode === "environment"
              ? "environment"
              : "unknown",
        );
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
            ? "Accès à la caméra refusé. Autorisez la caméra pour lancer l'expérience."
            : t("Caméra indisponible. L'expérience nécessite une caméra."),
        );
      }
    };
    void start();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [facing, cameraRetry]);

  useEffect(() => {
    trackRef.current = null;
    setTracked(false);
    setResult(null);
    setDrawerState("hidden");
    detailTrackedRef.current = false;
  }, [facing]);

  const cover = () => {
    const video = videoRef.current;
    const root = rootRef.current;
    if (!video || !root || !video.videoWidth) return null;
    const cw = root.clientWidth;
    const ch = root.clientHeight;
    const scale = Math.max(cw / video.videoWidth, ch / video.videoHeight);
    return {
      s: scale,
      ox: (cw - video.videoWidth * scale) / 2,
      oy: (ch - video.videoHeight * scale) / 2,
      k: video.videoWidth / TW,
    };
  };

  const grabGray = (): Gray | null => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return null;
    const th = Math.round((TW * video.videoHeight) / video.videoWidth);
    let canvas = workRef.current;
    if (!canvas) {
      canvas = document.createElement("canvas");
      workRef.current = canvas;
    }
    if (canvas.width !== TW || canvas.height !== th) {
      canvas.width = TW;
      canvas.height = th;
    }
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return null;
    context.drawImage(video, 0, 0, TW, th);
    const data = context.getImageData(0, 0, TW, th).data;
    const gray = new Uint8Array(TW * th);
    for (let i = 0, j = 0; i < gray.length; i++, j += 4) {
      gray[i] = (data[j] * 77 + data[j + 1] * 150 + data[j + 2] * 29) >> 8;
    }
    return { g: gray, w: TW, h: th };
  };

  const startTracking = () => {
    const view = cover();
    const frame = grabGray();
    const reticle = reticleRef.current;
    const root = rootRef.current;
    if (!view || !frame || !reticle || !root) return false;
    const rr = reticle.getBoundingClientRect();
    const rt = root.getBoundingClientRect();
    const scx = rr.left - rt.left + rr.width / 2;
    const scy = rr.top - rt.top + rr.height / 2;
    const x = (scx - view.ox) / view.s / view.k;
    const y = (scy - view.oy) / view.s / view.k;
    const bw = rr.width / view.s / view.k;
    const bh = rr.height / view.s / view.k;
    const pw = Math.max(16, Math.round(bw * 0.5));
    const ph = Math.max(16, Math.round(bh * 0.5));
    const tpl = extract(frame, x, y, pw, ph);
    if (!tpl) return false;
    trackRef.current = {
      x, y, bw, bh, pw, ph, tpl,
      lost: 0,
      sx: scx, sy: scy, sw: rr.width, sh: rr.height,
      init: false,
    };
    return true;
  };

  const fitBoxToImage = (url?: string | null) => {
    if (!url) return;
    const image = new Image();
    image.onload = () => {
      const track = trackRef.current;
      if (!track || !image.naturalWidth || !image.naturalHeight) return;
      const ratio = image.naturalWidth / image.naturalHeight;
      let width = track.bw;
      let height = width / ratio;
      if (height > track.bh) {
        height = track.bh;
        width = height * ratio;
      }
      track.bw = width;
      track.bh = height;
    };
    image.src = url;
  };

  const recognize = async (file: Blob) => {
    const payload = new File([file], "scan.jpg", { type: "image/jpeg" });
    const data = await api.artworks.visualSearch(museumSlug, payload, {
      limit: 1,
      source: "ar",
      sessionKey: visitorKey,
    });
    setResponse(data);
    setError(null);
    if (data.count > 0) {
      const first = data.results[0];
      detailTrackedRef.current = false;
      setResult(first);
      setDrawerState("peek");
      setScanNotice(null);
      const ok = startTracking();
      setTracked(ok);
      if (ok) fitBoxToImage(first.reference_image_url ?? first.artwork.cover_url);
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

      // On analyse le centre du repère, pas toute la scène : sinon le mur,
      // le sol et l'interface faussent complètement la comparaison visuelle.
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
        const cropRatios = [0, 0.78, 0.62];
        const ratio = cropRatios[scanAttemptRef.current % cropRatios.length];
        scanAttemptRef.current += 1;
        if (ratio > 0) {
          const side = (Math.min(rr.width, rr.height) * ratio) / coverScale;
          sw = Math.min(video.videoWidth, side);
          sh = Math.min(video.videoHeight, side);
          sx = Math.max(0, Math.min(video.videoWidth - sw, centerX - sw / 2));
          sy = Math.max(0, Math.min(video.videoHeight - sh, centerY - sh / 2));
        }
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
        setError(reason instanceof Error ? reason.message : "Reconnaissance impossible.");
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
  }, [cameraState, result, museumSlug]);

  useEffect(() => {
    if (!tracked || !result) return;
    let raf = 0;
    let last = 0;
    const release = () => {
      trackRef.current = null;
      setTracked(false);
      // La reconnaissance reste affichée même si le suivi visuel de l'overlay
      // est perdu (mouvement, reflet, angle). La fiche ne doit jamais
      // disparaître toute seule.
      setDrawerState((current) => (current === "hidden" ? "peek" : current));
    };
    const loop = (time: number) => {
      raf = requestAnimationFrame(loop);
      if (time - last < 50) return;
      last = time;
      const track = trackRef.current;
      const frame = grabGray();
      const view = cover();
      const overlay = overlayRef.current;
      if (!track || !frame || !view || !overlay) return;
      const bx = Math.round(track.x);
      const by = Math.round(track.y);
      let best = Infinity;
      let nx = bx;
      let ny = by;
      for (let dy = -SEARCH; dy <= SEARCH; dy += 2) {
        for (let dx = -SEARCH; dx <= SEARCH; dx += 2) {
          const score = sad(frame, track.tpl, track.pw, track.ph, bx + dx, by + dy);
          if (score < best) {
            best = score;
            nx = bx + dx;
            ny = by + dy;
          }
        }
      }
      const cx = nx;
      const cy = ny;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const score = sad(frame, track.tpl, track.pw, track.ph, cx + dx, cy + dy);
          if (score < best) {
            best = score;
            nx = cx + dx;
            ny = cy + dy;
          }
        }
      }
      if (best > LOST_SAD) {
        track.lost += 1;
        if (track.lost > 8) {
          release();
          return;
        }
      } else {
        track.lost = 0;
        track.x = nx;
        track.y = ny;
        if (best < REFRESH_SAD) {
          const fresh = extract(frame, nx, ny, track.pw, track.ph);
          if (fresh) track.tpl = fresh;
        }
      }
      const tx = track.x * view.k * view.s + view.ox;
      const ty = track.y * view.k * view.s + view.oy;
      const tw = track.bw * view.k * view.s;
      const th = track.bh * view.k * view.s;
      const smoothing = track.init ? 0.45 : 1;
      track.sx += (tx - track.sx) * smoothing;
      track.sy += (ty - track.sy) * smoothing;
      track.sw += (tw - track.sw) * smoothing;
      track.sh += (th - track.sh) * smoothing;
      track.init = true;
      overlay.style.width = `${track.sw}px`;
      overlay.style.height = `${track.sh}px`;
      overlay.style.transform = `translate3d(${track.sx - track.sw / 2}px, ${track.sy - track.sh / 2}px, 0)`;
      overlay.style.opacity = track.lost > 0 ? "0.45" : "1";
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [tracked, result]);

  useEffect(() => {
    if (!result || drawerState !== "open" || detailTrackedRef.current) return;
    detailTrackedRef.current = true;
    void api.public
      .trackArtwork(museumSlug, result.artwork.slug, {
        event: "VIEW",
        source: "ar-detail",
        session_key: visitorKey,
      })
      .catch(() => undefined);
  }, [drawerState, result, museumSlug, visitorKey]);

  const retry = () => {
    trackRef.current = null;
    scanAttemptRef.current = 0;
    detailTrackedRef.current = false;
    setTracked(false);
    setResult(null);
    setDrawerState("hidden");
    setError(null);
    setScanning(false);
    setScanNotice(null);
  };

  const art = result?.artwork ?? null;
  const media = useMemo<ArtworkMedia[]>(
    () => (art?.media ?? []).slice().sort((a, b) => a.sort_order - b.sort_order),
    [art],
  );

  const openMedia = (item: ArtworkMedia) => {
    setSelectedMedia(item);
    if (!art) return;
    void api.public
      .trackArtwork(museumSlug, art.slug, {
        event: "MEDIA",
        source: "ar-media",
        session_key: visitorKey,
        metadata: { media_id: item.id, kind: item.kind },
      })
      .catch(() => undefined);
  };
  const images = media.filter((item) => item.kind === "IMAGE");
  const poster =
    result?.reference_image_url ??
    art?.cover_url ??
    media.find((item) => item.is_cover)?.file_url ??
    images[0]?.file_url ??
    null;
  const confidence = result ? Math.round(result.visual_score * 100) : 0;
  const exact = result?.match_type === "exact";
  const short = art?.short_description?.trim() ?? "";
  const richDescription = DOMPurify.sanitize(art?.description ?? "", {
    USE_PROFILES: { html: true },
  });
  const facts = [
    ["Créateur", art?.creator],
    ["Période", art?.period],
    ["Origine", art?.origin],
    ["Matériaux", art?.materials],
    ["Dimensions", art?.dimensions],
  ].filter(([, value]) => value && String(value).trim()) as [string, string][];

  const onGrabDown = (event: React.PointerEvent) => {
    grabStartRef.current = event.clientY;
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onGrabUp = (event: React.PointerEvent) => {
    if (grabStartRef.current === null) return;
    const delta = event.clientY - grabStartRef.current;
    grabStartRef.current = null;
    if (delta < -24) setDrawerState("open");
    else if (delta > 24) setDrawerState("peek");
    else setDrawerState((current) => (current === "open" ? "peek" : "open"));
  };

  if (error && !museum && cameraState !== "error") {
    return (
      <div className="grid min-h-[100dvh] place-items-center bg-[#08080a] px-6 text-center text-white">
        <div>
          <Landmark className="mx-auto h-10 w-10 text-white/40" />
          <h1 className="mt-4 text-lg font-semibold">{t("Expérience indisponible")}</h1>
          <p className="mt-2 text-sm text-white/55">{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div ref={rootRef} className="relative h-[100dvh] min-h-[100dvh] w-full overflow-hidden bg-[#08080a] text-white">
      <video
        ref={videoRef}
        playsInline
        muted
        className={cn(
          "absolute inset-0 h-full w-full object-cover transition-opacity duration-500",
          cameraState === "ready" ? "opacity-100" : "opacity-0",
        )}
      />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/45 via-transparent to-black/70" />

      <header className="absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-3 p-4 pt-[calc(env(safe-area-inset-top)+1rem)] md:p-6">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-white/55">
            <span className="h-px w-5 bg-white/35" />
            TARIKU
          </p>
          <p className="mt-1 truncate text-sm font-semibold text-white">
            {museum?.name || "Expérience AR"}
          </p>
        </div>
        <div className="flex flex-col items-center gap-2">
          <LanguageToggle variant="dark" />
          <button
            type="button"
            onClick={() => setFacing((value) => (value === "environment" ? "user" : "environment"))}
            className="grid h-10 w-10 place-items-center rounded-full bg-black/35 text-white backdrop-blur-md transition hover:bg-black/55"
            aria-label={t("Changer de caméra")}
            title={t("Changer de caméra")}
          >
            <SwitchCamera className="h-4 w-4" />
          </button>
          <span className="rounded-full bg-black/30 px-2 py-0.5 text-[8.5px] font-semibold uppercase tracking-wide text-white/65 backdrop-blur-md">
            {activeFacing === "user"
              ? t("Caméra avant")
              : activeFacing === "environment"
                ? t("Caméra arrière")
                : t("Caméra")}
          </span>
        </div>
      </header>

      {cameraState !== "ready" ? (
        <div className="absolute inset-0 z-10 grid place-items-center bg-black/70 p-6 text-center">
          <div className="max-w-sm">
            {cameraState === "loading" ? (
              <>
                <Loader2 className="mx-auto h-8 w-8 animate-spin text-white/70" />
                <p className="mt-4 text-sm font-medium text-white/75">Ouverture de la caméra…</p>
              </>
            ) : (
              <>
                <Camera className="mx-auto h-10 w-10 text-white/40" />
                <p className="mt-4 text-sm leading-relaxed text-white/70">{cameraError}</p>
                <button
                  type="button"
                  onClick={() => setCameraRetry((value) => value + 1)}
                  className="mt-5 inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-xs font-semibold text-black"
                >
                  <Camera className="h-4 w-4" />
                  Réessayer la caméra
                </button>
              </>
            )}
          </div>
        </div>
      ) : null}

      {!result ? (
        <>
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
            <div className="rounded-full border border-white/15 bg-black/45 px-4 py-2 text-[11px] font-medium text-white/80 backdrop-blur-md">
              {scanning ? t("Analyse de l'image…") : scanNotice ?? t("Placez l'œuvre dans le repère")}
            </div>
          </div>
          {error ? (
            <div className="absolute inset-x-5 top-40 z-20 rounded-xl bg-red-600/90 px-3 py-2 text-center text-xs font-medium text-white">
              {error}
            </div>
          ) : null}
        </>
      ) : null}

      {result && tracked ? (
        <>
          <div
            ref={overlayRef}
            className="pointer-events-none absolute left-0 top-0 z-30 opacity-0 transition-opacity duration-300"
            style={{ willChange: "transform, width, height" }}
          >
            <span className="absolute left-0 top-0 h-8 w-8 rounded-tl-lg border-l-[3px] border-t-[3px] border-emerald-300" />
            <span className="absolute right-0 top-0 h-8 w-8 rounded-tr-lg border-r-[3px] border-t-[3px] border-emerald-300" />
            <span className="absolute bottom-0 left-0 h-8 w-8 rounded-bl-lg border-b-[3px] border-l-[3px] border-emerald-300" />
            <span className="absolute bottom-0 right-0 h-8 w-8 rounded-br-lg border-b-[3px] border-r-[3px] border-emerald-300" />
            <div className="absolute inset-x-0 -top-[4.5rem] flex flex-col items-center">
              <div className="max-w-[92%] rounded-2xl border border-white/20 bg-black/55 px-4 py-2 text-center shadow-xl backdrop-blur-md">
                <p className="flex items-center justify-center gap-1.5 text-[9px] font-semibold uppercase tracking-[0.16em] text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" />
                  {exact ? t("Œuvre reconnue") : t("Œuvre probable")} · {confidence} %
                </p>
                <p className="mt-0.5 truncate text-sm font-semibold text-white">{art?.title}</p>
                {[art?.creator, art?.period].filter(Boolean).length ? (
                  <p className="truncate text-[11px] text-white/70">
                    {[art?.creator, art?.period].filter(Boolean).join(" · ")}
                  </p>
                ) : null}
              </div>
              <span className="h-5 w-px bg-gradient-to-b from-white/60 to-transparent" />
            </div>
          </div>
        </>
      ) : null}

      {result ? (
        <div
          className={cn(
            "absolute inset-x-0 bottom-0 z-50 mx-auto flex h-[76%] max-w-[640px] flex-col rounded-t-3xl border-t border-white/15 bg-[#0a0a0e]/95 shadow-[0_-20px_50px_rgba(0,0,0,.45)] backdrop-blur-xl transition-transform duration-500 ease-out",
            drawerState === "open"
              ? "translate-y-0"
              : drawerState === "peek"
                ? "translate-y-[calc(100%-132px)]"
                : "pointer-events-none translate-y-full",
          )}
        >
          <div
            className="flex-none cursor-grab touch-none select-none px-4 pb-3 pt-2.5"
            onPointerDown={onGrabDown}
            onPointerUp={onGrabUp}
            onPointerCancel={() => (grabStartRef.current = null)}
          >
            <i className="mx-auto mb-2.5 block h-1 w-10 rounded-full bg-white/30" />
            <div className="flex items-center gap-3">
              {poster ? (
                <img src={poster} alt="" className="h-[54px] w-[54px] flex-none rounded-xl bg-white/10 object-cover" />
              ) : null}
              <div className="min-w-0 flex-1">
                <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-emerald-300">
                  {exact ? t("Œuvre reconnue") : t("Œuvre probable")} · {confidence} %
                </p>
                <p className="truncate text-base font-semibold leading-tight">{art?.title}</p>
                <p className="truncate text-xs text-white/60">
                  {[art?.creator, art?.period].filter(Boolean).join(" · ") || art?.collection_name || ""}
                </p>
              </div>
              <span
                className={cn(
                  "grid h-[30px] w-[30px] flex-none place-items-center rounded-full bg-white/10 text-sm transition-transform duration-300",
                  drawerState === "open" && "rotate-180",
                )}
              >
                ▲
              </span>
            </div>
            <p
              className={cn(
                "mt-2 text-center text-[11px] text-white/55 transition-opacity",
                drawerState === "open" && "hidden",
              )}
            >
              {t("Tout voir · faites glisser vers le haut")}
            </p>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto border-t border-white/10 px-4 pb-[calc(26px+env(safe-area-inset-bottom))]">
            {media.length ? (
              <>
                <div className="mt-3 flex items-center gap-2 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-emerald-300">
                  {t("Médias")} <span className="h-px flex-1 bg-white/10" />
                </div>
                <div className="-mx-4 mt-2 flex gap-2 overflow-x-auto px-4 pb-2">
                  {media.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => openMedia(item)}
                      className="group w-32 flex-none text-left"
                    >
                      <span className="block h-24 w-32 overflow-hidden rounded-xl bg-white/5 ring-1 ring-white/10">
                        {item.kind === "IMAGE" || item.kind === "PANORAMA" ? (
                          <img
                            src={item.file_url}
                            alt={item.alt_text || item.title}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <span className="grid h-full w-full place-items-center text-white/55">
                            {item.kind === "AUDIO" ? <Headphones className="h-7 w-7" /> : null}
                            {item.kind === "VIDEO" ? <VideoIcon className="h-7 w-7" /> : null}
                            {item.kind === "DOCUMENT" ? <FileText className="h-7 w-7" /> : null}
                            {item.kind === "MODEL3D" ? <Box className="h-7 w-7" /> : null}
                          </span>
                        )}
                      </span>
                      <span className="mt-1 block truncate text-[10px] text-white/65">
                        {item.title || item.caption || item.kind}
                      </span>
                    </button>
                  ))}
                </div>
              </>
            ) : null}

            {short ? <p className="mt-2 text-sm leading-relaxed text-white">{short}</p> : null}
            {art?.collection_name ? (
              <p className="mt-2 text-[11.5px] text-white/55">
                {art.collection_name}
                {art.inventory_number ? ` · ${art.inventory_number}` : ""}
              </p>
            ) : null}
            {facts.length ? (
              <dl className="my-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[13px]">
                {facts.map(([label, value]) => (
                  <div key={label} className="contents">
                    <dt className="text-white/50">{label}</dt>
                    <dd className="text-white/90">{value}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
            {richDescription ? (
              <div
                className="ar-description mt-3"
                dangerouslySetInnerHTML={{ __html: richDescription }}
              />
            ) : null}
            {art?.history?.trim() ? (
              <>
                <div className="mt-5 flex items-center gap-2 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-emerald-300">
                  {t("Histoire")} <span className="h-px flex-1 bg-white/10" />
                </div>
                <p className="mt-2 whitespace-pre-line text-[13px] leading-relaxed text-white/80">{art.history}</p>
              </>
            ) : null}

            <button
              type="button"
              onClick={retry}
              className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-full bg-white/10 px-4 py-2.5 text-xs font-semibold text-white backdrop-blur-md transition hover:bg-white/15"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {t("Scanner une autre œuvre")}
            </button>
            {response?.ambiguous ? (
              <p className="mt-3 rounded-xl border border-amber-300/25 bg-amber-400/10 px-3 py-2 text-center text-[10px] font-medium text-amber-200">
                Plusieurs œuvres sont proches. Affinez le cadrage pour confirmer.
              </p>
            ) : null}
            {response ? (
              <p className="mt-3 text-center text-[9px] text-white/35">
                {response.provider} · {response.model_version} · {response.took_ms} ms
              </p>
            ) : null}
          </div>
        </div>
      ) : null}

      {selectedMedia ? (
        <div className="absolute inset-0 z-[70] grid place-items-center bg-black/90 p-4">
          <button
            type="button"
            onClick={() => setSelectedMedia(null)}
            className="absolute right-4 top-[calc(env(safe-area-inset-top)+1rem)] grid h-9 w-9 place-items-center rounded-full bg-white/10 text-white"
            aria-label={t("Fermer le média")}
          >
            ×
          </button>
          <div className="w-full max-w-xl">
            {selectedMedia.kind === "IMAGE" ? (
              <img src={selectedMedia.file_url} alt={selectedMedia.alt_text || selectedMedia.title} className="max-h-[70dvh] w-full rounded-xl object-contain" />
            ) : null}
            {selectedMedia.kind === "PANORAMA" ? (
              <PanoramaViewer src={selectedMedia.file_url} alt={selectedMedia.alt_text} />
            ) : null}
            {selectedMedia.kind === "VIDEO" ? (
              <video controls autoPlay playsInline src={selectedMedia.file_url} className="w-full rounded-xl bg-black" />
            ) : null}
            {selectedMedia.kind === "AUDIO" ? (
              <audio controls autoPlay src={selectedMedia.file_url} className="w-full" />
            ) : null}
            {selectedMedia.kind === "MODEL3D" ? (
              <ModelViewer src={selectedMedia.file_url} poster={poster} alt={selectedMedia.alt_text} />
            ) : null}
            {selectedMedia.kind === "DOCUMENT" ? (
              <a
                href={selectedMedia.file_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-semibold text-black"
              >
                <FileText className="h-4 w-4" />
                {t("Ouvrir le document")}
              </a>
            ) : null}
            <p className="mt-3 text-center text-xs text-white/65">{selectedMedia.title || selectedMedia.caption}</p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
