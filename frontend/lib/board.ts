export type Priority = "low" | "medium" | "high" | "urgent";

export const PRIORITIES: Priority[] = ["low", "medium", "high", "urgent"];

export type Card = {
  id: string;
  title: string;
  details: string;
  priority: Priority;
  due_date: string | null;
  assignee_id: string | null;
  comment_count: number;
};

export type Column = {
  id: string;
  name: string;
  cards: Card[];
};

export type Member = {
  id: string;
  username: string;
  display_name: string;
  role: "owner" | "member";
};

export type Board = {
  id: string;
  name: string;
  description: string;
  role: "owner" | "member";
  members: Member[];
  columns: Column[];
};

export type CardChanges = Partial<Pick<Card, "title" | "details" | "priority" | "due_date" | "assignee_id">>;

export type Filter = {
  text: string;
  priority: Priority | "";
  assignee: string; // a user id, "none" for unassigned, or "" for anyone
};

export const NO_FILTER: Filter = { text: "", priority: "", assignee: "" };

function mapColumns(board: Board, map: (column: Column) => Column): Board {
  return { ...board, columns: board.columns.map(map) };
}

export function renameColumn(board: Board, columnId: string, name: string): Board {
  const nextName = name.trim();
  const column = board.columns.find((item) => item.id === columnId);
  if (!nextName || !column || column.name === nextName) return board;
  return mapColumns(board, (item) => (item.id === columnId ? { ...item, name: nextName } : item));
}

export function deleteCard(board: Board, cardId: string): Board {
  return mapColumns(board, (column) => ({
    ...column,
    cards: column.cards.filter((card) => card.id !== cardId),
  }));
}

export function updateCard(board: Board, cardId: string, changes: Partial<Omit<Card, "id">>): Board {
  return mapColumns(board, (column) => ({
    ...column,
    cards: column.cards.map((card) => (card.id === cardId ? { ...card, ...changes } : card)),
  }));
}

export function moveCard(board: Board, cardId: string, toColumnId: string, toIndex: number): Board {
  const source = board.columns.find((column) => column.cards.some((card) => card.id === cardId));
  const destination = board.columns.find((column) => column.id === toColumnId);
  const card = source?.cards.find((item) => item.id === cardId);
  if (!source || !destination || !card) return board;

  return mapColumns(deleteCard(board, cardId), (column) => {
    if (column.id !== toColumnId) return column;
    const cards = [...column.cards];
    cards.splice(Math.max(0, Math.min(toIndex, cards.length)), 0, card);
    return { ...column, cards };
  });
}

export type Placement = { board: Board; toColumnId: string; toIndex: number };

// Works out where a dropped card lands. `overId` is a card or column id.
// Within a column the card takes the slot of the card it is over, matching the
// sortable animation. In another column it goes before the card it is over,
// or after it when `below` is true. Dropping on a column appends to it.
export function placeCard(board: Board, cardId: string, overId: string, below: boolean): Placement | null {
  const source = board.columns.find((column) => column.cards.some((card) => card.id === cardId));
  const destination =
    board.columns.find((column) => column.id === overId) ??
    board.columns.find((column) => column.cards.some((card) => card.id === overId));
  if (!source || !destination || cardId === overId) return null;

  const from = source.cards.findIndex((card) => card.id === cardId);
  const remaining = destination.cards.filter((card) => card.id !== cardId);
  const overIndex = destination.cards.findIndex((card) => card.id === overId);

  let toIndex: number;
  if (overIndex === -1) toIndex = remaining.length;
  else if (source === destination) toIndex = overIndex;
  else toIndex = overIndex + (below ? 1 : 0);

  if (source === destination && toIndex === from) return null;
  return { board: moveCard(board, cardId, destination.id, toIndex), toColumnId: destination.id, toIndex };
}

export function isFiltering(filter: Filter): boolean {
  return Boolean(filter.text.trim() || filter.priority || filter.assignee);
}

export function matchesFilter(card: Card, filter: Filter): boolean {
  const text = filter.text.trim().toLowerCase();
  if (text && !`${card.title} ${card.details}`.toLowerCase().includes(text)) return false;
  if (filter.priority && card.priority !== filter.priority) return false;
  if (filter.assignee === "none") return card.assignee_id === null;
  if (filter.assignee) return card.assignee_id === filter.assignee;
  return true;
}

export function filterBoard(board: Board, filter: Filter): Board {
  if (!isFiltering(filter)) return board;
  return mapColumns(board, (column) => ({
    ...column,
    cards: column.cards.filter((card) => matchesFilter(card, filter)),
  }));
}

// Dates are calendar days ("YYYY-MM-DD"), so string comparison orders them.
export function today(): string {
  const date = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export type DueState = "overdue" | "today" | "upcoming";

export function dueState(due: string, now: string = today()): DueState {
  if (due < now) return "overdue";
  return due === now ? "today" : "upcoming";
}

export function formatDue(due: string): string {
  const [year, month, day] = due.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts.length === 0
    ? "?"
    : parts.length === 1
      ? parts[0].slice(0, 2).toUpperCase()
      : (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
