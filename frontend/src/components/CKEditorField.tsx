import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useI18n } from "@/lib/i18n";
import { CKEditor } from "@ckeditor/ckeditor5-react";
import {
  AlertCircle,
  Languages,
  Loader2,
  ShieldCheck,
  Sparkles,
  Wand2,
  X,
} from "lucide-react";
import {
  ClassicEditor,
  Essentials,
  Paragraph,
  Bold,
  Italic,
  Link,
  List,
  Heading,
  Image,
  ImageToolbar,
  ImageUpload,
  ImageCaption,
  ImageStyle,
  ImageResize,
  GeneralHtmlSupport,
  Plugin,
  ButtonView,
  IconFileUpload,
  Underline,
  Strikethrough,
  FontColor,
  FontBackgroundColor,
  Alignment,
  Indent,
  BlockQuote,
  CodeBlock,
  RemoveFormat,
  SourceEditing,
  Table,
  TableToolbar,
  HorizontalLine,
  Autoformat,
  FindAndReplace,
} from "ckeditor5";
import "ckeditor5/ckeditor5.css";
import "ckeditor5/ckeditor5-content.css";
import type { ArtworkMedia } from "@/lib/types";

class UploadAdapter {
  loader: any;
  uploadFile: (file: File) => Promise<ArtworkMedia>;

  constructor(loader: any, uploadFile: (file: File) => Promise<ArtworkMedia>) {
    this.loader = loader;
    this.uploadFile = uploadFile;
  }

  upload() {
    return this.loader.file.then(async (file: File) => {
      const media = await this.uploadFile(file);
      return { default: media.file_url };
    });
  }

  abort() {
    // L'upload HTTP n'est pas annulable via fetch dans cette version.
  }
}

class MuseumMediaUpload extends Plugin {
  static get pluginName() {
    return "MuseumMediaUpload";
  }

  init() {
    const editor = this.editor;
    editor.ui.componentFactory.add("museumMediaUpload", (locale: any) => {
      const view = new ButtonView(locale);
      view.set({
        label: "Média",
        icon: IconFileUpload,
        tooltip: "Importer une image, un audio, une vidéo, un document ou un modèle 3D",
        withText: false,
      });
      view.on("execute", () => {
        const upload = (editor as any).tarikuUpload as
          | ((file: File) => Promise<ArtworkMedia>)
          | undefined;
        if (!upload) return;
        const input = document.createElement("input");
        input.type = "file";
        input.multiple = true;
        input.accept =
          "image/*,audio/*,video/*,.pdf,.doc,.docx,.txt,.csv,.xlsx,.zip,.glb,.gltf,.usdz,.obj";
        input.onchange = async () => {
          const files = Array.from(input.files ?? []);
          if (!files.length) return;
          view.isEnabled = false;
          try {
            for (const file of files) {
              const media = await upload(file);
              insertMediaIntoEditor(editor, media);
            }
          } catch (error) {
            console.error("Import média CKEditor", error);
          } finally {
            view.isEnabled = true;
          }
        };
        input.click();
      });
      return view;
    });
  }
}

export function insertMediaIntoEditor(editor: any, media: ArtworkMedia) {
  if (!editor) return;
  const url = media.file_url;
  const caption = media.caption || media.title || "";
  const safeCaption = caption.replace(/</g, "&lt;").replace(/>/g, "&gt;");
  let html = "";

  if (media.kind === "IMAGE" || media.kind === "PANORAMA") {
    html = `<figure class="image"><img src="${url}" alt="${safeCaption}">${
      safeCaption ? `<figcaption>${safeCaption}</figcaption>` : ""
    }</figure>`;
  } else if (media.kind === "AUDIO") {
    html = `<figure class="media"><audio controls src="${url}"></audio>${
      safeCaption ? `<figcaption>${safeCaption}</figcaption>` : ""
    }</figure>`;
  } else if (media.kind === "VIDEO") {
    html = `<figure class="media"><video controls src="${url}"></video>${
      safeCaption ? `<figcaption>${safeCaption}</figcaption>` : ""
    }</figure>`;
  } else if (media.kind === "DOCUMENT" || media.kind === "MODEL3D") {
    const label = media.kind === "MODEL3D" ? "Ouvrir le modèle 3D" : "Ouvrir le document";
    html = `<p><a href="${url}" target="_blank" rel="noopener noreferrer">${safeCaption || label}</a></p>`;
  }

  if (!html) return;
  editor.model.change((writer: any) => {
    const viewFragment = editor.data.processor.toView(html);
    const modelFragment = editor.data.toModel(viewFragment);
    editor.model.insertContent(modelFragment);
  });
}

export type AIRewriteAction = "reformulate" | "fix" | "translate";

export interface AIRewriteRequest {
  text: string;
  action: AIRewriteAction;
  language?: "fr" | "en" | "ru";
}

interface AIMenuState {
  x: number;
  y: number;
  text: string;
  start: any;
  end: any;
}

function aiMenuPreview(value: string) {
  const clean = value.replace(/\s+/g, " ").trim();
  return clean.length > 110 ? `${clean.slice(0, 110)}…` : clean;
}

