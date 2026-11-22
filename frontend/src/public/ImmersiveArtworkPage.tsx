import { Suspense, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { usePublicMuseumPaths, usePublicMuseumSlug } from "./PublicMuseumContext";
import { Canvas } from "@react-three/fiber";
import {
  Float,
  Html,
  MeshReflectorMaterial,
  OrbitControls,
  Sparkles,
  useTexture,
} from "@react-three/drei";
import * as THREE from "three";
import DOMPurify from "dompurify";
import {
  ArrowLeft,
  Box,
  Camera,
  Loader2,
  Pause,
  Play,
  Sparkles as SparklesIcon,
  X,
} from "lucide-react";
import { api } from "@/lib/api";
import type { Artwork, PublicMuseum } from "@/lib/types";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { LanguageToggle } from "@/components/LanguageToggle";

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
  ctx.fillText("Œuvre sans visuel", 256, 342);
  return canvas.toDataURL();
})();

function coverFor(artwork: Artwork) {
  const image = artwork.media.find(
    (item) => item.kind === "IMAGE" || item.kind === "PANORAMA",
  );
  return publicMediaUrl(artwork.cover_url || image?.file_url || "") || FALLBACK_TEXTURE;
}

type Placement = {
  artwork: Artwork;
  position: [number, number, number];
  rotation: number;
  scale: number;
  hero: boolean;
};

function buildPlacements(artworks: Artwork[]): Placement[] {
  if (!artworks.length) return [];
  const [hero, ...rest] = artworks;
  const placements: Placement[] = [
    {
      artwork: hero,
      position: [0, 1.68, 0.2],
      rotation: 0,
      scale: 1.28,
      hero: true,
    },
  ];
  if (rest.length === 1) {
    placements.push({
      artwork: rest[0],
      position: [2.25, 1.5, -1.35],
      rotation: -0.38,
      scale: 0.92,
      hero: false,
    });
    return placements;
  }
  const count = rest.length;
  const spread = Math.min(2.0, 0.48 * Math.max(count - 1, 1));
  rest.forEach((artwork, index) => {
    const angle = count <= 1 ? 0 : -spread / 2 + (spread * index) / (count - 1);
    const radius = 4.25;
    placements.push({
      artwork,
      position: [
        Math.sin(angle) * radius,
        1.45 + (index % 2 === 0 ? 0.14 : -0.04),
        -Math.cos(angle) * radius + 1.15,
      ],
      rotation: -angle * 0.62,
      scale: 0.9,
      hero: false,
    });
  });
  return placements;
}

