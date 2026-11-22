import {
  Suspense,
  createElement,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { Link } from "react-router-dom";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import {
  Float,
  OrbitControls,
  RoundedBox,
  useTexture,
  useVideoTexture,
} from "@react-three/drei";
import * as THREE from "three";
import DOMPurify from "dompurify";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  FileText,
  Headphones,
  RefreshCw,
  X,
} from "lucide-react";
import { api } from "@/lib/api";
import type { Artwork, ArtworkMedia, ArtworkVisualSearchResult } from "@/lib/types";
import { useI18n } from "@/lib/i18n";
import { LanguageToggle } from "@/components/LanguageToggle";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useThemeStore } from "@/lib/theme";
import { cn } from "@/lib/cn";

function publicMediaUrl(url?: string | null) {
  if (!url) return "";
  try {
    const parsed = new URL(url, window.location.origin);
    return parsed.pathname.startsWith("/media/") ? parsed.pathname : parsed.href;
  } catch {
    return url;
  }
}

const FALLBACK_TEXTURE = (() => {
  if (typeof document === "undefined") return "";
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 640;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  const gradient = ctx.createLinearGradient(0, 0, 512, 640);
  gradient.addColorStop(0, "#1e1b4b");
  gradient.addColorStop(0.55, "#0f172a");
  gradient.addColorStop(1, "#020617");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 512, 640);
  ctx.strokeStyle = "rgba(165,180,252,.34)";
  ctx.lineWidth = 2;
  ctx.strokeRect(24, 24, 464, 592);
  ctx.fillStyle = "rgba(255,255,255,.78)";
  ctx.font = "600 28px Inter, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("TARIKU", 256, 312);
  ctx.fillStyle = "rgba(255,255,255,.38)";
  ctx.font = "400 15px Inter, sans-serif";
  ctx.fillText("TARIKU 3D", 256, 342);
  return canvas.toDataURL();
})();

function stageCameraZ() {
  if (typeof window === "undefined") return 9;
  const aspect = window.innerWidth / Math.max(1, window.innerHeight);
  return aspect < 0.75 ? 9 : 8.55;
}

function ResponsiveCamera() {
  const { camera, size } = useThree();
  useEffect(() => {
    const aspect = size.width / Math.max(1, size.height);
    camera.position.set(0, 0, aspect < 0.75 ? 9 : 8.55);
    camera.updateProjectionMatrix();
  }, [camera, size.width, size.height]);
  return null;
}



function cardTexture(item: ArtworkMedia) {
  const canvas = document.createElement("canvas");
  canvas.width = 960;
  canvas.height = 600;
  const ctx = canvas.getContext("2d");
  if (!ctx) return FALLBACK_TEXTURE;
  const gradient = ctx.createLinearGradient(0, 0, 960, 600);
  gradient.addColorStop(0, "#111827");
  gradient.addColorStop(0.55, "#0b1120");
  gradient.addColorStop(1, "#020617");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 960, 600);
  ctx.strokeStyle = "rgba(148,163,184,.28)";
  ctx.lineWidth = 3;
  ctx.strokeRect(26, 26, 908, 548);
  ctx.beginPath();
  ctx.arc(480, 245, 62, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255,255,255,.08)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,.45)";
  ctx.lineWidth = 4;
  if (item.kind === "AUDIO") {
    ctx.beginPath();
    ctx.moveTo(455, 220);
    ctx.lineTo(455, 270);
    ctx.lineTo(505, 245);
    ctx.closePath();
    ctx.stroke();
  } else if (item.kind === "DOCUMENT") {
    ctx.strokeRect(445, 205, 70, 80);
    ctx.beginPath();
    ctx.moveTo(462, 228);
    ctx.lineTo(498, 228);
    ctx.moveTo(462, 245);
    ctx.lineTo(498, 245);
    ctx.moveTo(462, 262);
    ctx.lineTo(485, 262);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(458, 212);
    ctx.lineTo(458, 278);
    ctx.lineTo(514, 245);
    ctx.closePath();
    ctx.stroke();
  }
  const label =
    item.kind === "AUDIO"
      ? "AUDIO"
      : item.kind === "DOCUMENT"
        ? "DOCUMENT"
        : item.kind === "MODEL3D"
          ? "3D"
          : "VIDÉO";
  ctx.fillStyle = "rgba(255,255,255,.42)";
  ctx.font = "600 16px Inter, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(label, 480, 345);
  ctx.fillStyle = "rgba(255,255,255,.82)";
  ctx.font = "600 26px Inter, sans-serif";
  const title = (item.title || item.alt_text || item.caption || "").slice(0, 34);
  ctx.fillText(title, 480, 395);
  return canvas.toDataURL();
}

