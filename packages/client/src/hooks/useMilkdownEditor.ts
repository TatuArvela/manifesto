import type { Editor } from "@milkdown/kit/core";
import { editorViewCtx } from "@milkdown/kit/core";
import type { Transaction } from "@milkdown/kit/prose/state";
import { useLayoutEffect, useRef, useState } from "preact/hooks";

/**
 * Makes the view drop each transaction from the start of its teardown. A write
 * into an editor that goes has no use, and two kinds of late transaction threw
 * from a place where nothing can catch them:
 *
 * - y-prosemirror sends the changes of the cursors of the peers in a timer.
 *   Before it dispatches, it checks a flag that its binding never sets. Thus, a
 *   timer that started just before the teardown dispatched into the destroyed
 *   editor, and threw `Context "editorState" not found`. This occurred when a
 *   note in collaboration closed.
 * - `Editor.destroy()` is async, and removes the context before the view goes.
 *   WebKit reads a typed character from DOM mutations later than Chromium.
 *   Thus, a keystroke just before a close came in as a transaction in that
 *   window. The heading plugin of the preset then read its removed context, and
 *   threw `Context "headingIdGenerator" not found`. When the drop waited for
 *   `view.isDestroyed`, it was too late for this.
 *
 * The teardown calls this after `beforeDestroy`. Thus, the last write of raw
 * mode there still goes in.
 */
function dropLateTransactions(instance: Editor) {
  instance.action((ctx) => {
    const view = ctx.get(editorViewCtx);
    view.setProps({ dispatchTransaction: (_tr: Transaction) => {} });
  });
}

/**
 * A Preact hook that manages the lifecycle of a Milkdown Editor instance. The
 * hook calls the `build` callback one time on mount with the root element. It
 * must return an Editor built with Editor.make().config(...).use(...). The hook
 * calls .create(), and exposes the editor when it is ready.
 *
 * `beforeDestroy` runs on a created editor while its context is still complete.
 * That is the only time when a plugin that has a waiting timer can be disarmed.
 * See the caller for why that is important.
 *
 * `ready` is true by default. Give false while `build` still needs something
 * (for example, a plugin that loads lazily). Then the editor is created on the
 * render that changes it, and is not built without it.
 *
 * `failed` is true when the create of the editor failed. Then no editor
 * comes.
 *
 * It builds in a layout effect, in the task of the commit that mounts the
 * root, not one frame later. Milkdown creates its view in microtasks. Thus,
 * the text is usually there before the first paint. The grow of an opened note
 * waits for that text. When the build waited for a paint, the grow started one
 * frame later.
 */
export function useMilkdownEditor(
  build: (root: HTMLElement) => Editor,
  beforeDestroy?: (editor: Editor) => void,
  ready = true,
) {
  const [editor, setEditor] = useState<Editor | null>(null);
  const [failed, setFailed] = useState(false);
  const mountRef = useRef<HTMLDivElement>(null);
  const buildRef = useRef(build);
  buildRef.current = build;
  const beforeDestroyRef = useRef(beforeDestroy);
  beforeDestroyRef.current = beforeDestroy;

  useLayoutEffect(() => {
    const el = mountRef.current;
    if (!el || !ready) return;

    const instance = buildRef.current(el);
    let destroyed = false;

    const teardown = () => {
      try {
        beforeDestroyRef.current?.(instance);
      } catch {
        // A teardown hook must not be able to leak the editor when it throws
        // before destroy().
      }
      try {
        dropLateTransactions(instance);
      } catch {
        // An editor that is not created yet has no view to protect.
      }
      instance.destroy();
    };

    instance.create().then(
      () => {
        if (destroyed) {
          teardown();
          return;
        }
        setEditor(instance);
      },
      () => {
        // destroy() on an editor that was not created yet does nothing. Thus,
        // a failure here only means that we never expose a broken editor.
        if (!destroyed) setFailed(true);
      },
    );

    return () => {
      destroyed = true;
      teardown();
      setEditor(null);
    };
  }, [ready]);

  return { editor, failed, mountRef };
}
