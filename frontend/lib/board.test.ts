import { describe, expect, it } from "vitest";
import { card, seedBoard } from "@/test/utils";
import {
  deleteCard,
  dueState,
  filterBoard,
  formatDue,
  initials,
  isFiltering,
  matchesFilter,
  moveCard,
  NO_FILTER,
  placeCard,
  renameColumn,
  today,
  updateCard,
  type Board,
} from "./board";

const board: Board = {
  ...seedBoard(),
  columns: [
    { id: "a", name: "A", cards: [card("1"), card("2"), card("3")] },
    { id: "b", name: "B", cards: [card("4")] },
    { id: "c", name: "C", cards: [] },
  ],
};

function ids(next: Board) {
  return Object.fromEntries(next.columns.map((column) => [column.id, column.cards.map((item) => item.id)]));
}

describe("renameColumn", () => {
  it("renames only the target column and trims", () => {
    const next = renameColumn(board, "b", "  Doing ");
    expect(next.columns.map((column) => column.name)).toEqual(["A", "Doing", "C"]);
    expect(next.name).toBe(board.name);
  });

  it("ignores blank, unchanged, and unknown columns", () => {
    expect(renameColumn(board, "b", "   ")).toBe(board);
    expect(renameColumn(board, "b", "B")).toBe(board);
    expect(renameColumn(board, "zzz", "X")).toBe(board);
  });
});

describe("deleteCard", () => {
  it("removes the card wherever it is", () => {
    expect(ids(deleteCard(board, "2"))).toEqual({ a: ["1", "3"], b: ["4"], c: [] });
  });
});

describe("updateCard", () => {
  it("merges changes into the card", () => {
    const next = updateCard(board, "4", { title: "Four", priority: "urgent", due_date: "2027-01-01" });
    expect(next.columns[1].cards[0]).toMatchObject({ id: "4", title: "Four", priority: "urgent", due_date: "2027-01-01" });
    expect(board.columns[1].cards[0].title).toBe("4");
  });
});

describe("moveCard", () => {
  it("moves across columns at an index", () => {
    expect(ids(moveCard(board, "1", "b", 0))).toEqual({ a: ["2", "3"], b: ["1", "4"], c: [] });
  });

  it("reorders within a column", () => {
    expect(ids(moveCard(board, "1", "a", 2))).toEqual({ a: ["2", "3", "1"], b: ["4"], c: [] });
  });

  it("clamps the index", () => {
    expect(ids(moveCard(board, "1", "c", 99))).toEqual({ a: ["2", "3"], b: ["4"], c: ["1"] });
    expect(ids(moveCard(board, "3", "b", -5))).toEqual({ a: ["1", "2"], b: ["3", "4"], c: [] });
  });

  it("returns the board for unknown ids", () => {
    expect(moveCard(board, "nope", "b", 0)).toBe(board);
    expect(moveCard(board, "1", "nope", 0)).toBe(board);
  });
});

describe("placeCard", () => {
  it("takes the slot of the card it is over within a column", () => {
    const placed = placeCard(board, "1", "3", false);
    expect(placed).toMatchObject({ toColumnId: "a", toIndex: 2 });
    expect(ids(placed!.board).a).toEqual(["2", "3", "1"]);
  });

  it("goes before or after a card in another column", () => {
    expect(placeCard(board, "1", "4", false)).toMatchObject({ toColumnId: "b", toIndex: 0 });
    expect(placeCard(board, "1", "4", true)).toMatchObject({ toColumnId: "b", toIndex: 1 });
  });

  it("appends when dropped on a column", () => {
    expect(placeCard(board, "1", "c", false)).toMatchObject({ toColumnId: "c", toIndex: 0 });
    expect(placeCard(board, "1", "a", false)).toMatchObject({ toColumnId: "a", toIndex: 2 });
  });

  it("returns null when nothing moves", () => {
    expect(placeCard(board, "1", "1", false)).toBeNull();
    expect(placeCard(board, "3", "a", false)).toBeNull();
    expect(placeCard(board, "nope", "a", false)).toBeNull();
    expect(placeCard(board, "1", "nope", false)).toBeNull();
  });
});

describe("filters", () => {
  const sample = card("x", { title: "Fix Login", details: "Cookie expiry", priority: "high", assignee_id: "u1" });

  it("knows when a filter is active", () => {
    expect(isFiltering(NO_FILTER)).toBe(false);
    expect(isFiltering({ ...NO_FILTER, text: "  " })).toBe(false);
    expect(isFiltering({ ...NO_FILTER, text: "a" })).toBe(true);
    expect(isFiltering({ ...NO_FILTER, priority: "low" })).toBe(true);
    expect(isFiltering({ ...NO_FILTER, assignee: "none" })).toBe(true);
  });

  it("matches text in the title or details, ignoring case", () => {
    expect(matchesFilter(sample, { ...NO_FILTER, text: "login" })).toBe(true);
    expect(matchesFilter(sample, { ...NO_FILTER, text: "COOKIE" })).toBe(true);
    expect(matchesFilter(sample, { ...NO_FILTER, text: "billing" })).toBe(false);
  });

  it("matches priority and assignee", () => {
    expect(matchesFilter(sample, { ...NO_FILTER, priority: "high" })).toBe(true);
    expect(matchesFilter(sample, { ...NO_FILTER, priority: "low" })).toBe(false);
    expect(matchesFilter(sample, { ...NO_FILTER, assignee: "u1" })).toBe(true);
    expect(matchesFilter(sample, { ...NO_FILTER, assignee: "u2" })).toBe(false);
    expect(matchesFilter(sample, { ...NO_FILTER, assignee: "none" })).toBe(false);
    expect(matchesFilter(card("y"), { ...NO_FILTER, assignee: "none" })).toBe(true);
  });

  it("filters every column and keeps the board when no filter is set", () => {
    expect(filterBoard(board, NO_FILTER)).toBe(board);
    const next = filterBoard(updateCard(board, "2", { priority: "urgent" }), { ...NO_FILTER, priority: "urgent" });
    expect(ids(next)).toEqual({ a: ["2"], b: [], c: [] });
  });
});

describe("dates", () => {
  it("classifies due dates against today", () => {
    expect(dueState("2026-01-01", "2026-01-02")).toBe("overdue");
    expect(dueState("2026-01-02", "2026-01-02")).toBe("today");
    expect(dueState("2026-01-03", "2026-01-02")).toBe("upcoming");
  });

  it("formats today as a calendar day", () => {
    expect(today()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(dueState(today())).toBe("today");
  });

  it("formats a due date without shifting time zones", () => {
    expect(formatDue("2027-01-15")).toBe("Jan 15");
  });
});

describe("initials", () => {
  it("uses the first and last word", () => {
    expect(initials("Default Admin")).toBe("DA");
    expect(initials("Mary Jo Lee")).toBe("ML");
    expect(initials("alex")).toBe("AL");
    expect(initials("  ")).toBe("?");
  });
});