function ArtworkCard({
  artwork,
  placement,
  selected,
  onSelect,
}: {
  artwork: Artwork;
  placement: Placement;
  selected: boolean;
  onSelect: (artwork: Artwork) => void;
}) {
  const texture = useTexture(coverFor(artwork)) as THREE.Texture;
  useEffect(() => {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    texture.needsUpdate = true;
  }, [texture]);

  const image = texture.image as { width?: number; height?: number } | undefined;
  const aspect = image?.width && image?.height ? image.width / image.height : 0.78;
  let height = placement.hero ? 2.02 : 1.38;
  let width = height * aspect;
  const maxWidth = placement.hero ? 2.55 : 1.85;
  if (width > maxWidth) {
    width = maxWidth;
    height = width / aspect;
  }
  const frame = 0.11;

  return (
    <Float
      speed={placement.hero ? 1.1 : 1.5}
      rotationIntensity={placement.hero ? 0.035 : 0.07}
      floatIntensity={placement.hero ? 0.14 : 0.22}
      position={placement.position}
      rotation={[0, placement.rotation, 0]}
      scale={placement.scale}
    >
      <group
        onClick={(event) => {
          event.stopPropagation();
          onSelect(artwork);
        }}
        onPointerOver={() => {
          document.body.style.cursor = "pointer";
        }}
        onPointerOut={() => {
          document.body.style.cursor = "";
        }}
      >
        {selected ? (
          <mesh position={[0, 0, -0.08]}>
            <planeGeometry args={[width + 0.36, height + 0.36]} />
            <meshBasicMaterial color="#34d399" transparent opacity={0.16} />
          </mesh>
        ) : null}

        <mesh position={[0, 0, -0.055]}>
          <boxGeometry args={[width + frame, height + frame, 0.1]} />
          <meshStandardMaterial
            color={selected ? "#1d3a31" : "#11131a"}
            metalness={0.72}
            roughness={0.28}
            emissive={selected ? "#064e3b" : "#000000"}
            emissiveIntensity={selected ? 0.55 : 0}
          />
        </mesh>

        <mesh position={[0, 0, 0.005]} receiveShadow>
          <planeGeometry args={[width, height]} />
          <meshStandardMaterial
            map={texture}
            roughness={0.48}
            metalness={0.04}
            emissiveMap={texture}
            emissive="#ffffff"
            emissiveIntensity={0.06}
          />
        </mesh>

        {selected ? (
          <mesh position={[0, -height / 2 - 0.055, 0.06]}>
            <planeGeometry args={[width, 0.018]} />
            <meshBasicMaterial color="#34d399" transparent opacity={0.9} />
          </mesh>
        ) : null}

        <Html
          center
          position={[0, -height / 2 - 0.2, 0.08]}
          distanceFactor={placement.hero ? 8 : 9}
          style={{ pointerEvents: "none" }}
        >
          <div className="max-w-[220px] rounded-full border border-white/10 bg-black/45 px-3 py-1 text-center text-[10px] font-medium text-white/80 backdrop-blur-md">
            <span className="block truncate">{artwork.title}</span>
          </div>
        </Html>
      </group>
    </Float>
  );
}

function Scene({
  artworks,
  selectedId,
  onSelect,
  autoRotate,
}: {
  artworks: Artwork[];
  selectedId: string | null;
  onSelect: (artwork: Artwork | null) => void;
  autoRotate: boolean;
}) {
  const placements = useMemo(() => buildPlacements(artworks), [artworks]);
  return (
    <>
      <color attach="background" args={["#05060a"]} />
      <fog attach="fog" args={["#05060a", 8, 20]} />

      <ambientLight intensity={0.32} />
      <hemisphereLight args={["#c7d2fe", "#08080c", 0.7]} />
      <spotLight
        position={[4, 6, 4]}
        angle={0.55}
        penumbra={1}
        intensity={3.2}
        color="#93c5fd"
      />
      <spotLight
        position={[-4.5, 4.5, 2]}
        angle={0.6}
        penumbra={1}
        intensity={2.1}
        color="#fbbf24"
      />
      <pointLight position={[0, 2.4, 4]} intensity={1.1} color="#ffffff" />

      <mesh rotation-x={-Math.PI / 2} position-y={0}>
        <planeGeometry args={[44, 44]} />
        <MeshReflectorMaterial
          blur={[300, 100]}
          resolution={1024}
          mixBlur={1}
          mixStrength={26}
          roughness={0.9}
          depthScale={1.2}
          minDepthThreshold={0.4}
          maxDepthThreshold={1.4}
          color="#08090f"
          metalness={0.58}
          mirror={0.55}
        />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.012, 0]}>
        <ringGeometry args={[1.8, 1.87, 80]} />
        <meshBasicMaterial color="#6366f1" transparent opacity={0.4} />
      </mesh>

      <Sparkles
        count={110}
        scale={[14, 6, 12]}
        size={2.1}
        speed={0.25}
        opacity={0.5}
        color="#a5b4fc"
      />

      <Suspense fallback={null}>
        {placements.map((placement) => (
          <ArtworkCard
            key={placement.artwork.id}
            artwork={placement.artwork}
            placement={placement}
            selected={placement.artwork.id === selectedId}
            onSelect={onSelect}
          />
        ))}
      </Suspense>

      <OrbitControls
        makeDefault
        enablePan={false}
        enableDamping
        dampingFactor={0.06}
        minDistance={3.2}
        maxDistance={9.5}
        minPolarAngle={Math.PI / 3.2}
        maxPolarAngle={Math.PI / 2.05}
        target={[0, 1.55, 0]}
        autoRotate={autoRotate}
        autoRotateSpeed={0.42}
      />
    </>
  );
}

