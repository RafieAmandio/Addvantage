"use client";

import { Placeholder } from "@tiptap/extensions";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import { BubbleMenu, FloatingMenu } from "@tiptap/react/menus";
import StarterKit from "@tiptap/starter-kit";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { deletePost, savePost, type PostPatch } from "@/features/blog/admin/actions";
import { ChartExtension, icon, newChart } from "@/features/blog/components/ChartNode";
import { ImageExtension } from "@/features/blog/components/ImageNode";
import { Avatar } from "@/features/blog/components/PostMeta";
import { safeHref } from "@/features/blog/components/PostBody";
import type { AdminPost } from "@/features/blog/types";
import { cn } from "@/lib/cn";

// The API allows an admin 30 saves a minute.
const AUTOSAVE_MS = 2500;
const RETRY_MS = 6000;
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const MAX_IMAGE = 5 * 1024 * 1024;

const RING = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-tv-ink";
const TOP_BUTTON = `h-10 rounded-full px-4 text-[14px] font-medium text-tv-ink hover:bg-tv-shadow disabled:opacity-40 ${RING}`;
const MENU_ITEM = `flex h-10 w-full items-center gap-3 whitespace-nowrap rounded-[10px] px-3 text-left text-[14px] text-tv-ink hover:bg-tv-paper ${RING}`;
const MENU = "tv-pop tv-squircle absolute z-30 w-44 rounded-[18px] border border-tv-stone bg-[#fff] p-1.5 shadow-[0_12px_32px_rgba(17,18,20,0.12)]";

