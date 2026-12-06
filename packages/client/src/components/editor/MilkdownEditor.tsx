import {
  type Editor,
  editorViewCtx,
  editorViewOptionsCtx,
} from "@milkdown/kit/core";
import { listenerCtx } from "@milkdown/kit/plugin/listener";
import { TextSelection } from "@milkdown/kit/prose/state";
import { getMarkdown, replaceAll } from "@milkdown/kit/utils";
import type { RefObject } from "preact";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "preact/hooks";
import type * as Y from "yjs";
import type {
  InlineImageControls,
  InlineImageResolver,
} from "#/extensions/inlineImageView.ts";
import {
  DEFAULT_FRAGMENT_NAME,
  loadYjsCollab,
  type YjsCollabFactory,
} from "#/extensions/yjsCollab.ts";
import { useMilkdownEditor } from "#/hooks/useMilkdownEditor.ts";
import { t } from "#/i18n/index.ts";
import { afterNextPaint } from "#/utils/afterPaint.ts";
import {
  normalizeMarkdown,
  replaceTextareaText,
} from "#/utils/editorMarkdown.ts";
import { makeNoteEditor } from "./makeNoteEditor.ts";
import { RawSync, type RawSyncDocument } from "./rawSync.ts";

/**
 * The document of the editor as markdown, normalized as `normalizeMarkdown`
 * says.
 */
export function getEditorMarkdown(editor: Editor): string {
  return normalizeMarkdown(editor.action(getMarkdown()));
}

/** The editor as raw mode reads and writes it. */
function rawSyncDocument(editor: Editor): RawSyncDocument {
  return {
    doc: () => editor.action((ctx) => ctx.get(editorViewCtx).state.doc),
    markdown: () => getEditorMarkdown(editor),
    replace: (text) => editor.action(replaceAll(text)),
  };
}

interface MilkdownEditorProps {
  content: string;
  onChange: (markdown: string) => void;
  disabled?: boolean | undefined;
  contentLocked?: boolean | undefined;
  rawMode?: boolean;
  /** Gets the raw-mode textarea. Thus, the toolbar can format its text. */
  textareaRef?: RefObject<HTMLTextAreaElement | null>;
  autoFocus?: boolean;
  onEditorReady?: (editor: Editor) => void;
  /** The editor that `onEditorReady` gave was destroyed. */
  onEditorGone?: () => void;
  /**
   * No editor comes: its create failed, or the plugin of collaboration did not
   * load.
   */
  onEditorFailed?: (() => void) | undefined;
  /** Shows the images of the note that the text points to. */
  resolveInlineImage?: InlineImageResolver | undefined;
  /** The buttons over those images. Read when an image draws. */
  inlineImageControls?: InlineImageControls | undefined;
  collab?:
    | {
        ydoc: Y.Doc;
        fragmentName?: string;
        awareness?: import("y-protocols/awareness").Awareness | undefined;
      }
    | undefined;
}