export function ImmersiveArtworkPage() {
  const { t } = useI18n();
  const museumSlug = usePublicMuseumSlug();
  const paths = usePublicMuseumPaths();
  const [museum, setMuseum] = useState<PublicMuseum | null>(null);
  const [artworks, setArtworks] = useState<Artwork[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Artwork | null>(null);
  const [autoRotate, setAutoRotate] = useState(true);
  const [webgl] = useState(() => {
    if (typeof document === "undefined") return true;
    try {
      const canvas = document.createElement("canvas");
      return Boolean(canvas.getContext("webgl2") || canvas.getContext("webgl"));
    } catch {
      return false;
    }
  });

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    Promise.all([
      api.public.museum(museumSlug),
      api.public.museumArtworks(museumSlug, 24),
    ])
      .then(([museumData, artworkData]) => {
        if (cancelled) return;
        setMuseum(museumData);
        setArtworks(artworkData);
        document.title = `${museumData.name} — Galerie immersive`;
      })
      .catch((reason) => {
        if (cancelled) return;
        setError(reason instanceof Error ? reason.message : t("Galerie indisponible."));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [museumSlug]);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setAutoRotate(false);
    }
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelected(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const description = useMemo(
    () => DOMPurify.sanitize(selected?.description || "", { USE_PROFILES: { html: true } }),
    [selected],
  );
  const selectedCover = selected ? coverFor(selected) : null;

  if (!webgl) {
    return (
      <div className="grid min-h-[100dvh] place-items-center bg-[#05060a] px-6 text-center text-white">
        <div className="max-w-sm">
          <Box className="mx-auto h-10 w-10 text-white/30" />
          <h1 className="mt-4 text-lg font-semibold">{t("Galerie 3D indisponible")}</h1>
          <p className="mt-2 text-xs leading-relaxed text-white/50">
            Ce navigateur ne prend pas en charge WebGL. La fiche du musée reste
            accessible.
          </p>
          <Link
            to={paths.home}
            className="mt-4 inline-flex rounded-full bg-white px-4 py-2 text-xs font-semibold text-black"
          >
            {t("Retour au musée")}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-[100dvh] w-full overflow-hidden bg-[#05060a] text-white">
      <Canvas
        dpr={[1, 1.8]}
        camera={{ position: [0, 1.8, 6.7], fov: 42 }}
        gl={{ antialias: true, alpha: false }}
        onPointerMissed={() => setSelected(null)}
      >
        <Suspense fallback={null}>
          <Scene
            artworks={artworks}
            selectedId={selected?.id ?? null}
            onSelect={(artwork) => setSelected(artwork)}
            autoRotate={autoRotate}
          />
        </Suspense>
      </Canvas>

      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_38%,transparent_20%,rgba(0,0,0,.62)_100%)]" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-black/65 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-black/70 to-transparent" />

      <header className="absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-3 p-4 pt-[calc(env(safe-area-inset-top)+1rem)] md:p-6">
        <LanguageToggle variant="dark" />
        <div className="flex min-w-0 items-center gap-3">
          <Link
            to={paths.home}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-white/10 bg-black/35 text-white/80 backdrop-blur-md transition hover:bg-black/55 hover:text-white"
            aria-label={t("Retour au musée")}
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-[9px] font-semibold uppercase tracking-[0.18em] text-white/45">
              <SparklesIcon className="h-3 w-3" />
              Galerie immersive
            </p>
            <p className="mt-1 truncate text-sm font-semibold text-white">
              {museum?.name || "TARIKU"}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAutoRotate((value) => !value)}
            className="grid h-10 w-10 place-items-center rounded-full border border-white/10 bg-black/35 text-white/75 backdrop-blur-md transition hover:bg-black/55 hover:text-white"
            aria-label={autoRotate ? "Mettre la rotation en pause" : "Reprendre la rotation"}
            title={autoRotate ? "Pause" : "Reprendre"}
          >
            {autoRotate ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          </button>
          <Link
            to={paths.scan}
            className="inline-flex h-10 items-center gap-2 rounded-full border border-white/10 bg-black/35 px-4 text-[11px] font-semibold text-white/80 backdrop-blur-md transition hover:bg-black/55 hover:text-white"
          >
            <Camera className="h-4 w-4" />
            Scanner
          </Link>
        </div>
      </header>

      {loading ? (
        <div className="absolute inset-0 z-10 grid place-items-center bg-[#05060a]/70">
          <div className="text-center">
            <Loader2 className="mx-auto h-7 w-7 animate-spin text-white/65" />
            <p className="mt-3 text-xs text-white/55">Construction de la galerie…</p>
          </div>
        </div>
      ) : null}

      {!loading && error ? (
        <div className="absolute inset-0 z-10 grid place-items-center p-6">
          <div className="max-w-sm rounded-2xl border border-white/10 bg-black/45 p-6 text-center backdrop-blur-xl">
            <Box className="mx-auto h-8 w-8 text-white/35" />
            <p className="mt-3 text-sm font-semibold">{t("Galerie indisponible")}</p>
            <p className="mt-1 text-xs leading-relaxed text-white/50">{error}</p>
            <Link
              to={paths.home}
              className="mt-4 inline-flex rounded-full bg-white px-4 py-2 text-xs font-semibold text-black"
            >
              {t("Retour au musée")}
            </Link>
          </div>
        </div>
      ) : null}

      {!loading && !error && artworks.length === 0 ? (
        <div className="absolute inset-0 z-10 grid place-items-center p-6">
          <div className="max-w-sm rounded-2xl border border-white/10 bg-black/45 p-6 text-center backdrop-blur-xl">
            <Box className="mx-auto h-8 w-8 text-white/35" />
            <p className="mt-3 text-sm font-semibold">Aucune œuvre publiée</p>
            <p className="mt-1 text-xs leading-relaxed text-white/50">
              La galerie immersive apparaîtra dès qu'une œuvre sera publiée.
            </p>
          </div>
        </div>
      ) : null}

      <div className="pointer-events-none absolute inset-x-0 bottom-5 z-20 flex justify-center px-4">
        <p className="rounded-full border border-white/10 bg-black/35 px-4 py-1.5 text-[10px] text-white/45 backdrop-blur-md">
          Glissez pour explorer · cliquez sur une œuvre
        </p>
      </div>

      {selected ? (
        <aside className="absolute bottom-20 left-4 z-30 w-[min(390px,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-white/10 bg-[#0a0c12]/85 shadow-2xl backdrop-blur-2xl md:bottom-6">
          <div className="flex items-start gap-3 p-4">
            {selectedCover ? (
              <img
                src={selectedCover}
                alt={selected.title}
                className="h-16 w-16 shrink-0 rounded-xl border border-white/10 object-cover"
              />
            ) : null}
            <div className="min-w-0 flex-1">
              <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-emerald-300">
                Œuvre sélectionnée
              </p>
              <h2 className="mt-1 truncate text-base font-semibold text-white">
                {selected.title}
              </h2>
              <p className="mt-0.5 truncate text-[11px] text-white/55">
                {[selected.creator, selected.period, selected.collection_name]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white/10 text-white/60 transition hover:bg-white/20 hover:text-white"
              aria-label="Fermer la fiche"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {selected.short_description ? (
            <p className="border-t border-white/10 px-4 py-3 text-xs leading-relaxed text-white/75">
              {selected.short_description}
            </p>
          ) : null}
          {description ? (
            <div
              className="ar-description max-h-36 overflow-y-auto border-t border-white/10 px-4 py-3"
              dangerouslySetInnerHTML={{ __html: description }}
            />
          ) : null}
        </aside>
      ) : null}
    </div>
  );
}
