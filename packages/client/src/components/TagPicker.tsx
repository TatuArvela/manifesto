import { normalizeTag } from "@manifesto/shared";
import { Square, SquareCheck, SquareMinus, Tag } from "lucide-preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { t } from "#/i18n/index.ts";
import { allTags } from "#/state/views.ts";
import { tagCoverage } from "#/utils/tagCoverage.ts";
import { Dropdown, type DropdownPlacement } from "./Dropdown.tsx";
import { Tooltip } from "./Tooltip.tsx";

/** The panel on which a tag picker draws itself, wherever it opens. */
export const tagPickerPanelClass =
  "py-1 bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 rounded-lg shadow-lg border border-neutral-200 dark:border-neutral-700 min-w-[180px] max-w-72";

/**
 * The field in which you type a tag. It calls back with the trimmed, lowercase
 * tag. This is the only place where a tag is normalized. The "#" before the
 * field is fixed. Thus, a "#" that the user types or pastes in front is not
 * part of the tag.
 */
function TagField({ onAddTag }: { onAddTag: (tag: string) => void }) {
  const [newTag, setNewTag] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => inputRef.current?.focus(), []);

  const handleAdd = () => {
    const trimmed = normalizeTag(newTag.trim().replace(/^#/, ""));
    if (trimmed) {
      onAddTag(trimmed);
    }
    setNewTag("");
  };

  return (
    <label class="flex items-center gap-0.5 w-full px-2 py-1 max-sm:py-1.5 text-sm max-sm:text-base bg-neutral-100 dark:bg-neutral-700 rounded focus-within:ring-2 focus-within:ring-blue-500 mb-1 cursor-text">
      <span
        class="text-neutral-500 dark:text-neutral-400 select-none"
        aria-hidden="true"
      >
        #
      </span>
      <input
        ref={inputRef}
        type="text"
        class="flex-1 min-w-0 bg-transparent outline-none"
        placeholder={t("tagPicker.placeholder")}
        aria-label={t("tagPicker.placeholder")}
        value={newTag}
        onInput={(e) => setNewTag((e.target as HTMLInputElement).value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") handleAdd();
          if (e.key === "Escape") setNewTag("");
        }}
      />
    </label>
  );
}

const tagRowClass =
  "w-full text-left px-2 py-1 text-sm rounded hover:bg-neutral-100 dark:hover:bg-neutral-700 cursor-pointer";

const coverageIcon = { all: SquareCheck, some: SquareMinus, none: Square };

/**
 * The tag picker, of one note or of a selection. Each tag is listed with a box
 * that tells if all, some or none of the notes have it. A click on a tag that
 * they all have removes it from them. A click on any other tag gives it to the
 * notes that do not have it yet.
 */
export function TagPicker({
  selected,
  onSetTag,
}: {
  selected: { tags: string[] }[];
  /** Called with a normalized tag, and if the notes must have it. */
  onSetTag: (tag: string, on: boolean) => void;
}) {
  // The tags that the notes had while the picker is open. `allTags` does not
  // have the tags of archived notes. It also loses a tag when the last note
  // loses it, and the row must stay, so that a second click gives it back.
  const seen = useRef(new Set<string>()).current;
  for (const note of selected) for (const tag of note.tags) seen.add(tag);
  const listed = [...new Set([...allTags.value, ...seen])].sort();

  return (
    <div class="px-3 py-2">
      <TagField onAddTag={(tag) => onSetTag(tag, true)} />
      {tagCoverage(listed, selected).map(({ tag, coverage }) => {
        const Icon = coverageIcon[coverage];
        return (
          // biome-ignore lint/a11y/useSemanticElements: a native checkbox has no "mixed" state without script
          <button
            key={tag}
            type="button"
            role="checkbox"
            aria-checked={
              coverage === "all"
                ? "true"
                : coverage === "some"
                  ? "mixed"
                  : "false"
            }
            class={`flex items-center gap-2 ${tagRowClass}`}
            onClick={() => onSetTag(tag, coverage !== "all")}
          >
            <Icon class="w-4 h-4 shrink-0" aria-hidden="true" />
            <span class="truncate">#{tag}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * The tag button of a note: the tag icon, which opens the picker below it. It
 * stays open after a change, because a note frequently gets many tags at one
 * time.
 */
export function TagPickerButton({
  tags,
  onAddTag,
  onRemoveTag,
  triggerClass,
  iconClass = "w-4 h-4",
  placement = "bottom-start",
}: {
  tags: string[];
  /** Called with a normalized tag that the note does not have yet. */
  onAddTag: (tag: string) => void;
  onRemoveTag: (tag: string) => void;
  triggerClass: string;
  iconClass?: string;
  placement?: DropdownPlacement;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dropdown
      open={open}
      onClose={() => setOpen(false)}
      placement={placement}
      panelClass={tagPickerPanelClass}
      trigger={
        <Tooltip label={t("noteMenu.tags")}>
          <button
            type="button"
            class={triggerClass}
            onClick={() => setOpen(!open)}
            aria-label={t("noteMenu.tags")}
          >
            <Tag class={iconClass} />
          </button>
        </Tooltip>
      }
    >
      {/* Mounted only while open, so the field is empty and focused each time. */}
      {open && (
        <TagPicker
          selected={[{ tags }]}
          onSetTag={(tag, on) => {
            if (!on) onRemoveTag(tag);
            // You can type a tag that the note has already.
            else if (!tags.includes(tag)) onAddTag(tag);
          }}
        />
      )}
    </Dropdown>
  );
}