export function CKEditorField({
  value,
  onChange,
  onUpload,
  onReady,
  uploadEnabled,
  onAIRewrite,
}: {
  value: string;
  onChange: (value: string) => void;
  onUpload: (file: File) => Promise<ArtworkMedia>;
  onReady?: (editor: any) => void;
  uploadEnabled: boolean;
  onAIRewrite?: (payload: AIRewriteRequest) => Promise<string>;
}) {
  const { t } = useI18n();
  const uploadRef = useRef(onUpload);
  uploadRef.current = onUpload;
  const aiRewriteRef = useRef(onAIRewrite);
  aiRewriteRef.current = onAIRewrite;
  const aiEditorRef = useRef<any>(null);
  const [aiMenu, setAiMenu] = useState<AIMenuState | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  useEffect(() => {
    if (!aiMenu) return;
    const handleOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest?.("[data-ai-menu]")) return;
      if (aiBusy) return;
      setAiMenu(null);
      setAiError(null);
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !aiBusy) {
        setAiMenu(null);
        setAiError(null);
      }
    };
    window.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleKey);
    return () => {
      window.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleKey);
    };
  }, [aiMenu, aiBusy]);

  const runAIAction = async (
    action: "reformulate" | "fix" | "translate-en" | "translate-ru",
  ) => {
    if (!aiMenu || aiBusy || !aiRewriteRef.current) return;
    setAiBusy(true);
    setAiError(null);
    try {
      const isTranslate = action.startsWith("translate");
      const rewritten = await aiRewriteRef.current({
        text: aiMenu.text,
        action: isTranslate ? "translate" : (action as AIRewriteAction),
        language:
          action === "translate-en"
            ? "en"
            : action === "translate-ru"
              ? "ru"
              : undefined,
      });
      if (!rewritten.trim()) throw new Error("La reformulation est vide.");
      const editor = aiEditorRef.current;
      if (!editor) throw new Error("Éditeur indisponible.");
      editor.model.change((writer: any) => {
        writer.setSelection(
          editor.model.createRange(aiMenu.start, aiMenu.end),
        );
      });
      editor.execute("insertText", { text: rewritten });
      editor.editing.view.focus();
      setAiMenu(null);
    } catch (reason) {
      setAiError(
        reason instanceof Error ? reason.message : "Reformulation impossible.",
      );
    } finally {
      setAiBusy(false);
    }
  };
  const toolbar = [
    "undo",
    "redo",
    "|",
    "heading",
    "|",
    "bold",
    "italic",
    "underline",
    "strikethrough",
    "|",
    "fontColor",
    "fontBackgroundColor",
    "|",
    "alignment",
    "|",
    "bulletedList",
    "numberedList",
    "outdent",
    "indent",
    "|",
    "blockQuote",
    "codeBlock",
    "|",
    "link",
    ...(uploadEnabled ? ["uploadImage", "museumMediaUpload"] : []),
    "|",
    "insertTable",
    "horizontalLine",
    "|",
    "removeFormat",
    "sourceEditing",
    "findAndReplace",
  ];

  return (
    <>
    <div className="ckeditor-shell overflow-hidden rounded-xl border border-line">
      <CKEditor
        key={uploadEnabled ? "ready" : "new"}
        editor={ClassicEditor}
        data={value}
        config={{
          licenseKey: "GPL",
          plugins: [
            Essentials,
            Paragraph,
            Bold,
            Italic,
            Link,
            List,
            Heading,
            Image,
            ImageToolbar,
            ImageUpload,
            ImageCaption,
            ImageStyle,
            ImageResize,
            GeneralHtmlSupport,
            MuseumMediaUpload,
            Underline,
            Strikethrough,
            FontColor,
            FontBackgroundColor,
            Alignment,
            Indent,
            BlockQuote,
            CodeBlock,
            RemoveFormat,
            SourceEditing,
            Table,
            TableToolbar,
            HorizontalLine,
            Autoformat,
            FindAndReplace,
          ],
          toolbar: {
            items: toolbar,
            shouldNotGroupWhenFull: false,
          },
          table: {
            contentToolbar: ["tableColumn", "tableRow", "mergeTableCells"],
          },
          placeholder: "Décrivez l'œuvre, ajoutez du texte, des images, des médias…",
          image: {
            toolbar: [
              "imageStyle:inline",
              "imageStyle:block",
              "imageStyle:side",
              "|",
              "toggleImageCaption",
              "imageTextAlternative",
              "|",
              "resizeImage",
            ],
          },
          htmlSupport: {
            allow: [
              {
                name: /^(audio|video|figure|figcaption|source)$/,
                attributes: true,
                classes: true,
                styles: true,
              },
            ],
          },
        }}
        onReady={(editor) => {
          const repository = editor.plugins.get("FileRepository") as any;
          repository.createUploadAdapter = (loader: any) => new UploadAdapter(loader, uploadRef.current);
          if (uploadEnabled) {
            (editor as any).tarikuUpload = uploadRef.current;
            const root = (editor.editing.view as any).getDomRoot?.() as HTMLElement | null;
            if (root) {
              const handlePaste = async (event: ClipboardEvent) => {
                const files = Array.from(event.clipboardData?.files ?? []);
                if (!files.length) return;
                event.preventDefault();
                for (const file of files) {
                  try {
                    const media = await uploadRef.current(file);
                    insertMediaIntoEditor(editor, media);
                  } catch (error) {
                    console.error("Collage média CKEditor", error);
                  }
                }
              };
              root.addEventListener("paste", handlePaste, true);
              editor.on("destroy", () => root.removeEventListener("paste", handlePaste, true));
            }
          }
          // CKEditor affiche par défaut ses avertissements avec window.alert.
          // On neutralise ce comportement natif : les erreurs restent dans la console.
          const notification = editor.plugins.get("Notification") as any;
          if (notification?.off && notification?.on) {
            notification.off("show:warning");
            notification.on("show:warning", (_event: any, data: any) => {
              console.warn("[CKEditor]", data?.message || "Avertissement éditeur");
            });
          }

          const aiRoot = (editor.editing.view as any).getDomRoot?.() as HTMLElement | null;
          if (aiRoot && aiRewriteRef.current) {
            const handleContextMenu = (event: MouseEvent) => {
              const selected = window.getSelection()?.toString().trim() ?? "";
              if (!selected) return;
              const range = editor.model.document.selection.getFirstRange();
              if (!range || range.isCollapsed) return;
              event.preventDefault();
              event.stopPropagation();
              aiEditorRef.current = editor;
              setAiError(null);
              setAiMenu({
                x: event.clientX,
                y: event.clientY,
                text: selected,
                start: range.start,
                end: range.end,
              });
            };
            aiRoot.addEventListener("contextmenu", handleContextMenu);
            editor.on("destroy", () =>
              aiRoot.removeEventListener("contextmenu", handleContextMenu),
            );
          }
          onReady?.(editor);
        }}
        onChange={(_event, editor) => onChange(editor.getData())}
      />
    </div>
    {aiMenu && onAIRewrite
      ? createPortal(
          <div
            data-ai-menu
            className="fixed z-[140] w-[260px] rounded-xl border border-line bg-surface p-1.5 shadow-2xl"
            style={{
              left: Math.max(8, Math.min(aiMenu.x, window.innerWidth - 276)),
              top: Math.max(8, Math.min(aiMenu.y, window.innerHeight - 260)),
            }}
            onMouseDown={(event) => event.stopPropagation()}
            onContextMenu={(event) => event.preventDefault()}
          >
            <div className="flex items-start justify-between gap-2 px-2 py-1.5">
              <div className="min-w-0">
                <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-ink-muted">
                  <Sparkles className="h-3 w-3" /> {t("Assistant IA")}
                </p>
                <p className="mt-0.5 truncate text-[10px] text-ink-muted">
                  {aiMenuPreview(aiMenu.text)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAiMenu(null);
                  setAiError(null);
                }}
                disabled={aiBusy}
                className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-ink-muted hover:bg-surface-muted hover:text-ink disabled:opacity-40"
                aria-label={t("Fermer le menu IA")}
              >
                <X className="h-3 w-3" />
              </button>
            </div>

            <div className="space-y-0.5">
              <button
                type="button"
                onClick={() => void runAIAction("reformulate")}
                disabled={aiBusy}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-[11px] font-medium text-ink transition hover:bg-surface-muted disabled:opacity-50"
              >
                <Wand2 className="h-3.5 w-3.5" /> {t("Reformuler")}
              </button>
              <button
                type="button"
                onClick={() => void runAIAction("fix")}
                disabled={aiBusy}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-[11px] font-medium text-ink transition hover:bg-surface-muted disabled:opacity-50"
              >
                <ShieldCheck className="h-3.5 w-3.5" /> {t("Corriger")}
              </button>
              <button
                type="button"
                onClick={() => void runAIAction("translate-en")}
                disabled={aiBusy}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-[11px] font-medium text-ink transition hover:bg-surface-muted disabled:opacity-50"
              >
                <Languages className="h-3.5 w-3.5" /> {t("Traduire en anglais")}
              </button>
              <button
                type="button"
                onClick={() => void runAIAction("translate-ru")}
                disabled={aiBusy}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-[11px] font-medium text-ink transition hover:bg-surface-muted disabled:opacity-50"
              >
                <Languages className="h-3.5 w-3.5" /> {t("Traduire en russe")}
              </button>
            </div>

            {aiBusy ? (
              <p className="flex items-center gap-2 px-2 py-2 text-[10px] font-semibold text-ink-muted">
                <Loader2 className="h-3 w-3 animate-spin" /> {t("Reformulation en cours…")}
              </p>
            ) : null}
            {aiError ? (
              <p className="mx-1 mt-1 flex items-start gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2 py-1.5 text-[10px] text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
                <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" />
                <span>{aiError}</span>
              </p>
            ) : null}
          </div>,
          document.body,
        )
      : null}
    </>
  );
}
