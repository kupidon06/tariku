import { useRef } from "react";
import { CKEditor } from "@ckeditor/ckeditor5-react";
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

export function CKEditorField({
  value,
  onChange,
  onUpload,
  onReady,
  uploadEnabled,
}: {
  value: string;
  onChange: (value: string) => void;
  onUpload: (file: File) => Promise<ArtworkMedia>;
  onReady?: (editor: any) => void;
  uploadEnabled: boolean;
}) {
  const uploadRef = useRef(onUpload);
  uploadRef.current = onUpload;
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
          onReady?.(editor);
        }}
        onChange={(_event, editor) => onChange(editor.getData())}
      />
    </div>
  );
}