export function MilkdownEditor({
  content,
  onChange,
  disabled,
  contentLocked,
  rawMode,
  textareaRef: externalTextareaRef,
  autoFocus,
  onEditorReady,
  onEditorGone,
  onEditorFailed,
  resolveInlineImage,
  inlineImageControls,
  collab,
}: MilkdownEditorProps) {
  const resolveInlineImageRef = useRef(resolveInlineImage);
  resolveInlineImageRef.current = resolveInlineImage;
  const inlineImageControlsRef = useRef(inlineImageControls);
  inlineImageControlsRef.current = inlineImageControls;
  const rawModeRef = useRef(rawMode);
  rawModeRef.current = rawMode;
  const ownTextareaRef = useRef<HTMLTextAreaElement>(null);
  const textareaRef = externalTextareaRef ?? ownTextareaRef;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onEditorReadyRef = useRef(onEditorReady);
  onEditorReadyRef.current = onEditorReady;
  const onEditorGoneRef = useRef(onEditorGone);
  onEditorGoneRef.current = onEditorGone;
  const onEditorFailedRef = useRef(onEditorFailed);
  onEditorFailedRef.current = onEditorFailed;
  const initialContentRef = useRef(content);

  const [rawContent, setRawContent] = useState(content);
  // Shows a text that did not come from typing. A ref, because the sync keeps
  // the callback from its first render.
  const showRawRef = useRef<(text: string) => void>(() => {});
  showRawRef.current = (text) => {
    replaceTextareaText(textareaRef.current, text);
    setRawContent(text);
  };
  // The link of raw mode to the document, which is in the hidden rich editor
  // (and, in collab, in the shared fragment behind it). See `rawSync.ts`.
  const rawSyncRef = useRef<RawSync | null>(null);
  rawSyncRef.current ??= new RawSync({
    initial: content,
    emit: (value) => onChangeRef.current(value),
    show: (text) => showRawRef.current(text),
  });
  const rawSync = rawSyncRef.current;
  // Assigned in the component body below. The plugins of the editor reach it
  // through this, because `build` runs one time and closes over nothing.
  const documentChangedRef = useRef<() => void>(() => {});

  const collabRef = useRef(collab);
  collabRef.current = collab;

  // The collaborative plugin loads on demand. Thus, the code cannot build a
  // collaborative editor until it arrives. See `loadYjsCollab` for why the code
  // must have it *before* the editor is created, and must not await it inside
  // the plugin. It is also in a ref, because `build` reads it, but does not
  // take it as a dependency.
  const [collabFactory, setCollabFactory] = useState<YjsCollabFactory | null>(
    null,
  );
  const collabFactoryRef = useRef(collabFactory);
  collabFactoryRef.current = collabFactory;
  const [collabFailed, setCollabFailed] = useState(false);

  useEffect(() => {
    if (!collab) return;
    let cancelled = false;
    loadYjsCollab().then(
      (factory) => {
        // setState with a function argument would call it as an updater.
        if (!cancelled) setCollabFactory(() => factory);
      },
      () => {
        // Leaves the editor not built, and does not make it silently
        // non-collaborative. A solo binding here would let the copy of this
        // client overwrite the shared document on the next save.
        if (!cancelled) setCollabFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [collab]);
  const build = useCallback((root: HTMLElement) => {
    const collabPlugin = collabFactoryRef.current;
    return makeNoteEditor(root, {
      initialContent: initialContentRef.current,
      onMarkdown: (md) => rawSyncRef.current?.fromEditor(normalizeMarkdown(md)),
      resolveInlineImage: (index) =>
        resolveInlineImageRef.current?.(index) ?? Promise.resolve(null),
      inlineImageControls: () => inlineImageControlsRef.current,
      documentChanged: () => documentChangedRef.current(),
      collab:
        collabRef.current && collabPlugin
          ? collabPlugin(collabRef.current)
          : null,
    });
  }, []);

  // `@milkdown/plugin-listener` serializes the document after a 200ms debounce,
  // and gives no way to cancel it. Thus, an editor torn down inside that window
  // leaves a timer that runs against a removed context, and throws `Context
  // "editorView" not found` from a place where nothing can catch it. But its
  // handler checks `markdownUpdated.length` *before* it serializes. Thus, an
  // empty array is a cancel in all but name: the timer still fires, finds
  // nothing to notify, and returns without a change to the context. This can
  // occur each time a note closes within 200ms of a keystroke, and on each
  // remount from solo to collab.
  //
  // Raw text typed in the last frame is written after that (`RawSync.destroy`).
  const beforeDestroy = useCallback((instance: Editor) => {
    instance.action((ctx) => {
      const { listeners } = ctx.get(listenerCtx);
      listeners.markdownUpdated.length = 0;
      listeners.updated.length = 0;
    });
    rawSyncRef.current?.destroy(rawSyncDocument(instance));
  }, []);

  const { editor, failed, mountRef } = useMilkdownEditor(
    build,
    beforeDestroy,
    !collab || collabFactory !== null,
  );

  useLayoutEffect(() => {
    if (failed || collabFailed) onEditorFailedRef.current?.();
  }, [failed, collabFailed]);

  // A note that was never edited collaboratively has an empty shared fragment,
  // and ySyncPlugin adopts what the fragment contains. Thus, a binding would
  // make the editor blank, and then write that blank back as the content of the
  // note. Fill the fragment from the note in place of that. This is safe,
  // because NoteCardEditor gives `collab` only after the provider reports
  // synced. Thus, an empty fragment here means that the server also has none.
  //
  // A layout effect only to keep it before the raw-mode effect below, which
  // reads the text that this writes.
  useLayoutEffect(() => {
    if (!editor || !collab) return;
    const fragment = collab.ydoc.getXmlFragment(
      collab.fragmentName ?? DEFAULT_FRAGMENT_NAME,
    );
    if (fragment.length > 0) return;
    const initial = initialContentRef.current;
    if (initial.trim().length === 0) return;
    editor.action(replaceAll(initial));
  }, [editor, collab]);

  // A parent that keeps the editor must release it after it is destroyed. Each
  // read of a destroyed editor throws (`Context "editorState" not found`), and
  // the parent continues to render when only this component is replaced, as on
  // the remount from solo to collab. A layout effect, as the report of the
  // editor below is. Thus, the two stay in their order.
  useLayoutEffect(() => {
    if (!editor) return;
    return () => onEditorGoneRef.current?.();
  }, [editor]);

  useEffect(() => {
    if (!editor) return;
    const editable = !disabled && !contentLocked;
    editor.action((ctx) => {
      ctx.update(editorViewOptionsCtx, (prev) => ({
        ...prev,
        editable: () => editable,
      }));
      const view = ctx.get(editorViewCtx);
      view.setProps({ editable: () => editable });
    });
  }, [editor, disabled, contentLocked]);

  // Raw mode edits the note as text while the document stays in the rich
  // editor. `RawSync` keeps the two the same in both directions.
  //
  // A layout effect. Thus, the start occurs in the same task as the commit that
  // removes the `readOnly` of the textarea. A passive effect runs one frame
  // later. A keystroke in that frame is not pushed (raw mode is not on yet),
  // and is then overwritten by the start, which reads the text out of the
  // editor. The arrival of the editor counts as the start when it mounts
  // directly into raw mode.
  useLayoutEffect(() => {
    if (!editor) return;
    if (rawMode && !rawSync.active) {
      setRawContent(rawSync.start(rawSyncDocument(editor)));
    } else if (!rawMode) {
      rawSync.stop(rawSyncDocument(editor));
    }
  }, [rawMode, editor, rawSync]);

  // The editor reports that it has its text. A layout effect, in the same task
  // as the build (`useMilkdownEditor`). The grow of an opened note waits for
  // this report. An effect ran only after the next paint, and the grow started
  // one frame later. It stays after the start of raw mode above.
  useLayoutEffect(() => {
    if (!editor) return;
    onEditorReadyRef.current?.(editor);
  }, [editor]);

  // The editor takes the focus after the first paint (`afterNextPaint`). A
  // focus needs the style and the layout of the page. In the task of the
  // click, before the browser had laid out the new sheet, it made the browser
  // do that one time for the focus and again for the frame (6 ms). The window
  // of a note that grows shows the card for its first frames, and not the
  // editor.
  useLayoutEffect(() => {
    if (!editor || !autoFocus) return;
    return afterNextPaint(() => {
      if (rawModeRef.current) {
        // The rich editor is hidden. If it had focus, the first keystrokes
        // would go into a document that nobody can see.
        const textarea = textareaRef.current;
        textarea?.focus();
        textarea?.setSelectionRange(
          textarea.value.length,
          textarea.value.length,
        );
        return;
      }
      editor.action((ctx) => {
        const view = ctx.get(editorViewCtx);
        view.focus();
        view.dispatch(
          view.state.tr.setSelection(TextSelection.atEnd(view.state.doc)),
        );
      });
    });
  }, [editor, autoFocus, textareaRef]);

  // The code must watch for the edits of collaborators directly. `ySyncPlugin`
  // applies them as `addToHistory: false` transactions, which the markdown
  // listener skips fully.
  documentChangedRef.current = () =>
    rawSync.documentChanged(editor ? rawSyncDocument(editor) : null);

  const onRawInput = (value: string) => {
    setRawContent(value);
    rawSync.typed(editor ? rawSyncDocument(editor) : null, value);
  };

  // The textarea grows with its text, and does not scroll inside the note,
  // which already scrolls. When `rows` set its size from a count of newlines,
  // it missed each line that wraps. A long paragraph pushed the first lines up
  // out of a box that was too short. Thus, the code measures it, and measures
  // it again each time the width changes, because a narrower note wraps more
  // lines. While it is hidden, it has no layout to measure. Thus, the code
  // waits for `rawMode`.
  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (!rawMode || !textarea) return;
    const fitHeight = () => {
      textarea.style.height = "auto";
      textarea.style.height = `${textarea.scrollHeight}px`;
    };
    fitHeight();
    let width = textarea.clientWidth;
    const observer = new ResizeObserver(() => {
      if (textarea.clientWidth === width) return;
      width = textarea.clientWidth;
      fitHeight();
    });
    observer.observe(textarea);
    return () => observer.disconnect();
  }, [rawMode, rawContent, textareaRef]);

  return (
    <>
      <textarea
        ref={textareaRef}
        class="block w-full py-1 bg-transparent outline-none resize-none overflow-hidden font-mono text-sm max-sm:text-[16px]/6"
        style={{ display: rawMode ? "" : "none" }}
        aria-label={t("editor.contentLabel")}
        rows={1}
        value={rawContent}
        onInput={(e) => onRawInput((e.target as HTMLTextAreaElement).value)}
        disabled={disabled}
        // Until the editor is up, there is no document from which to read the
        // text, or into which to push it. What shows is the `content` prop,
        // which the own text of the document replaces when it arrives.
        readOnly={contentLocked || !editor}
      />
      <div
        ref={mountRef}
        class="milkdown-editor w-full outline-none text-sm max-sm:text-[16px]/6"
        style={{ display: rawMode ? "none" : "" }}
      />
    </>
  );
}
