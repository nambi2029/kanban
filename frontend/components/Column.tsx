"use client";

import { useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { Pencil } from "lucide-react";
import { useState } from "react";
import type { Column as ColumnData } from "@/lib/board";
import { SortableCard } from "./Card";

// Stage colors, in column order.
const dots = ["bg-muted", "bg-primary", "bg-accent", "bg-secondary", "bg-navy"];

type ColumnProps = {
  index: number;
  column: ColumnData;
  highlighted: boolean;
  onRename: (name: string) => void;
  onDelete: (cardId: string) => void;
};

export function Column({ index, column, highlighted, onRename, onDelete }: ColumnProps) {
  const { setNodeRef } = useDroppable({ id: column.id });
  // While editing, the input shows the draft; otherwise it follows the board.
  const [draft, setDraft] = useState<string | null>(null);

  function commitName(value: string) {
    const next = value.trim();
    setDraft(null);
    if (next && next !== column.name) onRename(next);
  }

  return (
    <section
      ref={setNodeRef}
      data-testid={`column-${column.id}`}
      aria-label={column.name}
      className={`flex min-h-0 min-w-56 flex-1 basis-0 flex-col rounded-2xl bg-navy/[0.035] ring-1 transition-[box-shadow,background-color] ${
        highlighted ? "bg-accent/10 ring-2 ring-accent" : "ring-navy/5"
      }`}
    >
      <header className="flex items-center gap-2 px-4 pt-4 pb-3">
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
            className="w-full min-w-0 rounded-md bg-transparent py-1 pr-6 pl-1.5 -ml-1.5 text-[15px] font-semibold tracking-tight text-navy outline-none hover:bg-white/70 focus:bg-white focus:ring-2 focus:ring-primary/40"
          />
          <Pencil
            aria-hidden
            className="pointer-events-none absolute right-1.5 size-3.5 text-muted opacity-0 transition-opacity group-hover/name:opacity-100 group-focus-within/name:opacity-0"
          />
        </label>
        <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-muted ring-1 ring-navy/8 tabular-nums">
          {column.cards.length}
        </span>
      </header>
      <div className="flex flex-1 flex-col gap-2.5 overflow-y-auto px-3 pb-3">
        <SortableContext items={column.cards.map((card) => card.id)} strategy={verticalListSortingStrategy}>
          {column.cards.map((card) => (
            <SortableCard key={card.id} card={card} onDelete={() => onDelete(card.id)} />
          ))}
        </SortableContext>
        {column.cards.length === 0 ? (
          <p className="grid h-24 place-items-center rounded-xl border-2 border-dashed border-navy/10 text-xs text-muted">
            Drop cards here
          </p>
        ) : null}
      </div>
    </section>
  );
}
