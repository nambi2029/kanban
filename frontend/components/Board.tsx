"use client";

import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { LayoutGrid, Plus, RotateCw } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { deleteCard, placeCard, renameColumn, type Board as BoardData } from "@/lib/board";
import { CardView } from "./Card";
import { Column } from "./Column";

async function fetchBoard(): Promise<BoardData | null> {
  try {
    const response = await fetch("/api/board");
    return response.ok ? ((await response.json()) as BoardData) : null;
  } catch {
    return null;
  }
}

async function send(url: string, init: RequestInit): Promise<BoardData | null> {
  try {
    const response = await fetch(url, { ...init, headers: { "Content-Type": "application/json" } });
    return response.ok ? ((await response.json()) as BoardData) : null;
  } catch {
    return null;
  }
}

export function Board() {
  const [board, setBoard] = useState<BoardData | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [columnId, setColumnId] = useState("");
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const pending = useRef(0);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const applyLoaded = useCallback((data: BoardData | null) => {
    setLoadFailed(!data);
    if (!data) return;
    setBoard(data);
    setColumnId((current) =>
      data.columns.some((column) => column.id === current) ? current : data.columns[0].id,
    );
  }, []);

  useEffect(() => {
    let active = true;
    fetchBoard().then((data) => {
      if (active) applyLoaded(data);
    });
    return () => {
      active = false;
    };
  }, [applyLoaded]);

  // Mutations run one at a time so the server sees them in order. A response
  // only replaces the board when no later change is still waiting, so an older
  // snapshot never overwrites a newer optimistic update. A failure reloads the
  // board so the screen matches what is stored.
  function save(url: string, init: RequestInit): Promise<boolean> {
    pending.current += 1;
    const run = queue.current.then(async () => {
      const data = await send(url, init);
      pending.current -= 1;
      setSaveFailed(!data);
      const latest = data ?? (pending.current === 0 ? await fetchBoard() : null);
      if (latest && pending.current === 0) setBoard(latest);
      return data !== null;
    });
    queue.current = run;
    return run;
  }

  const activeCard =
    board && activeId
      ? board.columns.flatMap((column) => column.cards).find((card) => card.id === activeId)
      : undefined;
  const overColumnId =
    board && overId
      ? board.columns.find(
          (column) => column.id === overId || column.cards.some((card) => card.id === overId),
        )?.id
      : undefined;

  function onDragStart(event: DragStartEvent) {
    setActiveId(String(event.active.id));
  }

  function onDragOver(event: DragOverEvent) {
    setOverId(event.over ? String(event.over.id) : null);
  }

  function onDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    setActiveId(null);
    setOverId(null);
    if (!board || !over) return;

    const dragged = active.rect.current.translated;
    const below = dragged ? dragged.top + dragged.height / 2 > over.rect.top + over.rect.height / 2 : false;
    const placed = placeCard(board, String(active.id), String(over.id), below);
    if (!placed) return;
    setBoard(placed.board);
    void save(`/api/cards/${String(active.id)}/move`, {
      method: "POST",
      body: JSON.stringify({ column_id: placed.toColumnId, index: placed.toIndex }),
    });
  }

  function onDragCancel() {
    setActiveId(null);
    setOverId(null);
  }

  async function onAddCard(event: FormEvent) {
    event.preventDefault();
    const nextTitle = title.trim();
    if (!nextTitle) return;
    const saved = await save(`/api/columns/${columnId}/cards`, {
      method: "POST",
      body: JSON.stringify({ title: nextTitle, details: details.trim() }),
    });
    if (!saved) return;
    setTitle("");
    setDetails("");
  }

  return (
    <div className="flex h-screen flex-col bg-background">
      <header className="shrink-0 border-b-2 border-accent bg-white px-6 py-4">
        <div className="flex flex-wrap items-center gap-x-10 gap-y-4">
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-xl bg-navy text-accent">
              <LayoutGrid aria-hidden className="size-5" />
            </span>
            <div>
              <h1 className="text-xl leading-tight font-semibold tracking-tight text-navy">Product board</h1>
              {saveFailed ? (
                <p role="alert" className="text-xs font-medium text-secondary">
                  Your last change could not be saved. The board shows what is stored.
                </p>
              ) : (
                <p className="text-xs text-muted">Drag cards between columns. Changes save automatically.</p>
              )}
            </div>
          </div>
          {board ? (
            <form onSubmit={onAddCard} className="ml-auto flex min-w-0 flex-1 flex-wrap items-center justify-end gap-2 lg:max-w-4xl">
              <label className="sr-only" htmlFor="new-card-column">
                Column
              </label>
              <select
                id="new-card-column"
                value={columnId}
                onChange={(event) => setColumnId(event.target.value)}
                className="rounded-lg border border-navy/10 bg-background px-3 py-2 text-sm text-navy outline-none transition placeholder:text-muted focus:border-primary focus:bg-white focus:ring-3 focus:ring-primary/15 w-40 font-medium"
              >
                {board.columns.map((column) => (
                  <option key={column.id} value={column.id}>
                    {column.name}
                  </option>
                ))}
              </select>
              <input
                aria-label="Title"
                required
                maxLength={200}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Card title"
                className="rounded-lg border border-navy/10 bg-background px-3 py-2 text-sm text-navy outline-none transition placeholder:text-muted focus:border-primary focus:bg-white focus:ring-3 focus:ring-primary/15 min-w-48 flex-1"
              />
              <input
                aria-label="Details"
                maxLength={2000}
                value={details}
                onChange={(event) => setDetails(event.target.value)}
                placeholder="Details (optional)"
                className="rounded-lg border border-navy/10 bg-background px-3 py-2 text-sm text-navy outline-none transition placeholder:text-muted focus:border-primary focus:bg-white focus:ring-3 focus:ring-primary/15 min-w-48 flex-[1.4]"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-secondary px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-[#5e2e75] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-secondary"
              >
                <Plus aria-hidden className="size-4" />
                Add card
              </button>
            </form>
          ) : null}
        </div>
      </header>
      {loadFailed && !board ? (
        <main className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
          <p role="alert" className="text-lg font-semibold text-navy">
            Could not load the board.
          </p>
          <p className="text-sm text-muted">Check that the API server is running, then try again.</p>
          <button
            type="button"
            onClick={() => void fetchBoard().then(applyLoaded)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-secondary px-4 py-2 text-sm font-semibold text-white hover:bg-[#5e2e75]"
          >
            <RotateCw aria-hidden className="size-4" />
            Retry
          </button>
        </main>
      ) : null}
      {board ? (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCorners}
          onDragStart={onDragStart}
          onDragOver={onDragOver}
          onDragEnd={onDragEnd}
          onDragCancel={onDragCancel}
        >
          <main className="flex min-h-0 flex-1 gap-4 overflow-x-auto p-5">
            {board.columns.map((column, index) => (
              <Column
                key={column.id}
                index={index}
                column={column}
                highlighted={activeId !== null && overColumnId === column.id}
                onRename={(name) => {
                  setBoard((current) => (current ? renameColumn(current, column.id, name) : current));
                  void save(`/api/columns/${column.id}`, {
                    method: "PATCH",
                    body: JSON.stringify({ name }),
                  });
                }}
                onDelete={(cardId) => {
                  setBoard((current) => (current ? deleteCard(current, cardId) : current));
                  void save(`/api/cards/${cardId}`, { method: "DELETE" });
                }}
              />
            ))}
          </main>
          <DragOverlay>{activeCard ? <CardView card={activeCard} overlay /> : null}</DragOverlay>
        </DndContext>
      ) : null}
    </div>
  );
}
