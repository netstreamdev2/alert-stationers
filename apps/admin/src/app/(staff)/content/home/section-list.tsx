"use client";

import { sectionCatalogue, type HomeSection } from "@alert/content";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowDownIcon, ArrowUpIcon, CopyIcon, EyeIcon, EyeOffIcon, GripIcon, TrashIcon } from "@/components/icons";
import { IconButton } from "@/components/ui";
import { cn } from "@/lib/cn";

/** A one-line description of what's in a section, for the list. */
export function summary(section: HomeSection): string {
  switch (section.type) {
    case "hero":
      return [...section.lines, section.accent].filter(Boolean).join(" ");
    case "aisles":
    case "products":
      return section.title;
    case "schoolLists":
    case "appPromo":
    case "banner":
    case "text":
      return [section.heading.text, section.heading.accent].filter(Boolean).join(" ");
  }
}

interface RowProps {
  section: HomeSection;
  index: number;
  count: number;
  selected: boolean;
  hasErrors: boolean;
  onSelect: () => void;
  onMove: (to: number) => void;
  onToggleHidden: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

function Row({ section, index, count, selected, hasErrors, onSelect, onMove, onToggleHidden, onDuplicate, onDelete }: RowProps) {
  const pinned = section.type === "hero";
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: section.id,
    disabled: pinned,
  });
  const name = sectionCatalogue[section.type].label;

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        "group relative flex items-center gap-1 rounded-2xl bg-surface py-2 pl-1 pr-2 ring-1 transition-shadow",
        selected ? "ring-2 ring-ink" : "ring-line hover:ring-line-strong",
        isDragging && "z-10 shadow-lift",
        section.hidden && "bg-paper",
      )}
    >
      {pinned ? (
        <span className="w-8 shrink-0" aria-hidden="true" />
      ) : (
        <button
          ref={setActivatorNodeRef}
          type="button"
          aria-label={`Drag to reorder ${name}: ${summary(section)}`}
          className="inline-flex size-8 shrink-0 cursor-grab touch-none items-center justify-center rounded-lg text-muted hover:bg-ink/5 hover:text-ink active:cursor-grabbing [&>svg]:size-[18px]"
          {...attributes}
          {...listeners}
        >
          <GripIcon />
        </button>
      )}
      <button type="button" onClick={onSelect} aria-current={selected ? "true" : undefined} className="min-w-0 flex-1 rounded-lg px-1 py-1 text-left">
        <span className="flex items-center gap-2">
          <span className={cn("eyebrow", hasErrors ? "text-error" : "text-pink")}>{name}</span>
          {section.hidden ? <span className="eyebrow text-muted">· Hidden</span> : null}
          {hasErrors ? <span className="eyebrow text-error">· Needs attention</span> : null}
        </span>
        <span className={cn("mt-0.5 block truncate text-[14px] font-semibold", section.hidden && "text-muted")}>{summary(section) || "Untitled"}</span>
      </button>
      <div className="flex shrink-0 items-center opacity-100 transition-opacity lg:opacity-0 lg:group-focus-within:opacity-100 lg:group-hover:opacity-100">
        {pinned ? null : (
          <>
            <IconButton label="Move up" disabled={index <= 1} onClick={() => onMove(index - 1)}>
              <ArrowUpIcon />
            </IconButton>
            <IconButton label="Move down" disabled={index >= count - 1} onClick={() => onMove(index + 1)}>
              <ArrowDownIcon />
            </IconButton>
          </>
        )}
        <IconButton label={section.hidden ? "Show on the store" : "Hide from the store"} onClick={onToggleHidden}>
          {section.hidden ? <EyeOffIcon /> : <EyeIcon />}
        </IconButton>
        {pinned ? null : (
          <>
            <IconButton label="Duplicate" onClick={onDuplicate}>
              <CopyIcon />
            </IconButton>
            <IconButton label="Delete" className="hover:text-error" onClick={onDelete}>
              <TrashIcon />
            </IconButton>
          </>
        )}
      </div>
    </li>
  );
}

export function SectionList({
  sections,
  selectedId,
  errorSections,
  onSelect,
  onReorder,
  onToggleHidden,
  onDuplicate,
  onDelete,
}: {
  sections: HomeSection[];
  selectedId: string | null;
  errorSections: Set<number>;
  onSelect: (id: string) => void;
  onReorder: (from: number, to: number) => void;
  onToggleHidden: (index: number) => void;
  onDuplicate: (index: number) => void;
  onDelete: (index: number) => void;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const from = sections.findIndex((s) => s.id === active.id);
    let to = sections.findIndex((s) => s.id === over.id);
    // Nothing goes above the hero.
    if (sections[0]?.type === "hero" && to === 0) to = 1;
    if (from >= 0 && to >= 0 && from !== to) onReorder(from, to);
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={onDragEnd}
      accessibility={{
        screenReaderInstructions: {
          draggable: "To pick up a section, press space or enter. Use the arrow keys to move it, then space or enter to drop it, or escape to cancel.",
        },
      }}
    >
      <SortableContext items={sections.map((s) => s.id)} strategy={verticalListSortingStrategy}>
        <ol className="space-y-2" aria-label="Home page sections, in order">
          {sections.map((section, index) => (
            <Row
              key={section.id}
              section={section}
              index={index}
              count={sections.length}
              selected={section.id === selectedId}
              hasErrors={errorSections.has(index)}
              onSelect={() => onSelect(section.id)}
              onMove={(to) => onReorder(index, to)}
              onToggleHidden={() => onToggleHidden(index)}
              onDuplicate={() => onDuplicate(index)}
              onDelete={() => onDelete(index)}
            />
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  );
}
