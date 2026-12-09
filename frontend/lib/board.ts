export type Card = {
  id: string;
  title: string;
  details: string;
};

export type Column = {
  id: string;
  name: string;
  cards: Card[];
};

export type Board = {
  columns: Column[];
};

export function renameColumn(board: Board, columnId: string, name: string): Board {
  const nextName = name.trim();
  if (!nextName) return board;

  const column = board.columns.find((item) => item.id === columnId);
  if (!column || column.name === nextName) return board;

  return {
    columns: board.columns.map((item) =>
      item.id === columnId ? { ...item, name: nextName } : item,
    ),
  };
}

export function addCard(board: Board, columnId: string, card: Card): Board {
  return {
    columns: board.columns.map((column) =>
      column.id === columnId ? { ...column, cards: [...column.cards, card] } : column,
    ),
  };
}

export function deleteCard(board: Board, cardId: string): Board {
  return {
    columns: board.columns.map((column) => ({
      ...column,
      cards: column.cards.filter((card) => card.id !== cardId),
    })),
  };
}

export function moveCard(
  board: Board,
  cardId: string,
  toColumnId: string,
  toIndex: number,
): Board {
  const source = board.columns.find((column) => column.cards.some((card) => card.id === cardId));
  const destination = board.columns.find((column) => column.id === toColumnId);
  const card = source?.cards.find((item) => item.id === cardId);
  if (!source || !destination || !card) return board;

  const withoutCard = board.columns.map((column) =>
    column.id === source.id
      ? { ...column, cards: column.cards.filter((item) => item.id !== cardId) }
      : column,
  );

  return {
    columns: withoutCard.map((column) => {
      if (column.id !== toColumnId) return column;
      const cards = [...column.cards];
      const index = Math.max(0, Math.min(toIndex, cards.length));
      cards.splice(index, 0, card);
      return { ...column, cards };
    }),
  };
}

export type Placement = { board: Board; toColumnId: string; toIndex: number };

// Works out where a dropped card lands. `overId` is a card or column id.
// Within a column the card takes the slot of the card it is over, matching the
// sortable animation. In another column it goes before the card it is over,
// or after it when `below` is true. Dropping on a column appends to it.
export function placeCard(
  board: Board,
  cardId: string,
  overId: string,
  below: boolean,
): Placement | null {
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
