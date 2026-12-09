"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Trash2 } from "lucide-react";
import type { CSSProperties } from "react";
import type { Card } from "@/lib/board";

type Sortable = ReturnType<typeof useSortable>;

type CardViewProps = {
  card: Card;
  onDelete?: () => void;
  overlay?: boolean;
  isDragging?: boolean;
  setNodeRef?: (node: HTMLElement | null) => void;
  style?: CSSProperties;
  attributes?: Sortable["attributes"];
  listeners?: Sortable["listeners"];
};

export function CardView({
  card,
  onDelete,
  overlay = false,
  isDragging = false,
  setNodeRef,
  style,
  attributes,
  listeners,
}: CardViewProps) {
  return (
    <div className="group relative">
      <article
        ref={setNodeRef}
        style={style}
        data-testid={`card-${card.id}`}
        className={`relative cursor-grab rounded-xl bg-surface py-3 pr-10 pl-4.5 shadow-[0_1px_2px_rgba(3,33,71,0.06),0_6px_16px_rgba(3,33,71,0.04)] ring-1 ring-navy/8 transition-shadow outline-none hover:shadow-[0_2px_4px_rgba(3,33,71,0.08),0_12px_28px_rgba(3,33,71,0.08)] focus-visible:ring-2 focus-visible:ring-primary active:cursor-grabbing ${
          isDragging ? "opacity-40" : ""
        } ${overlay ? "rotate-2 shadow-[0_20px_48px_rgba(3,33,71,0.22)] ring-accent" : ""}`}
        {...listeners}
        {...attributes}
      >
        <span className="absolute inset-y-3 left-0 w-1 rounded-full bg-accent" />
        <h3 className="text-sm leading-5 font-semibold text-navy">{card.title}</h3>
        {card.details ? <p className="mt-1 text-[13px] leading-5 text-muted">{card.details}</p> : null}
      </article>
      {onDelete ? (
        <button
          type="button"
          aria-label={`Delete ${card.title}`}
          title="Delete card"
          className="absolute top-2 right-2 grid size-7 place-items-center rounded-lg text-muted opacity-0 transition group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-secondary/10 hover:text-secondary focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-secondary"
          onClick={onDelete}
        >
          <Trash2 aria-hidden className="size-4" />
        </button>
      ) : null}
    </div>
  );
}

export function SortableCard({ card, onDelete }: { card: Card; onDelete: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: card.id,
  });
  return (
    <CardView
      card={card}
      onDelete={onDelete}
      isDragging={isDragging}
      setNodeRef={setNodeRef}
      attributes={attributes}
      listeners={listeners}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
      }}
    />
  );
}
