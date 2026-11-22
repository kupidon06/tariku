import { useEffect, useRef, useState } from "react";
import {
  AudioLines,
  Box,
  FileText,
  Film,
  ImagePlus,
  Loader2,
  Star,
  Trash2,
  Upload,
} from "lucide-react";
import type { ArtworkMedia } from "@/lib/types";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";

export function ArtworkMediaGallery({
  media,
  uploading,
  onUpload,
  onRemove,
  onCover,
  onInsert,
  onReorder,
}: {
  media: ArtworkMedia[];
  uploading?: boolean;
  onUpload: (files: File[]) => void | Promise<void>;
  onRemove: (id: string) => void | Promise<void>;
  onCover: (id: string) => void | Promise<void>;
  onInsert: (item: ArtworkMedia) => void;
  onReorder: (ids: string[]) => void | Promise<void>;
}) {
  const { t } = useI18n();
  const inputRef = useRef<HTMLInputElement>(null);
  const uploadRef = useRef(onUpload);
  uploadRef.current = onUpload;
  const [dragOver, setDragOver] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const [pasteHint, setPasteHint] = useState(false);

  useEffect(() => {
    const handlePaste = (event: ClipboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target?.closest(".ck-editor") ||
        target?.closest("input, textarea, select, [contenteditable='true']")
      ) {
        return;
      }
      const files = Array.from(event.clipboardData?.files ?? []);
      if (!files.length) return;
      event.preventDefault();
      void uploadRef.current(files);
      setPasteHint(true);
      window.setTimeout(() => setPasteHint(false), 2200);
    };
    document.addEventListener("paste", handlePaste);
    return () => document.removeEventListener("paste", handlePaste);
  }, []);

  const addFiles = (files: FileList | File[] | null) => {
    if (!files) return;
    const items = Array.from(files);
    if (items.length) void uploadRef.current(items);
  };

  const handleReorder = (targetIndex: number) => {
    if (dragIndex === null || dragIndex === targetIndex) {
      setDragIndex(null);
      setDropIndex(null);
      return;
    }
    const reordered = [...media];
    const [item] = reordered.splice(dragIndex, 1);
    reordered.splice(targetIndex, 0, item);
    setDragIndex(null);
    setDropIndex(null);
    void onReorder(reordered.map((entry) => entry.id));
  };

  return (
    <div
      onDragOver={(event) => {
        event.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragOver(false);
        addFiles(event.dataTransfer.files);
      }}
    >
      <div className="mb-3 flex items-center justify-between">
        <span className="text-[11px] font-semibold text-ink-muted">
          {media.length} {t("média(s)")}
        </span>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-[11px] font-semibold text-brand-ink transition hover:bg-brand-dark disabled:opacity-50"
        >
          {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
          {uploading ? t("Import…") : t("Ajouter des médias")}
        </button>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/*,audio/*,video/*,.pdf,.doc,.docx,.txt,.csv,.xlsx,.zip,.glb,.gltf,.usdz,.obj"
        multiple
        className="hidden"
        onChange={(event) => {
          addFiles(event.target.files);
          if (inputRef.current) inputRef.current.value = "";
        }}
      />

      {media.length === 0 ? (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          className={cn(
            "grid w-full place-items-center rounded-xl border-2 border-dashed bg-surface-soft px-4 py-10 text-center transition",
            dragOver ? "border-ink/40 bg-surface-muted" : "border-line hover:border-ink/25",
          )}
        >
          <ImagePlus className="h-8 w-8 text-ink-muted" />
          <span className="mt-2 text-xs font-semibold text-ink">
            {t("Glissez-déposez, cliquez ou collez (Ctrl+V)")}
          </span>
          <span className="mt-1 text-[10px] text-ink-muted">
            {t("Images, audios, vidéos, documents et modèles 3D")}
          </span>
        </button>
      ) : (
        <div
          className={cn(
            "grid grid-cols-2 gap-2 rounded-xl border-2 border-dashed p-2 transition sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6",
            dragOver ? "border-ink/30 bg-surface-soft" : "border-transparent",
          )}
        >
          {media.map((item, index) => (
            <div
              key={item.id}
              draggable
              onDragStart={(event) => {
                setDragIndex(index);
                setDropIndex(index);
                event.dataTransfer.effectAllowed = "move";
                event.stopPropagation();
              }}
              onDragOver={(event) => {
                event.preventDefault();
                event.stopPropagation();
                setDropIndex(index);
              }}
              onDrop={(event) => {
                event.preventDefault();
                event.stopPropagation();
                handleReorder(index);
              }}
              onDragEnd={() => {
                setDragIndex(null);
                setDropIndex(null);
              }}
              className={cn(
                "group relative aspect-square overflow-hidden rounded-xl border border-line bg-surface-muted transition",
                dragIndex === index && "opacity-50",
                dropIndex === index && dragIndex !== null && dragIndex !== index && "z-10 ring-2 ring-ink/30",
              )}
            >
              <MediaThumb item={item} />
              <div className="pointer-events-none absolute inset-0 bg-black/0 transition group-hover:bg-black/25" />

              <span className="absolute right-1.5 top-1.5 rounded-md bg-black/60 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wide text-white">
                {item.kind === "MODEL3D" ? "3D" : item.kind}
              </span>
              {(item.kind === "IMAGE" || item.kind === "PANORAMA") ? (
                <span
                  className={cn(
                    "absolute bottom-1.5 left-1.5 rounded-md px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wide text-white",
                    item.embedding_ready ? "bg-green-600/80" : "bg-amber-600/80",
                  )}
                  title={item.embedding_error || undefined}
                >
                  {item.embedding_ready ? t("Indexé") : t("Non indexé")}
                </span>
              ) : null}

              {item.is_cover ? (
                <span className="absolute left-1.5 top-1.5 grid h-5 w-5 place-items-center rounded-md bg-brand text-brand-ink">
                  <Star className="h-3 w-3 fill-current" />
                </span>
              ) : null}

              <div className="absolute inset-x-1.5 bottom-1.5 flex justify-end gap-1 opacity-0 transition group-hover:opacity-100">
                <button
                  type="button"
                  onClick={() => onInsert(item)}
                  className="rounded-lg bg-white/90 px-2 py-1 text-[9px] font-bold text-ink hover:bg-brand"
                >
                  {t("Insérer")}
                </button>
                {!item.is_cover && (item.kind === "IMAGE" || item.kind === "PANORAMA") ? (
                  <button
                    type="button"
                    onClick={() => void onCover(item.id)}
                    className="grid h-6 w-6 place-items-center rounded-lg bg-white/90 text-ink hover:bg-brand"
                    title={t("Définir en couverture")}
                  >
                    <Star className="h-3 w-3" />
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => void onRemove(item.id)}
                  className="grid h-6 w-6 place-items-center rounded-lg bg-white/90 text-red-600 hover:bg-red-500 hover:text-white"
                  title={t("Supprimer")}
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            </div>
          ))}

          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={uploading}
            className="grid aspect-square place-items-center rounded-xl border-2 border-dashed border-line text-ink-muted transition hover:border-ink/25 hover:text-ink"
          >
            {uploading ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImagePlus className="h-5 w-5" />}
          </button>
        </div>
      )}

      <p className="mt-2 text-[10px] text-ink-muted">
        {t("Glissez une vignette pour la réordonner. La couverture est indépendante de l'ordre.")}
      </p>
      {pasteHint ? (
        <p className="mt-1 text-[10px] font-semibold text-green-600">
          {t("Média collé depuis le presse-papiers.")}
        </p>
      ) : null}
    </div>
  );
}

function MediaThumb({ item }: { item: ArtworkMedia }) {
  if (item.kind === "IMAGE" || item.kind === "PANORAMA") {
    return <img src={item.file_url} alt={item.alt_text} className="h-full w-full object-cover" />;
  }
  if (item.kind === "VIDEO") {
    return <video src={item.file_url} muted playsInline preload="metadata" className="h-full w-full object-cover" />;
  }
  return (
    <div className="grid h-full w-full place-items-center bg-surface-soft text-ink-muted">
      <div className="text-center">
        {item.kind === "AUDIO" ? <AudioLines className="mx-auto h-7 w-7" /> : null}
        {item.kind === "DOCUMENT" ? <FileText className="mx-auto h-7 w-7" /> : null}
        {item.kind === "MODEL3D" ? <Box className="mx-auto h-7 w-7" /> : null}
        <p className="mt-1 px-2 text-[8px] font-bold uppercase tracking-wide">{item.kind}</p>
      </div>
    </div>
  );
}
