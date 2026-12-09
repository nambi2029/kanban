"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { CalendarDays, MessageSquare, Trash2 } from "lucide-react";
import type { CSSProperties, KeyboardEvent } from "react";
import { dueState, formatDue, type Card, type Member, type Priority } from "@/lib/board";
import { Avatar } from "./ui";

type Sortable = ReturnType<typeof useSortable>;

export const priorityStyles: Record<Priority, { bar: string; badge: string }> = {
  low: { bar: "bg-muted/60", badge: "bg-navy/5 text-muted" },
  medium: { bar: "bg-primary", badge: "bg-primary/10 text-[#167aa8]" },
  high: { bar: "bg-accent", badge: "bg-accent/15 text-[#8a6506]" },
  urgent: { bar: "bg-secondary", badge: "bg-secondary/10 text-secondary" },
};

const dueStyles = {
  overdue: "bg-red-50 text-red-600",
  today: "bg-accent/15 text-[#8a6506]",
  upcoming: "bg-navy/5 text-navy/70",
};

type CardViewProps = {
  card: Card;
  assignee?: Member;
  onOpen?: () => void;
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
  assignee,
  onOpen,
  onDelete,
  overlay = false,
  isDragging = false,
  setNodeRef,
  style,
  attributes,
  listeners,
}: CardViewProps) {
  const due = card.due_date ? dueState(card.due_date) : null;

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    // Space picks the card up; Enter opens it.
    if (event.key === "Enter" && onOpen) {
      event.preventDefault();
      onOpen();
      return;
    }
    listeners?.onKeyDown?.(event);
  }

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
        onKeyDown={onKeyDown}
        onClick={onOpen}
      >
        <span className={`absolute inset-y-3 left-0 w-1 rounded-full ${priorityStyles[card.priority].bar}`} />
        <h3 className="text-sm leading-5 font-semibold break-words text-navy">{card.title}</h3>
        {card.details ? <p className="mt-1 line-clamp-3 text-[13px] leading-5 text-muted">{card.details}</p> : null}
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
          <span className={`rounded-md px-1.5 py-0.5 capitalize ${priorityStyles[card.priority].badge}`}>
            {card.priority}
          </span>
          {card.due_date && due ? (
            <span
              className={`flex items-center gap-1 rounded-md px-1.5 py-0.5 ${dueStyles[due]}`}
              title={due === "overdue" ? "Overdue" : "Due date"}
            >
              <CalendarDays aria-hidden className="size-3" />
              {formatDue(card.due_date)}
            </span>
          ) : null}
          {card.comment_count > 0 ? (
            <span className="flex items-center gap-1 px-1 text-muted" title="Comments">
              <MessageSquare aria-hidden className="size-3" />
              {card.comment_count}
            </span>
          ) : null}
          {assignee ? (
            <span className="ml-auto" data-testid="card-assignee">
              <Avatar id={assignee.id} name={assignee.display_name} size="sm" />
              <span className="sr-only">Assigned to {assignee.display_name}</span>
            </span>
          ) : null}
        </div>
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

type SortableCardProps = {
  card: Card;
  assignee?: Member;
  disabled: boolean;
  onOpen: () => void;
  onDelete: () => void;
};

export function SortableCard({ card, assignee, disabled, onOpen, onDelete }: SortableCardProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: card.id,
    disabled,
  });
  return (
    <CardView
      card={card}
      assignee={assignee}
      onOpen={onOpen}
      onDelete={onDelete}
      isDragging={isDragging}
      setNodeRef={setNodeRef}
      attributes={attributes}
      listeners={listeners}
      style={{ transform: CSS.Transform.toString(transform), transition }}
    />
  );
}
