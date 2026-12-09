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
import { ChevronLeft, MoreHorizontal, Plus, RotateCw, Search, Users, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { api, ApiError } from "@/lib/api";
import {
  deleteCard,
  filterBoard,
  isFiltering,
  NO_FILTER,
  placeCard,
  PRIORITIES,
  renameColumn,
  updateCard,
  type Board as BoardData,
  type CardChanges,
  type Filter,
  type Priority,
} from "@/lib/board";
import { CardView } from "./Card";
import { CardDialog } from "./CardDialog";
import { Column } from "./Column";
import { MembersDialog } from "./MembersDialog";
import { Avatar, ConfirmDialog, ghostButton, inputClass, Menu, primaryButton, type ConfirmRequest } from "./ui";

const toolbarInput =
  "rounded-lg border border-navy/10 bg-background px-3 py-1.5 text-sm text-navy outline-none transition placeholder:text-muted focus:border-primary focus:bg-white focus:ring-3 focus:ring-primary/15";

export function Board({ boardId }: { boardId: string }) {
  const router = useRouter();
  const [board, setBoard] = useState<BoardData | null>(null);
  const [loadError, setLoadError] = useState<"missing" | "failed" | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>(NO_FILTER);
  const [openCardId, setOpenCardId] = useState<string | null>(null);
  const [showMembers, setShowMembers] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [columnName, setColumnName] = useState<string | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const pending = useRef(0);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space", "Enter"] },
    }),
  );

  // Resolves with the stored board, or null after recording why it failed.
  const load = useCallback(
    () =>
      api<BoardData>(`/api/boards/${boardId}`).then(
        (data) => {
          setLoadError(null);
          return data;
        },
        (error: ApiError) => {
          setLoadError(error.status === 404 ? "missing" : "failed");
          return null;
        },
      ),
    [boardId],
  );

  const reload = useCallback(() => {
    void load().then((data) => data && setBoard(data));
  }, [load]);

  useEffect(reload, [reload]);

  // Mutations run one at a time so the server sees them in order. A response
  // only replaces the board when no later change is still waiting, so an older
  // snapshot never overwrites a newer optimistic update. A failure reloads the
  // board so the screen matches what is stored.
  function save(path: string, method: string, body?: unknown): Promise<boolean> {
    pending.current += 1;
    const run = queue.current.then(async () => {
      const data = await api<BoardData>(path, method, body).catch(() => null);
      pending.current -= 1;
      setSaveFailed(!data);
      const latest = data ?? (pending.current === 0 ? await load() : null);
      if (latest && pending.current === 0) setBoard(latest);
      return data !== null;
    });
    queue.current = run;
    return run;
  }

  if (!board) {
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
        {loadError === "missing" ? (
          <>
            <p role="alert" className="text-lg font-semibold text-navy">
              This board does not exist or is not shared with you.
            </p>
            <Link href="/" className={primaryButton}>
              Back to boards
            </Link>
          </>
        ) : loadError === "failed" ? (
          <>
            <p role="alert" className="text-lg font-semibold text-navy">
              Could not load the board.
            </p>
            <p className="text-sm text-muted">Check that the API server is running, then try again.</p>
            <button type="button" onClick={reload} className={primaryButton}>
              <RotateCw aria-hidden className="size-4" />
              Retry
            </button>
          </>
        ) : (
          <p className="text-sm text-muted">Loading board...</p>
        )}
      </main>
    );
  }

  const current = board;
  const isOwner = current.role === "owner";
  const filtering = isFiltering(filter);
  const visible = filterBoard(current, filter);
  const allCards = current.columns.flatMap((column) => column.cards);
  const activeCard = activeId ? allCards.find((card) => card.id === activeId) : undefined;
  const openColumn = openCardId
    ? current.columns.find((column) => column.cards.some((card) => card.id === openCardId))
    : undefined;
  const openCard = openColumn?.cards.find((card) => card.id === openCardId);
  const overColumnId = overId
    ? current.columns.find((column) => column.id === overId || column.cards.some((card) => card.id === overId))?.id
    : undefined;

  function optimistic(next: BoardData, path: string, method: string, body?: unknown) {
    setBoard(next);
    void save(path, method, body);
  }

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
    if (!over) return;
    const dragged = active.rect.current.translated;
    const below = dragged ? dragged.top + dragged.height / 2 > over.rect.top + over.rect.height / 2 : false;
    const placed = placeCard(current, String(active.id), String(over.id), below);
    if (!placed) return;
    optimistic(placed.board, `/api/cards/${String(active.id)}/move`, "POST", {
      column_id: placed.toColumnId,
      index: placed.toIndex,
    });
  }

  function onDragCancel() {
    setActiveId(null);
    setOverId(null);
  }

  function deleteCardNow(cardId: string) {
    optimistic(deleteCard(current, cardId), `/api/cards/${cardId}`, "DELETE");
  }

  function saveCard(cardId: string, changes: CardChanges) {
    optimistic(updateCard(current, cardId, changes), `/api/cards/${cardId}`, "PATCH", changes);
  }

  function commitBoardName(value: string) {
    const next = value.trim();
    setNameDraft(null);
    if (next && next !== current.name) {
      optimistic({ ...current, name: next }, `/api/boards/${current.id}`, "PATCH", { name: next });
    }
  }

  async function addColumn(event: FormEvent) {
    event.preventDefault();
    const name = columnName?.trim();
    if (!name) return;
    if (await save(`/api/boards/${current.id}/columns`, "POST", { name })) setColumnName(null);
  }

  function askDeleteBoard() {
    setConfirm({
      title: "Delete board",
      message: `Delete "${current.name}" and all of its cards? This cannot be undone.`,
      action: "Delete board",
      onConfirm: async () => {
        await api(`/api/boards/${current.id}`, "DELETE");
        router.push("/");
      },
    });
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <header className="shrink-0 border-b-2 border-accent bg-white px-6 pt-4 pb-3">
        <div className="flex flex-wrap items-start gap-4">
          <div className="min-w-0 flex-1">
            <Link href="/" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
              <ChevronLeft aria-hidden className="size-3.5" />
              All boards
            </Link>
            <h1 className="mt-0.5 text-2xl leading-tight font-semibold tracking-tight text-navy">
              {isOwner ? (
                <input
                  aria-label="Board name"
                  maxLength={60}
                  value={nameDraft ?? current.name}
                  onChange={(event) => setNameDraft(event.target.value)}
                  onBlur={(event) => commitBoardName(event.currentTarget.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") commitBoardName(event.currentTarget.value);
                  }}
                  className="-ml-1.5 w-full max-w-xl rounded-md bg-transparent px-1.5 outline-none hover:bg-navy/5 focus:bg-white focus:ring-2 focus:ring-primary/40"
                />
              ) : (
                current.name
              )}
            </h1>
            {saveFailed ? (
              <p role="alert" className="mt-0.5 text-xs font-medium text-secondary">
                Your last change could not be saved. The board shows what is stored.
              </p>
            ) : (
              <p className="mt-0.5 text-xs text-muted">
                {current.description || "Drag cards between columns. Changes save automatically."}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowMembers(true)}
              className="flex items-center rounded-full py-0.5 pr-1 transition hover:bg-navy/5"
              aria-label="Board members"
            >
              <span className="flex -space-x-2">
                {current.members.slice(0, 4).map((member) => (
                  <Avatar key={member.id} id={member.id} name={member.display_name} />
                ))}
              </span>
              {current.members.length > 4 ? (
                <span className="ml-1 text-xs font-semibold text-muted">+{current.members.length - 4}</span>
              ) : null}
            </button>
            <button type="button" className={ghostButton} onClick={() => setShowMembers(true)}>
              <Users aria-hidden className="size-4" />
              {isOwner ? "Share" : "Members"}
            </button>
            {isOwner ? (
              <Menu
                label="Board options"
                icon={<MoreHorizontal aria-hidden className="size-4" />}
                items={[{ label: "Delete board", onSelect: askDeleteBoard, danger: true }]}
              />
            ) : null}
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <label className="relative">
            <span className="sr-only">Search cards</span>
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted" />
            <input
              type="search"
              value={filter.text}
              onChange={(event) => setFilter({ ...filter, text: event.target.value })}
              placeholder="Search cards"
              className={`${toolbarInput} w-56 pl-8`}
            />
          </label>
          <label className="sr-only" htmlFor="filter-priority">
            Filter by priority
          </label>
          <select
            id="filter-priority"
            value={filter.priority}
            onChange={(event) => setFilter({ ...filter, priority: event.target.value as Priority | "" })}
            className={toolbarInput}
          >
            <option value="">Any priority</option>
            {PRIORITIES.map((value) => (
              <option key={value} value={value}>
                {value[0].toUpperCase() + value.slice(1)}
              </option>
            ))}
          </select>
          <label className="sr-only" htmlFor="filter-assignee">
            Filter by assignee
          </label>
          <select
            id="filter-assignee"
            value={filter.assignee}
            onChange={(event) => setFilter({ ...filter, assignee: event.target.value })}
            className={toolbarInput}
          >
            <option value="">Anyone</option>
            <option value="none">Unassigned</option>
            {current.members.map((member) => (
              <option key={member.id} value={member.id}>
                {member.display_name}
              </option>
            ))}
          </select>
          {filtering ? (
            <button
              type="button"
              onClick={() => setFilter(NO_FILTER)}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm font-medium text-primary hover:bg-primary/10"
            >
              <X aria-hidden className="size-3.5" />
              Clear filters
            </button>
          ) : null}
          <span className="ml-auto text-xs text-muted">
            {filtering
              ? `${visible.columns.reduce((total, column) => total + column.cards.length, 0)} of ${allCards.length} cards. Dragging is paused while filtering.`
              : `${allCards.length} cards`}
          </span>
        </div>
      </header>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
        onDragCancel={onDragCancel}
      >
        <main className="flex min-h-0 flex-1 items-stretch gap-4 overflow-x-auto p-5">
          {visible.columns.map((column, index) => (
            <Column
              key={column.id}
              index={index}
              count={current.columns.length}
              column={column}
              members={current.members}
              highlighted={activeId !== null && overColumnId === column.id}
              dragDisabled={filtering}
              onRename={(name) =>
                optimistic(renameColumn(current, column.id, name), `/api/columns/${column.id}`, "PATCH", { name })
              }
              onAddCard={(title) => save(`/api/columns/${column.id}/cards`, "POST", { title })}
              onOpenCard={(card) => setOpenCardId(card.id)}
              onDeleteCard={deleteCardNow}
              onMove={(to) => void save(`/api/columns/${column.id}/move`, "POST", { index: to })}
              onDelete={() =>
                setConfirm({
                  title: "Delete column",
                  message:
                    column.cards.length > 0
                      ? `Delete "${column.name}" and its ${column.cards.length} ${column.cards.length === 1 ? "card" : "cards"}?`
                      : `Delete the empty column "${column.name}"?`,
                  action: "Delete column",
                  onConfirm: () => void save(`/api/columns/${column.id}`, "DELETE"),
                })
              }
            />
          ))}
          <div className="w-72 shrink-0">
            {columnName === null ? (
              <button
                type="button"
                onClick={() => setColumnName("")}
                className="flex w-full items-center gap-1.5 rounded-2xl border-2 border-dashed border-navy/10 px-4 py-3 text-sm font-medium text-muted transition hover:border-primary/40 hover:text-primary"
              >
                <Plus aria-hidden className="size-4" />
                Add column
              </button>
            ) : (
              <form onSubmit={addColumn} className="space-y-2 rounded-2xl bg-white p-3 ring-1 ring-navy/8">
                <input
                  aria-label="New column name"
                  autoFocus
                  required
                  maxLength={60}
                  value={columnName}
                  onChange={(event) => setColumnName(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") setColumnName(null);
                  }}
                  placeholder="Column name"
                  className={inputClass}
                />
                <div className="flex gap-2">
                  <button type="submit" className={`${primaryButton} px-3 py-1.5`}>
                    Add column
                  </button>
                  <button type="button" className={`${ghostButton} px-3 py-1.5`} onClick={() => setColumnName(null)}>
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </div>
        </main>
        <DragOverlay>
          {activeCard ? (
            <CardView
              card={activeCard}
              assignee={current.members.find((member) => member.id === activeCard.assignee_id)}
              overlay
            />
          ) : null}
        </DragOverlay>
      </DndContext>
      {openCard && openColumn ? (
        <CardDialog
          key={openCard.id}
          card={openCard}
          columnName={openColumn.name}
          members={current.members}
          onSave={(changes) => saveCard(openCard.id, changes)}
          onDelete={() => {
            setOpenCardId(null);
            deleteCardNow(openCard.id);
          }}
          onCommentsChanged={(count) =>
            setBoard((latest) => (latest ? updateCard(latest, openCard.id, { comment_count: count }) : latest))
          }
          onClose={() => setOpenCardId(null)}
        />
      ) : null}
      {showMembers ? (
        <MembersDialog
          board={current}
          onChange={setBoard}
          onLeave={() => router.push("/")}
          onClose={() => setShowMembers(false)}
        />
      ) : null}
      {confirm ? <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} /> : null}
    </div>
  );
}
