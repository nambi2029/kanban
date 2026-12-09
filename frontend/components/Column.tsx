"use client";

import { useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { MoreHorizontal, Pencil, Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import type { Card, Column as ColumnData, Member } from "@/lib/board";
import { SortableCard } from "./Card";
import { ghostButton, inputClass, Menu, primaryButton } from "./ui";

// Stage colors, in column order.
const dots = ["bg-muted", "bg-primary", "bg-accent", "bg-secondary", "bg-navy"];

type ColumnProps = {
  index: number;
  count: number;
  column: ColumnData;
  members: Member[];
  highlighted: boolean;
  dragDisabled: boolean;
  onRename: (name: string) => void;
  onAddCard: (title: string) => Promise<boolean>;
  onOpenCard: (card: Card) => void;
  onDeleteCard: (cardId: string) => void;
  onMove: (index: number) => void;
  onDelete: () => void;
};

export function Column({
  index,
  count,
  column,
  members,
  highlighted,
  dragDisabled,
  onRename,
  onAddCard,
  onOpenCard,
  onDeleteCard,
  onMove,
  onDelete,
}: ColumnProps) {
  const { setNodeRef } = useDroppable({ id: column.id });
  // While editing, the input shows the draft; otherwise it follows the board.
  const [draft, setDraft] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");

  function commitName(value: string) {
    const next = value.trim();
    setDraft(null);
    if (next && next !== column.name) onRename(next);
  }

  async function submitCard(event: FormEvent) {
    event.preventDefault();
    const next = title.trim();
    if (!next) return;
    if (await onAddCard(next)) setTitle("");
  }

  return (
    <section
      ref={setNodeRef}
      data-testid={`column-${column.id}`}
      aria-label={column.name}
      className={`flex min-h-0 w-72 shrink-0 flex-col rounded-2xl bg-navy/[0.035] ring-1 transition-[box-shadow,background-color] ${
        highlighted ? "bg-accent/10 ring-2 ring-accent" : "ring-navy/5"
      }`}
    >
      <header className="flex items-center gap-2 py-3 pr-2 pl-4">
        <span aria-hidden className={`size-2.5 shrink-0 rounded-full ${dots[index % dots.length]}`} />
        <label className="group/name relative flex min-w-0 flex-1 items-center">
          <input
            aria-label={`Column ${column.name}`}
            maxLength={60}
            value={draft ?? column.name}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={(event) => commitName(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                commitName(event.currentTarget.value);
              }
            }}
            className="-ml-1.5 w-full min-w-0 rounded-md bg-transparent py-1 pr-6 pl-1.5 text-[15px] font-semibold tracking-tight text-navy outline-none hover:bg-white/70 focus:bg-white focus:ring-2 focus:ring-primary/40"
          />
          <Pencil
            aria-hidden
            className="pointer-events-none absolute right-1.5 size-3.5 text-muted opacity-0 transition-opacity group-hover/name:opacity-100 group-focus-within/name:opacity-0"
          />
        </label>
        <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-muted tabular-nums ring-1 ring-navy/8">
          {column.cards.length}
        </span>
        <Menu
          label={`${column.name} options`}
          icon={<MoreHorizontal aria-hidden className="size-4" />}
          items={[
            { label: "Move left", onSelect: () => onMove(index - 1), disabled: index === 0 },
            { label: "Move right", onSelect: () => onMove(index + 1), disabled: index === count - 1 },
            { label: "Delete column", onSelect: onDelete, danger: true, disabled: count === 1 },
          ]}
        />
      </header>
      <div className="flex flex-1 flex-col gap-2.5 overflow-y-auto px-3 pb-3">
        <SortableContext items={column.cards.map((card) => card.id)} strategy={verticalListSortingStrategy}>
          {column.cards.map((card) => (
            <SortableCard
              key={card.id}
              card={card}
              assignee={members.find((member) => member.id === card.assignee_id)}
              disabled={dragDisabled}
              onOpen={() => onOpenCard(card)}
              onDelete={() => onDeleteCard(card.id)}
            />
          ))}
        </SortableContext>
        {column.cards.length === 0 && !adding ? (
          <p className="grid h-24 shrink-0 place-items-center rounded-xl border-2 border-dashed border-navy/10 text-xs text-muted">
            {dragDisabled ? "No matching cards" : "Drop cards here"}
          </p>
        ) : null}
        {adding ? (
          <form onSubmit={submitCard} className="space-y-2 rounded-xl bg-white p-2 ring-1 ring-navy/8">
            <textarea
              aria-label={`New card in ${column.name}`}
              autoFocus
              required
              rows={2}
              maxLength={200}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                } else if (event.key === "Escape") {
                  setAdding(false);
                }
              }}
              placeholder="Card title"
              className={`${inputClass} resize-none`}
            />
            <div className="flex gap-2">
              <button type="submit" className={`${primaryButton} px-3 py-1.5`}>
                Add card
              </button>
              <button
                type="button"
                className={`${ghostButton} px-3 py-1.5`}
                onClick={() => {
                  setAdding(false);
                  setTitle("");
                }}
              >
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setAdding(true)}
            aria-label={`Add a card to ${column.name}`}
            className="flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-muted transition hover:bg-white hover:text-navy"
          >
            <Plus aria-hidden className="size-4" />
            Add a card
          </button>
        )}
      </div>
    </section>
  );
}