function ModelViewer({
  src,
  poster,
  alt,
  interactive = false,
}: {
  src: string;
  poster?: string | null;
  alt?: string;
  interactive?: boolean;
}) {
  useEffect(() => {
    if (customElements.get("model-viewer")) return;
    const script = document.createElement("script");
    script.type = "module";
    script.src = "https://unpkg.com/@google/model-viewer@3/dist/model-viewer.min.js";
    document.head.appendChild(script);
  }, []);
  return createElement("model-viewer", {
    src,
    poster: poster ?? undefined,
    alt: alt || "Modèle 3D",
    "interaction-prompt": "none",
    "shadow-intensity": "1",
    ...(interactive
      ? { "camera-controls": "", "touch-action": "none" }
      : { "disable-zoom": "" }),
    style: { width: "100%", height: "100%", background: "transparent" },
  });
}

function CarouselGroup({
  index,
  direction,
  children,
}: {
  index: number;
  direction: number;
  children: ReactNode;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const animation = useRef({ progress: 1, direction: 1 });

  useEffect(() => {
    animation.current = { progress: 0, direction: direction || 1 };
  }, [index, direction]);

  useFrame((_state, delta) => {
    const group = groupRef.current;
    if (!group) return;
    const animationState = animation.current;
    if (animationState.progress >= 1) {
      group.position.x = 0;
      group.rotation.y = 0;
      return;
    }
    animationState.progress = Math.min(1, animationState.progress + delta * 4.2);
    const eased = 1 - Math.pow(1 - animationState.progress, 3);
    group.position.x = animationState.direction * 0.95 * (1 - eased);
    group.rotation.y = -animationState.direction * 0.12 * (1 - eased);
  });

  return <group ref={groupRef}>{children}</group>;
}

function Frame({
  width,
  height,
  children,
  onClick,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = 1,
  dark = true,
}: {
  width: number;
  height: number;
  children: ReactNode;
  onClick?: () => void;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
  dark?: boolean;
}) {
  return (
    <group
      position={position}
      rotation={rotation}
      scale={scale}
      onClick={
        onClick
          ? (event) => {
              event.stopPropagation();
              onClick();
            }
          : undefined
      }
    >
      <RoundedBox
        args={[width + 0.14, height + 0.14, 0.06]}
        radius={0.07}
        smoothness={4}
        position={[0, 0, -0.05]}
      >
        <meshStandardMaterial
          color={dark ? "#11131a" : "#e7e7e2"}
          metalness={dark ? 0.68 : 0.25}
          roughness={0.28}
        />
      </RoundedBox>
      {children}
    </group>
  );
}

function ImagePanel({
  item,
  width,
  height,
  ...frame
}: {
  item: ArtworkMedia;
  width: number;
  height: number;
  onClick?: () => void;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
  dark?: boolean;
}) {
  const texture = useTexture(publicMediaUrl(item.file_url)) as THREE.Texture;
  useEffect(() => {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    texture.needsUpdate = true;
  }, [texture]);
  return (
    <Frame width={width} height={height} {...frame}>
      <mesh>
        <planeGeometry args={[width, height]} />
        <meshStandardMaterial
          map={texture}
          roughness={0.45}
          metalness={0.04}
          emissiveMap={texture}
          emissive="#ffffff"
          emissiveIntensity={0.07}
        />
      </mesh>
    </Frame>
  );
}

function VideoPanel({
  item,
  playing,
  width,
  height,
  ...frame
}: {
  item: ArtworkMedia;
  playing: boolean;
  width: number;
  height: number;
  onClick?: () => void;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
  dark?: boolean;
}) {
  const texture = useVideoTexture(publicMediaUrl(item.file_url), {
    start: playing,
    muted: false,
    loop: true,
  }) as THREE.VideoTexture;
  return (
    <Frame width={width} height={height} {...frame}>
      <mesh>
        <planeGeometry args={[width, height]} />
        <meshStandardMaterial map={texture} toneMapped={false} />
      </mesh>
    </Frame>
  );
}

function CardPanel({
  item,
  width,
  height,
  ...frame
}: {
  item: ArtworkMedia;
  width: number;
  height: number;
  onClick?: () => void;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
  dark?: boolean;
}) {
  const src = useMemo(() => cardTexture(item), [item]);
  const texture = useTexture(src) as THREE.Texture;
  return (
    <Frame width={width} height={height} {...frame}>
      <mesh>
        <planeGeometry args={[width, height]} />
        <meshStandardMaterial map={texture} toneMapped={false} />
      </mesh>
    </Frame>
  );
}

function CoverStage({ artwork, dark }: { artwork: Artwork; dark: boolean }) {
  const src =
    publicMediaUrl(artwork.cover_url) ||
    publicMediaUrl(
      artwork.media.find(
        (item) => item.kind === "IMAGE" || item.kind === "PANORAMA",
      )?.file_url,
    ) ||
    FALLBACK_TEXTURE;
  const texture = useTexture(src) as THREE.Texture;
  useEffect(() => {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    texture.needsUpdate = true;
  }, [texture]);
  const image = texture.image as { width?: number; height?: number } | undefined;
  const aspect = image?.width && image?.height ? image.width / image.height : 0.78;
  let height = 2.1;
  let width = height * aspect;
  if (width > 2.45) {
    width = 2.45;
    height = width / aspect;
  }
  return (
    <Canvas dpr={[1, 2]} camera={{ position: [0, 0, stageCameraZ()], fov: 40 }} style={{ touchAction: "none" }}>
      <ResponsiveCamera />
      <color attach="background" args={[dark ? "#05060a" : "#f5f5f2"]} />
      <ambientLight intensity={dark ? 1.15 : 1.5} />
      <directionalLight position={[3, 4, 5]} intensity={dark ? 2.1 : 1.6} />
      <Suspense fallback={null}>
        <Float speed={1} rotationIntensity={0.01} floatIntensity={0.1}>
          <Frame width={width} height={height} dark={dark}>
            <mesh>
              <planeGeometry args={[width, height]} />
              <meshStandardMaterial map={texture} roughness={0.45} metalness={0.04} />
            </mesh>
          </Frame>
        </Float>
      </Suspense>
      <OrbitControls
        makeDefault
        enablePan={false}
        enableZoom
        enableRotate
        minDistance={4.5}
        maxDistance={9}
      />
    </Canvas>
  );
}

function MediaStage({
  artwork,
  media,
  selectedIndex,
  onSelect,
  playing,
  cover,
  direction,
  dark,
  onActivate,
}: {
  artwork: Artwork;
  media: ArtworkMedia[];
  selectedIndex: number;
  onSelect: (index: number) => void;
  playing: boolean;
  cover: string | null;
  direction: number;
  dark: boolean;
  onActivate: () => void;
}) {
  const selected = media[selectedIndex];
  if (!selected) return <CoverStage artwork={artwork} dark={dark} />;
  if (selected.kind === "MODEL3D") {
    return <ModelViewer src={selected.file_url} poster={cover} alt={artwork.title} />;
  }

  const previous = media.length > 1 ? media[(selectedIndex - 1 + media.length) % media.length] : null;
  const next = media.length > 2 ? media[(selectedIndex + 1) % media.length] : null;

  return (
    <Canvas dpr={[1, 2]} camera={{ position: [0, 0, stageCameraZ()], fov: 38 }} style={{ touchAction: "none" }}>
      <ResponsiveCamera />
      <color attach="background" args={[dark ? "#05060a" : "#f5f5f2"]} />
      <ambientLight intensity={dark ? 0.95 : 1.45} />
      <directionalLight position={[3, 4, 5]} intensity={dark ? 2.1 : 1.5} />
      <directionalLight position={[-4, -1, 2]} intensity={dark ? 0.8 : 0.5} />

      <CarouselGroup index={selectedIndex} direction={direction}>
        <Suspense fallback={null}>
          <Float speed={1.1} rotationIntensity={0.035} floatIntensity={0.16}>
            {selected.kind === "VIDEO" ? (
              <VideoPanel
                item={selected}
                playing={playing}
                width={2.0}
                height={1.12}
                position={[0, 0, 0.3]}
                dark={dark}
                onClick={onActivate}
              />
            ) : selected.kind === "IMAGE" || selected.kind === "PANORAMA" ? (
              <ImagePanel
                item={selected}
                width={1.95}
                height={1.5}
                position={[0, 0, 0.3]}
                dark={dark}
                onClick={onActivate}
              />
            ) : (
              <CardPanel
                item={selected}
                width={1.95}
                height={1.22}
                position={[0, 0, 0.3]}
                dark={dark}
                onClick={onActivate}
              />
            )}
          </Float>
        </Suspense>

        {previous ? (
          <Suspense fallback={null}>
            {previous.kind === "IMAGE" || previous.kind === "PANORAMA" ? (
              <ImagePanel
                item={previous}
                width={0.95}
                height={0.7}
                position={[-1.55, -0.05, -0.8]}
                rotation={[0, 0.38, 0]}
                scale={0.8}
                dark={dark}
                onClick={() => onSelect((selectedIndex - 1 + media.length) % media.length)}
              />
            ) : (
              <CardPanel
                item={previous}
                width={0.95}
                height={0.6}
                position={[-1.55, -0.05, -0.8]}
                rotation={[0, 0.38, 0]}
                scale={0.8}
                dark={dark}
                onClick={() => onSelect((selectedIndex - 1 + media.length) % media.length)}
              />
            )}
          </Suspense>
        ) : null}

        {next ? (
          <Suspense fallback={null}>
            {next.kind === "IMAGE" || next.kind === "PANORAMA" ? (
              <ImagePanel
                item={next}
                width={0.95}
                height={0.7}
                position={[1.55, -0.05, -0.8]}
                rotation={[0, -0.38, 0]}
                scale={0.8}
                dark={dark}
                onClick={() => onSelect((selectedIndex + 1) % media.length)}
              />
            ) : (
              <CardPanel
                item={next}
                width={0.95}
                height={0.6}
                position={[1.55, -0.05, -0.8]}
                rotation={[0, -0.38, 0]}
                scale={0.8}
                dark={dark}
                onClick={() => onSelect((selectedIndex + 1) % media.length)}
              />
            )}
          </Suspense>
        ) : null}
      </CarouselGroup>

      <OrbitControls
        makeDefault
        enablePan={false}
        enableZoom
        enableRotate
        minDistance={4.5}
        maxDistance={9}
      />
    </Canvas>
  );
}





function ImmersiveMediaViewer({
  item,
  poster,
  artworkTitle,
  onClose,
}: {
  item: ArtworkMedia;
  poster: string | null;
  artworkTitle: string;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const url = publicMediaUrl(item.file_url);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[160] bg-black/95 p-3 backdrop-blur-md md:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={item.title || artworkTitle}
      onClick={onClose}
    >
      <div
        className="mx-auto flex h-full w-full max-w-[1500px] flex-col"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-2 flex shrink-0 items-center justify-between gap-3 text-white">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">
              {item.title || item.alt_text || artworkTitle}
            </p>
            <p className="text-[10px] uppercase tracking-[0.16em] text-white/45">
              {artworkTitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-white/20 bg-white/10 text-white/80 backdrop-blur-md transition hover:bg-white/20 hover:text-white"
            aria-label={t("Fermer le média")}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex min-h-0 flex-1 items-center justify-center">
          {item.kind === "VIDEO" ? (
            <video
              key={url}
              src={url}
              controls
              autoPlay
              loop
              playsInline
              className="max-h-full max-w-full rounded-3xl bg-black object-contain shadow-2xl"
            />
          ) : item.kind === "AUDIO" ? (
            <div className="w-full max-w-2xl rounded-3xl border border-white/15 bg-white/[0.06] p-8 text-center text-white backdrop-blur-2xl">
              <Headphones className="mx-auto h-12 w-12 text-white/45" />
              <p className="mt-4 text-base font-semibold">
                {item.title || t("Audio")}
              </p>
              <audio src={url} controls autoPlay className="mx-auto mt-6 w-full" />
            </div>
          ) : item.kind === "DOCUMENT" ? (
            <div className="w-full max-w-xl rounded-3xl border border-white/15 bg-white/[0.06] p-8 text-center text-white backdrop-blur-2xl">
              <FileText className="mx-auto h-12 w-12 text-white/45" />
              <p className="mt-4 text-base font-semibold">
                {item.title || t("Document")}
              </p>
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-6 inline-flex rounded-full bg-white px-5 py-2.5 text-xs font-semibold text-black"
              >
                {t("Ouvrir le document")}
              </a>
            </div>
          ) : item.kind === "MODEL3D" ? (
            <div className="h-full max-h-[85dvh] w-full overflow-hidden rounded-3xl border border-white/15 bg-[#0b0d12]">
              <ModelViewer src={url} poster={poster} alt={artworkTitle} interactive />
            </div>
          ) : (
            <img
              key={url}
              src={url}
              alt={item.alt_text || item.title || artworkTitle}
              className="max-h-full max-w-full rounded-3xl object-contain shadow-2xl"
            />
          )}
        </div>
      </div>
    </div>
  );
}

export function RecognizedArtworkHUD({
  artwork,
  result,
  museumSlug,
  visitorKey,
  homePath,
  onScanAnother,
}: {
  artwork: Artwork;
  result: ArtworkVisualSearchResult;
  museumSlug: string;
  visitorKey: string;
  homePath: string;
  onScanAnother: () => void;
}) {
  const { t } = useI18n();
  const theme = useThemeStore((state) => state.theme);
  const dark = theme === "dark";
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const [sheetHeight, setSheetHeight] = useState(18);
  const [immersiveMedia, setImmersiveMedia] = useState<ArtworkMedia | null>(null);
  const [sheetDragging, setSheetDragging] = useState(false);
  const sheetDragStart = useRef<{ y: number; height: number } | null>(null);
  const swipeStart = useRef<{ x: number; y: number; time: number } | null>(null);

  const media = useMemo(
    () => [...artwork.media].sort((a, b) => a.sort_order - b.sort_order),
    [artwork.media],
  );
  const selected = media[selectedIndex] ?? null;
  const cover =
    result.reference_image_url ??
    artwork.cover_url ??
    media.find((item) => item.kind === "IMAGE")?.file_url ??
    null;
  const description = useMemo(
    () =>
      DOMPurify.sanitize(artwork.description || "", {
        USE_PROFILES: { html: true },
      }),
    [artwork.description],
  );
  const facts = [
    [t("Créateur"), artwork.creator],
    [t("Période"), artwork.period],
    [t("Origine"), artwork.origin],
    [t("Matériaux"), artwork.materials],
    [t("Dimensions"), artwork.dimensions],
    [t("Inventaire"), artwork.inventory_number],
  ].filter(([, value]) => value && String(value).trim()) as [string, string][];

  const selectedUrl = selected ? publicMediaUrl(selected.file_url) : "";

  useEffect(() => {
    if (media.length < 2 || immersiveMedia || sheetHeight > 30) return;
    const timer = window.setTimeout(() => {
      selectRef.current((selectedIndex + 1) % media.length);
    }, 5500);
    return () => window.clearTimeout(timer);
  }, [media.length, selectedIndex, immersiveMedia, sheetHeight]);

  const select = (index: number) => {
    if (!media.length) return;
    const nextIndex = (index + media.length) % media.length;
    let delta = nextIndex - selectedIndex;
    if (Math.abs(delta) > media.length / 2) delta = delta > 0 ? delta - media.length : delta + media.length;
    setDirection(delta >= 0 ? 1 : -1);
    setSelectedIndex(nextIndex);
    const item = media[nextIndex];
    void api.public
      .trackArtwork(museumSlug, artwork.slug, {
        event: "MEDIA",
        source: "ar-3d",
        session_key: visitorKey,
        metadata: { media_id: item.id, kind: item.kind },
      })
      .catch(() => undefined);
  };

  const selectRef = useRef(select);
  selectRef.current = select;

  const activateSelected = () => {
    if (!selected) return;
    setImmersiveMedia(selected);
    void api.public
      .trackArtwork(museumSlug, artwork.slug, {
        event: "MEDIA",
        source: "ar-immersive",
        session_key: visitorKey,
        metadata: { media_id: selected.id, kind: selected.kind },
      })
      .catch(() => undefined);
  };

  const onStagePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    swipeStart.current = {
      x: event.clientX,
      y: event.clientY,
      time: Date.now(),
    };
  };

  const onStagePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const start = swipeStart.current;
    swipeStart.current = null;
    if (!start) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    const elapsed = Date.now() - start.time;
    if (Math.abs(dx) > 70 && Math.abs(dy) < 45 && elapsed < 450) {
      select(selectedIndex + (dx < 0 ? 1 : -1));
    }
  };

  const onStagePointerCancel = () => {
    swipeStart.current = null;
  };

  const details = (
    <div className="space-y-4">
      <div>
        <h1 className="mt-3 text-xl font-semibold leading-tight text-ink">
          {artwork.title}
        </h1>
        {artwork.short_description ? (
          <p className="mt-2 text-xs leading-relaxed text-ink-soft dark:text-white/60">
            {artwork.short_description}
          </p>
        ) : null}
      </div>

      {facts.length ? (
        <dl className="grid grid-cols-2 gap-2">
          {facts.map(([label, value]) => (
            <div
              key={label}
              className="rounded-xl border border-line bg-surface-soft px-2.5 py-2 dark:border-white/10 dark:bg-white/[0.04]"
            >
              <dt className="text-[8.5px] font-semibold uppercase tracking-[0.14em] text-ink-muted dark:text-white/40">
                {label}
              </dt>
              <dd className="mt-0.5 text-[11px] font-medium text-ink dark:text-white/80">{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      {description ? (
        <div>
          <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-ink-muted dark:text-white/40">
            {t("Description")}
          </p>
          <div
            className="mt-2 text-[11px] leading-relaxed text-ink-soft [&_a]:underline [&_p]:mb-2 [&_strong]:text-ink dark:text-white/65 dark:[&_strong]:text-white"
            dangerouslySetInnerHTML={{ __html: description }}
          />
        </div>
      ) : null}

      {artwork.history ? (
        <div>
          <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-ink-muted dark:text-white/40">
            {t("Contexte historique")}
          </p>
          <p className="mt-2 whitespace-pre-line text-[11px] leading-relaxed text-ink-soft dark:text-white/65">
            {artwork.history}
          </p>
        </div>
      ) : null}
    </div>
  );


  const sheetSnapPoints = [18, 48, 78];

  const onSheetPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    sheetDragStart.current = { y: event.clientY, height: sheetHeight };
    setSheetDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onSheetPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const start = sheetDragStart.current;
    if (!start) return;
    const delta = ((start.y - event.clientY) / window.innerHeight) * 100;
    setSheetHeight(Math.min(82, Math.max(16, start.height + delta)));
  };

  const finishSheetDrag = () => {
    const start = sheetDragStart.current;
    if (!start) return;
    sheetDragStart.current = null;
    setSheetDragging(false);
    if (Math.abs(sheetHeight - start.height) < 2) {
      setSheetHeight(sheetHeight < 40 ? 48 : 18);
      return;
    }
    const nearest = sheetSnapPoints.reduce((best, point) =>
      Math.abs(point - sheetHeight) < Math.abs(best - sheetHeight) ? point : best,
    );
    setSheetHeight(nearest);
  };


  return (
    <div className="relative h-[100dvh] w-full overflow-hidden bg-surface-soft text-ink">
      <div
        className="absolute inset-0"
        onPointerDown={onStagePointerDown}
        onPointerUp={onStagePointerUp}
        onPointerCancel={onStagePointerCancel}
      >
        <MediaStage
          artwork={artwork}
          media={media}
          selectedIndex={selectedIndex}
          onSelect={select}
          onActivate={activateSelected}
          playing={false}
          cover={cover}
          direction={direction}
          dark={dark}
        />
      </div>
      <div className="pointer-events-none absolute inset-0 hidden bg-[radial-gradient(circle_at_50%_50%,transparent_35%,rgba(2,6,23,.35)_100%)] dark:block" />

      <header className="pointer-events-none absolute left-3 right-3 top-[calc(env(safe-area-inset-top)+0.75rem)] z-50 flex justify-center lg:left-[360px]">
        <div className="pointer-events-auto flex w-full max-w-[1200px] items-center justify-between gap-2 rounded-3xl border border-white/40 bg-white/45 px-2 py-1.5 shadow-[0_12px_40px_rgba(15,23,42,.18)] backdrop-blur-2xl dark:border-white/15 dark:bg-black/35">
          <div className="flex min-w-0 items-center gap-1">
            <button
              type="button"
              onClick={onScanAnother}
              className="inline-flex items-center gap-2 rounded-2xl px-3 py-2 text-[11px] font-semibold text-ink-muted transition hover:bg-white/45 hover:text-ink dark:text-white/75 dark:hover:bg-white/10 dark:hover:text-white"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t("Scanner une autre œuvre")}</span>
            </button>
            <Link
              to={homePath}
              className="hidden rounded-2xl px-3 py-2 text-[11px] font-medium text-ink-muted transition hover:bg-white/45 hover:text-ink dark:text-white/55 dark:hover:bg-white/10 dark:hover:text-white sm:inline-flex"
            >
              {t("Retour au musée")}
            </Link>
          </div>
          <div className="flex items-center gap-1">
            <ThemeToggle className="bg-white/20 hover:bg-white/35 dark:bg-white/5 dark:hover:bg-white/10" />
            <LanguageToggle
              variant={dark ? "dark" : "light"}
              className="border-white/30 bg-white/20 dark:border-white/10 dark:bg-white/5"
            />
          </div>
        </div>
      </header>

      <div className="pointer-events-none absolute inset-x-0 top-[5.5rem] z-20 flex justify-center gap-1.5">
        {media.map((item, index) => (
          <span
            key={item.id}
            className={cn(
              "h-1.5 rounded-full transition-all",
              index === selectedIndex
                ? "w-6 bg-ink dark:bg-white"
                : "w-1.5 bg-ink/25 dark:bg-white/25",
            )}
          />
        ))}
      </div>

      <div className="pointer-events-none absolute inset-y-0 left-2 right-2 z-20 flex items-center justify-between">
        <button
          type="button"
          onClick={() => select(selectedIndex - 1)}
          disabled={media.length < 2}
          className="pointer-events-auto grid h-10 w-10 place-items-center rounded-full border border-line bg-surface/90 text-ink-muted shadow-card backdrop-blur-md transition hover:bg-surface-muted hover:text-ink disabled:opacity-25 dark:border-white/15 dark:bg-black/45 dark:text-white/75 dark:hover:bg-black/65 dark:hover:text-white"
          aria-label={t("Média précédent")}
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <button
          type="button"
          onClick={() => select(selectedIndex + 1)}
          disabled={media.length < 2}
          className="pointer-events-auto grid h-10 w-10 place-items-center rounded-full border border-line bg-surface/90 text-ink-muted shadow-card backdrop-blur-md transition hover:bg-surface-muted hover:text-ink disabled:opacity-25 dark:border-white/15 dark:bg-black/45 dark:text-white/75 dark:hover:bg-black/65 dark:hover:text-white"
          aria-label={t("Média suivant")}
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-3 z-20 hidden justify-center lg:flex">
        <span className="rounded-full border border-line bg-surface/80 px-3 py-1.5 text-[9px] font-medium text-ink-muted backdrop-blur-md dark:border-white/10 dark:bg-black/35 dark:text-white/35">
          {t("Glissez pour tourner · pincez pour zoomer")}
        </span>
      </div>

      <aside className="fixed bottom-3 left-3 top-3 z-40 hidden w-[340px] overflow-hidden rounded-3xl border border-line bg-surface/55 shadow-2xl backdrop-blur-2xl dark:border-white/10 dark:bg-[#0b0d12]/55 lg:flex lg:flex-col">
        <div className="px-4 pb-3 pt-4">
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-muted dark:text-white/45">
            {t("Détails")}
          </p>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6">{details}</div>
      </aside>

      {sheetHeight > 30 ? (
        <button
          type="button"
          onClick={() => setSheetHeight(18)}
          className="fixed inset-0 z-30 bg-black/10 backdrop-blur-[1px] lg:hidden"
          aria-label={t("Fermer les détails")}
        />
      ) : null}

      <div className="fixed inset-x-0 bottom-0 z-40 lg:hidden">
        <div
          style={{ height: `${sheetHeight}dvh` }}
          className={cn(
            "flex flex-col overflow-hidden rounded-t-3xl border-t border-line bg-surface/65 shadow-2xl backdrop-blur-2xl dark:border-white/10 dark:bg-[#0b0d12]/65",
            !sheetDragging && "transition-[height] duration-300",
          )}
        >
          <div
            role="button"
            tabIndex={0}
            onPointerDown={onSheetPointerDown}
            onPointerMove={onSheetPointerMove}
            onPointerUp={finishSheetDrag}
            onPointerCancel={finishSheetDrag}
            className="relative flex shrink-0 touch-none cursor-grab items-center justify-between gap-3 px-4 pb-2 pt-4 text-left active:cursor-grabbing"
            aria-label={t("Faire glisser pour afficher les détails")}
          >
            <span className="absolute left-1/2 top-1.5 h-1 w-10 -translate-x-1/2 rounded-full bg-line dark:bg-white/20" />
            <span className="min-w-0">
              <span className="block text-[9px] font-semibold uppercase tracking-[0.16em] text-ink-muted dark:text-white/35">
                {t("Détails")}
              </span>
              <span className="mt-0.5 block truncate text-xs font-semibold text-ink dark:text-white/85">
                {artwork.title}
              </span>
            </span>
            {sheetHeight > 50 ? (
              <ChevronDown className="h-4 w-4 shrink-0 text-ink-muted dark:text-white/45" />
            ) : (
              <ChevronUp className="h-4 w-4 shrink-0 text-ink-muted dark:text-white/45" />
            )}
          </div>
          <div className="relative min-h-0 flex-1">
            <div
              className={cn(
                "h-full px-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]",
                sheetHeight >= 76 ? "overflow-y-auto" : "overflow-hidden",
              )}
            >
              {details}
            </div>
            {sheetHeight < 76 ? (
              <div
                className="absolute inset-0 z-10 touch-none"
                onWheel={(event) => {
                  event.preventDefault();
                  setSheetHeight(78);
                }}
                onTouchStart={(event) => {
                  event.preventDefault();
                  setSheetHeight(78);
                }}
                onTouchMove={(event) => {
                  event.preventDefault();
                  setSheetHeight(78);
                }}
                aria-hidden="true"
              />
            ) : null}
          </div>
        </div>
      </div>

      {immersiveMedia ? (
        <ImmersiveMediaViewer
          item={immersiveMedia}
          poster={cover}
          artworkTitle={artwork.title}
          onClose={() => setImmersiveMedia(null)}
        />
      ) : null}
    </div>
  );
}
