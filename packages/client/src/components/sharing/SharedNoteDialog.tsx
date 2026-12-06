import { useState } from "preact/hooks";
import { noteColorMap, noteFontFamilies } from "#/colors.ts";
import { Backdrop } from "#/components/Backdrop.tsx";
import { buttonClass } from "#/components/buttonClasses.ts";
import { useEscapeStack } from "#/hooks/useEscapeStack.ts";
import { useFocusTrap } from "#/hooks/useFocusTrap.ts";
import { t } from "#/i18n/index.ts";
import { createNote } from "#/state/notesStore.ts";
import { showSuccess } from "#/state/ui.ts";
import { DIALOG_EXIT_MS, dialogMotion } from "#/utils/dialogMotion.ts";
import { renderMarkdown } from "#/utils/remarkRenderer.ts";
import type { SharedNotePayload } from "#/utils/shareLink.ts";
import { clearShareHash } from "#/utils/shareLink.ts";

export function SharedNoteDialog({
  payload,
  onDone,
}: {
  payload: SharedNotePayload;
  onDone: () => void;
}) {
  const [closing, setClosing] = useState(false);
  const colors = noteColorMap[payload.color];

  const dismiss = () => {
    setClosing(true);
    setTimeout(() => {
      clearShareHash();
      onDone();
    }, DIALOG_EXIT_MS);
  };

  useEscapeStack(true, dismiss);
  const dialogRef = useFocusTrap<HTMLDivElement>(!closing);

  const handleSave = async () => {
    // `createNote` already told the user if this failed. See the contract in
    // `state/actions.ts`. A second report here would say it two times.
    const saved = await createNote({
      title: payload.title,
      content: payload.content,
      color: payload.color,
      font: payload.font,
      tags: [...payload.tags],
    });
    if (!saved) return;
    showSuccess(t("share.saved"));
    clearShareHash();
    onDone();
  };

  const contentHtml = payload.content ? renderMarkdown(payload.content) : "";

  return (
    <>
      <Backdrop onDismiss={dismiss} closing={closing} class="layer-backdrop" />

      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="shared-note-dialog-title"
        class={`fixed inset-0 layer-sheet flex items-center justify-center p-4 pointer-events-none ${dialogMotion(closing)}`}
      >
        <div class="pointer-events-auto w-full max-w-lg max-h-full overflow-y-auto overscroll-contain">
          <div
            class={`${colors.bg} ${colors.border} border rounded-lg shadow-xl overflow-hidden`}
          >
            <div class="px-5 pt-5 pb-3">
              <p
                id="shared-note-dialog-title"
                class="text-sm text-neutral-500 dark:text-neutral-400 mb-3"
              >
                {t("share.received")}
              </p>

              <div class="max-h-80 overflow-y-auto">
                {payload.title && (
                  <h3
                    class="font-medium text-base leading-snug mb-2"
                    style={{
                      fontFamily: noteFontFamilies[payload.font] || undefined,
                    }}
                  >
                    {payload.title}
                  </h3>
                )}

                {contentHtml && (
                  <div
                    class="prose prose-sm dark:prose-invert max-w-none text-sm text-neutral-600 dark:text-neutral-300"
                    style={{
                      fontFamily: noteFontFamilies[payload.font] || undefined,
                    }}
                    dangerouslySetInnerHTML={{ __html: contentHtml }}
                  />
                )}

                {payload.tags.length > 0 && (
                  <div class="flex flex-wrap gap-1 mt-3">
                    {payload.tags.map((tag) => (
                      <span
                        key={tag}
                        class="inline-block px-2 py-0.5 text-xs rounded-full bg-neutral-200/60 dark:bg-neutral-700/60"
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div class="px-5 py-3 flex justify-end gap-2 border-t border-neutral-200/50 dark:border-neutral-700/50">
              <button
                type="button"
                class="px-4 py-2 text-sm rounded-lg hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                onClick={dismiss}
              >
                {t("share.discard")}
              </button>
              <button
                type="button"
                class={buttonClass("primary")}
                onClick={handleSave}
              >
                {t("share.save")}
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
