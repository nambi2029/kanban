import { describe, expect, it } from "vitest";
import { addCard, deleteCard, moveCard, placeCard, renameColumn, type Board, type Card } from "./board";

function card(id: string, title: string): Card {
  return { id, title, details: `${title} details` };
}

function sample(): Board {
  return {
    columns: [
      { id: "backlog", name: "Backlog", cards: [card("a", "Alpha"), card("b", "Beta"), card("c", "Gamma")] },
      { id: "ready", name: "Ready", cards: [card("d", "Delta")] },
      { id: "progress", name: "In Progress", cards: [] },
      { id: "review", name: "Review", cards: [card("e", "Epsilon")] },
      { id: "done", name: "Done", cards: [] },
    ],
  };
}

describe("renameColumn", () => {
  it("renames only the targeted column", () => {
    const board = sample();
    const next = renameColumn(board, "ready", "Queued");

    expect(next.columns.map((column) => column.name)).toEqual([
      "Backlog",
      "Queued",
      "In Progress",
      "Review",
      "Done",
    ]);
    expect(next.columns).toHaveLength(5);
    expect(board.columns[1].name).toBe("Ready");
    expect(next.columns[0]).toBe(board.columns[0]);
  });

  it("ignores a blank name", () => {
    const board = sample();
    expect(renameColumn(board, "ready", "   ")).toBe(board);
  });
});

describe("addCard", () => {
  it("appends a card to the chosen column", () => {
    const board = sample();
    const nextCard = card("f", "Zeta");
    const next = addCard(board, "done", nextCard);

    expect(next.columns[4].cards).toEqual([nextCard]);
    expect(next.columns).toHaveLength(5);
    expect(board.columns[4].cards).toEqual([]);
    expect(next.columns[0]).toBe(board.columns[0]);
  });
});

describe("deleteCard", () => {
  it("removes the card and leaves the other columns unchanged", () => {
    const board = sample();
    const next = deleteCard(board, "a");

    expect(next.columns[0].cards.map((item) => item.id)).toEqual(["b", "c"]);
    expect(next.columns).toHaveLength(5);
    expect(next.columns.slice(1)).toEqual(board.columns.slice(1));
  });
});

describe("moveCard", () => {
  it("reorders a card within its column", () => {
    const board = sample();

    expect(moveCard(board, "a", "backlog", 2).columns[0].cards.map((item) => item.id)).toEqual([
      "b",
      "c",
      "a",
    ]);
    expect(moveCard(board, "c", "backlog", 0).columns[0].cards.map((item) => item.id)).toEqual([
      "c",
      "a",
      "b",
    ]);
  });

  it("moves a card into another column", () => {
    const board = sample();
    const next = moveCard(board, "a", "progress", 0);

    expect(next.columns[0].cards.map((item) => item.id)).toEqual(["b", "c"]);
    expect(next.columns[2].cards.map((item) => item.id)).toEqual(["a"]);
    expect(next.columns).toHaveLength(5);
    expect(next.columns[1]).toEqual(board.columns[1]);
    expect(next.columns[3]).toEqual(board.columns[3]);
    expect(next.columns[4]).toEqual(board.columns[4]);
  });

  it("clamps an out-of-range index to the end", () => {
    const next = moveCard(sample(), "a", "ready", 99);
    expect(next.columns[1].cards.map((item) => item.id)).toEqual(["d", "a"]);
  });

  it("returns the same board for unknown ids", () => {
    const board = sample();
    expect(moveCard(board, "missing", "ready", 0)).toBe(board);
    expect(moveCard(board, "a", "missing", 0)).toBe(board);
  });
});

describe("placeCard", () => {
  const ids = (board: Board, column: number) => board.columns[column].cards.map((item) => item.id);

  it("takes the slot of the card it is over within the same column", () => {
    const down = placeCard(sample(), "a", "b", false);
    expect(down?.toIndex).toBe(1);
    expect(ids(down!.board, 0)).toEqual(["b", "a", "c"]);

    const up = placeCard(sample(), "c", "a", true);
    expect(up?.toIndex).toBe(0);
    expect(ids(up!.board, 0)).toEqual(["c", "a", "b"]);
  });

  it("moves to the end when dropped on its own column", () => {
    const placed = placeCard(sample(), "a", "backlog", false);
    expect(placed).toMatchObject({ toColumnId: "backlog", toIndex: 2 });
    expect(ids(placed!.board, 0)).toEqual(["b", "c", "a"]);
  });

  it("does nothing when the card would not move", () => {
    expect(placeCard(sample(), "c", "backlog", false)).toBeNull();
    expect(placeCard(sample(), "a", "a", false)).toBeNull();
    expect(placeCard(sample(), "missing", "ready", false)).toBeNull();
    expect(placeCard(sample(), "a", "missing", false)).toBeNull();
  });

  it("goes before or after a card in another column depending on the drop position", () => {
    const before = placeCard(sample(), "a", "d", false);
    expect(before).toMatchObject({ toColumnId: "ready", toIndex: 0 });
    expect(ids(before!.board, 1)).toEqual(["a", "d"]);

    const after = placeCard(sample(), "a", "d", true);
    expect(after).toMatchObject({ toColumnId: "ready", toIndex: 1 });
    expect(ids(after!.board, 1)).toEqual(["d", "a"]);
  });

  it("appends when dropped on another column", () => {
    const placed = placeCard(sample(), "a", "review", false);
    expect(placed).toMatchObject({ toColumnId: "review", toIndex: 1 });
    expect(ids(placed!.board, 3)).toEqual(["e", "a"]);
    expect(ids(placed!.board, 0)).toEqual(["b", "c"]);
  });
});