/** A textarea that is as tall as its text. Enter moves on, as in a title. */
function GrowingText({ value, onChange, onEnter, ...rest }: { value: string; onChange: (v: string) => void; onEnter: () => void } & Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, "onChange">) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    const fit = () => {
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight}px`;
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [value]);
  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\n/g, " "))}
      onKeyDown={(e) => {
        if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
        e.preventDefault();
        onEnter();
      }}
      {...rest}
    />
  );
}

/** Uploads pictures one by one and puts each where the cursor is (or at `pos`). Returns what went wrong, if anything. */
async function addImages(editor: Editor, files: File[], pos?: number): Promise<string | null> {
  for (const file of files) {
    if (!IMAGE_TYPES.includes(file.type)) return "Use a JPG, PNG, WebP or GIF";
    if (file.size > MAX_IMAGE) return "That image is over 5 MB";
    const form = new FormData();
    form.append("image", file);
    const res = await fetch("/admin/blog/upload", { method: "POST", body: form }).catch(() => null);
    const json = res?.ok ? ((await res.json().catch(() => null)) as { imageUrl?: string } | null) : null;
    if (!json?.imageUrl) return "Image upload failed";
    const at = Math.min(pos ?? editor.state.selection.to, editor.state.doc.content.size);
    editor.chain().focus().insertContentAt(at, { type: "image", attrs: { src: json.imageUrl } }).run();
  }
  return null;
}

function InsertMenu({ editor, run }: { editor: Editor; run: (job: () => Promise<string | null>) => void }) {
  const [open, setOpen] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  // One object for good: the menu dispatches an editor update whenever this changes, which would never end.
  const [options] = useState(() => ({ placement: "left" as const, offset: 8, flip: false as const, shift: false as const, onHide: () => setOpen(false) }));
  // A chart or picture takes its height after it is inserted, which moves the line the button belongs to.
  useEffect(() => {
    const dom = editor.view.dom;
    const seen = new ResizeObserver(() => editor.view.dispatch(editor.state.tr.setMeta("insertMenu", "updatePosition")));
    seen.observe(dom);
    return () => seen.disconnect();
  }, [editor]);
  // Keeps the cursor in the text while the menu is used.
  const hold = (e: React.MouseEvent) => e.preventDefault();

  return (
    <FloatingMenu editor={editor} pluginKey="insertMenu" options={options}>
      <div className="relative font-[family-name:var(--font-tv-sans)]">
        <button type="button" aria-label="Insert" aria-expanded={open} onMouseDown={hold} onClick={() => setOpen(!open)} className="flex h-9 w-9 items-center justify-center rounded-full border border-tv-mutedesk bg-tv-paper text-tv-ink hover:border-tv-ink">
          <span className={cn("transition-transform", open && "rotate-45")}>{icon("M10 4v12M4 10h12")}</span>
        </button>
        {open && (
          <div className={cn(MENU, "left-0 top-full mt-2")} onMouseDown={hold}>
            <button type="button" className={MENU_ITEM} onClick={() => file.current?.click()}>
              {icon("M3.5 4.5h13v11h-13zM3.5 13l3.5-3.5 3 3 2-2 4.5 4M12.5 7.5h.01")}
              Image
            </button>
            <button
              type="button"
              className={MENU_ITEM}
              onClick={() => {
                setOpen(false);
                run(async () => {
                  const chart = await newChart().catch(() => null);
                  if (!chart) return "Chart prices did not load";
                  editor.chain().focus().insertContent([chart, { type: "paragraph" }]).run();
                  return null;
                });
              }}
            >
              {icon("M6 3v3M6 13v4M4.5 6h3v7h-3zM14 2.5v4M14 12v4M12.5 6.5h3V12h-3z")}
              Chart
            </button>
            <button
              type="button"
              className={MENU_ITEM}
              onClick={() => {
                setOpen(false);
                editor.chain().focus().setHorizontalRule().run();
              }}
            >
              {icon("M3 10h14")}
              Divider
            </button>
          </div>
        )}
        <input
          ref={file}
          type="file"
          accept={IMAGE_TYPES.join(",")}
          multiple
          hidden
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = "";
            setOpen(false);
            if (files.length) run(() => addImages(editor, files));
          }}
        />
      </div>
    </FloatingMenu>
  );
}

// Outside the component for the same reason as the insert menu's options.
const hasSelectedText = ({ editor, state }: { editor: Editor; state: Editor["state"] }) =>
  state.doc.textBetween(state.selection.from, state.selection.to).length > 0 && !editor.isActive("codeBlock");

function TextMenu({ editor }: { editor: Editor }) {
  const items: [string, string, boolean, () => void][] = [
    ["Bold", "B", editor.isActive("bold"), () => editor.chain().focus().toggleBold().run()],
    ["Italic", "i", editor.isActive("italic"), () => editor.chain().focus().toggleItalic().run()],
    [
      "Link",
      "Link",
      editor.isActive("link"),
      () => {
        const url = window.prompt("Link", editor.getAttributes("link").href ?? "https://");
        if (url === null) return;
        const href = safeHref(url.trim());
        const chain = editor.chain().focus().extendMarkRange("link");
        if (href && href !== "https://") chain.setLink({ href }).run();
        else chain.unsetLink().run();
      },
    ],
    ["Heading", "H1", editor.isActive("heading", { level: 2 }), () => editor.chain().focus().toggleHeading({ level: 2 }).run()],
    ["Small heading", "H2", editor.isActive("heading", { level: 3 }), () => editor.chain().focus().toggleHeading({ level: 3 }).run()],
    ["Quote", "“", editor.isActive("blockquote"), () => editor.chain().focus().toggleBlockquote().run()],
  ];
  return (
    <BubbleMenu editor={editor} shouldShow={hasSelectedText}>
      <div role="toolbar" aria-label="Text style" className="tv-squircle flex overflow-hidden rounded-[14px] bg-tv-ink px-1 font-[family-name:var(--font-tv-sans)] text-tv-paper">
        {items.map(([label, glyph, active, run]) => (
          <button key={label} type="button" title={label} aria-label={label} aria-pressed={active} onMouseDown={(e) => e.preventDefault()} onClick={run} className={cn("h-10 min-w-10 px-3 text-[14px] font-semibold", label === "Italic" && "italic", active && "text-tv-signal")}>
            {glyph}
          </button>
        ))}
      </div>
    </BubbleMenu>
  );
}

export function PostEditor({ post }: { post: AdminPost }) {
  const [title, setTitle] = useState(post.title);
  const [subtitle, setSubtitle] = useState(post.subtitle);
  const [author, setAuthor] = useState(post.author);
  const [live, setLive] = useState({ published: post.published, slug: post.slug });
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const subtitleRef = useRef<HTMLDivElement>(null);

  // Bumped on every edit: a save only clears "unsaved" if nothing changed while it ran.
  const version = useRef(0);
  const [edits, setEdits] = useState(0);
  const [failures, setFailures] = useState(0);
  const touch = useCallback(() => {
    version.current += 1;
    setEdits(version.current);
    setDirty(true);
  }, []);

  const run = useCallback(async (job: () => Promise<string | null>) => {
    setBusy(true);
    setNote(null);
    setNote(await job().catch(() => "That did not work"));
    setBusy(false);
  }, []);

  const editorRef = useRef<Editor | null>(null);
  const editor = useEditor({
    immediatelyRender: false,
    shouldRerenderOnTransaction: true,
    extensions: [
      StarterKit.configure({ heading: { levels: [2, 3] }, link: { openOnClick: false }, dropcursor: { color: "#111214", width: 2 } }),
      ImageExtension,
      ChartExtension,
      Placeholder.configure({ placeholder: "Write your post" }),
    ],
    content: post.body,
    onUpdate: touch,
    editorProps: {
      attributes: { class: "tv-post", "aria-label": "Post" },
      handlePaste: (_view, e) => {
        const files = [...(e.clipboardData?.files ?? [])];
        // Text copied from Word or Sheets also carries a picture of itself: the text wins.
        if (!files.length || e.clipboardData?.getData("text/plain")) return false;
        void run(() => addImages(editorRef.current!, files));
        return true;
      },
      handleDrop: (view, e, _slice, moved) => {
        const files = [...(e.dataTransfer?.files ?? [])];
        if (moved || !files.length) return false;
        e.preventDefault();
        void run(() => addImages(editorRef.current!, files, view.posAtCoords({ left: e.clientX, top: e.clientY })?.pos));
        return true;
      },
    },
  });
  editorRef.current = editor;

  // Saves run one after another, each with the newest text.
  const queue = useRef<Promise<void>>(Promise.resolve());
  const latest = useRef({ title, subtitle, author });
  latest.current = { title, subtitle, author };
  const save = useCallback(
    (extra: PostPatch = {}) => {
      const next = queue.current.then(async () => {
        const at = version.current;
        const { author: by, ...text } = latest.current;
        // Cloned because the editor's attribute objects have no prototype, and a server action only takes plain ones.
        const patch: PostPatch = { ...text, author: by.trim() || "TradeVantage", body: structuredClone(editorRef.current?.getJSON()), ...extra };
        // The login may have just been renewed, in which case the first try still carried the old one.
        const row = (await savePost(post.id, patch).catch(() => null)) ?? (await savePost(post.id, patch).catch(() => null));
        if (!row) {
          setNote("Not saved");
          setFailures((n) => n + 1);
          return;
        }
        setNote(null);
        setLive({ published: row.published, slug: row.slug });
        setFailures(0);
        if (version.current === at) setDirty(false);
      });
      queue.current = next;
      return next;
    },
    [post.id],
  );

  // Drafts save as you type. A live post waits for Update, so readers never see a half-written edit.
  useEffect(() => {
    if (!dirty || live.published) return;
    const timer = setTimeout(() => void save(), failures ? RETRY_MS : AUTOSAVE_MS);
    return () => clearTimeout(timer);
  }, [edits, failures, dirty, live.published, save]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const publish = async (published: boolean) => {
    if (published && !title.trim()) return setNote("Add a title first");
    setBusy(true);
    await save({ published });
    setBusy(false);
  };

  const status = note ?? (busy ? "Working" : dirty ? (live.published ? "Unsaved" : "Saving") : live.published ? "Published" : "Draft saved");

  return (
    // Over the admin bars: writing gets the whole screen.
    <div className="fixed inset-0 z-50 overflow-y-auto bg-tv-paper text-tv-ink [color-scheme:light]" style={{ fontFamily: "var(--font-tv-sans), system-ui, sans-serif" }}>
      <div className="sticky top-0 z-30 flex h-16 items-center gap-1 bg-tv-paper/95 px-3 backdrop-blur sm:px-5">
        <Link href="/admin/blog" aria-label="All posts" title="All posts" className={cn("flex h-10 w-10 items-center justify-center rounded-full hover:bg-tv-shadow", RING)} onClick={(e) => dirty && !window.confirm("Leave without saving?") && e.preventDefault()}>
          {icon("M12 4.5L6.5 10l5.5 5.5")}
        </Link>
        <span role="status" className={cn("mr-auto flex items-center gap-2 pl-1 text-[14px]", note ? "text-tv-downpaper" : "text-tv-mute")}>
          <span aria-hidden className={cn("h-2 w-2 shrink-0 rounded-full", note ? "bg-tv-downpaper" : busy || dirty ? "bg-tv-signal" : "bg-tv-uppaper")} />
          {status}
        </span>
        {live.published && (
          <a href={`/blog/${live.slug}`} target="_blank" rel="noreferrer" className={cn(TOP_BUTTON, "flex items-center")}>
            View
          </a>
        )}
        <details className="relative" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && (e.currentTarget.open = false)}>
          <summary aria-label="More" title="More" className={cn("flex h-10 w-10 cursor-pointer list-none items-center justify-center rounded-full hover:bg-tv-shadow [&::-webkit-details-marker]:hidden", RING)}>
            <svg viewBox="0 0 20 20" width={18} height={18} fill="currentColor" aria-hidden>
              <circle cx={4} cy={10} r={1.6} />
              <circle cx={10} cy={10} r={1.6} />
              <circle cx={16} cy={10} r={1.6} />
            </svg>
          </summary>
          <div className={cn(MENU, "right-0 top-full mt-2")}>
            {live.published && (
              <button type="button" className={MENU_ITEM} disabled={busy} onClick={() => publish(false)}>
                Unpublish
              </button>
            )}
            <button
              type="button"
              className={cn(MENU_ITEM, "!text-tv-downpaper")}
              disabled={busy}
              onClick={() => {
                if (!window.confirm("Delete this post? This cannot be undone.")) return;
                setBusy(true);
                deletePost(post.id).catch(() => {
                  setBusy(false);
                  setNote("Not deleted");
                });
              }}
            >
              Delete
            </button>
          </div>
        </details>
        <button type="button" disabled={busy || (live.published && !dirty)} onClick={() => publish(true)} className={cn("ml-1 h-10 rounded-full bg-tv-ink px-5 text-[14px] font-semibold text-tv-paper hover:bg-tv-graphite disabled:opacity-40", RING, "focus-visible:outline-offset-2")}>
          {live.published ? "Update" : "Publish"}
        </button>
      </div>

      <div className="pl-14 pr-4 pt-8 sm:px-16 md:pt-14">
        <div ref={subtitleRef} className="mx-auto mb-10 max-w-[680px]">
          <GrowingText
            aria-label="Title"
            placeholder="Title"
            maxLength={200}
            value={title}
            autoFocus={!post.title}
            onChange={(v) => {
              setTitle(v);
              touch();
            }}
            onEnter={() => subtitleRef.current?.querySelectorAll("textarea")[1]?.focus()}
            className="block w-full resize-none overflow-hidden bg-transparent text-[38px] font-semibold leading-[1.05] tracking-[-0.035em] outline-none placeholder:text-tv-mutedesk md:text-[56px]"
          />
          <GrowingText
            aria-label="Subtitle"
            placeholder="Subtitle"
            maxLength={300}
            value={subtitle}
            onChange={(v) => {
              setSubtitle(v);
              touch();
            }}
            onEnter={() => {
              // Not commands.focus: that waits a frame, and the next key would still land up here.
              editor?.commands.setTextSelection(0);
              editor?.view.focus();
            }}
            className="mt-5 block w-full resize-none overflow-hidden bg-transparent text-[20px] leading-[1.4] text-tv-mute outline-none placeholder:text-tv-mutedesk md:text-[23px]"
          />
          <div className="mt-8 flex items-center gap-3 border-y border-tv-stone py-4">
            <Avatar name={author} />
            <input
              aria-label="Author"
              placeholder="Author"
              maxLength={80}
              value={author}
              onChange={(e) => {
                setAuthor(e.target.value);
                touch();
              }}
              className="block w-full bg-transparent text-[16px] font-semibold md:text-[15px] outline-none placeholder:text-tv-mutedesk"
            />
          </div>
        </div>
        {editor && (
          <>
            <InsertMenu editor={editor} run={run} />
            <TextMenu editor={editor} />
          </>
        )}
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
