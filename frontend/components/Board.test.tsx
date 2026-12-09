import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { deleteCard, moveCard, renameColumn, updateCard, type Board } from "@/lib/board";
import { admin, alex, card, mockFetch, renderAs, router, seedBoard, type Reply, type Request } from "@/test/utils";
import { Board as BoardView } from "./Board";

// A fake API holding one board. `failNext` makes the next request of that method
// fail; each method listed in `hold` makes one request of that method wait in
// `held` until released.
function installServer(initial: Board = seedBoard()) {
  const server = {
    state: initial,
    failNext: new Set<string>(),
    held: [] as (() => void)[],
    hold: [] as string[],
    comments: [] as { id: string; body: string; user_id: string; author: string; created_at: string }[],
    requests: [] as Request[],
  };

  function apply({ method, url, body }: Request): Reply {
    const data = body as Record<string, string & number>;
    const [, , kind, id, action] = url.split("/");
    if (method === "GET" && kind === "boards") return { body: server.state };
    if (method === "GET" && action === "comments") return { body: server.comments };
    if (method === "POST" && action === "comments") {
      server.comments.push({ id: `c${server.comments.length}`, body: data.body, user_id: admin.id, author: admin.display_name, created_at: "2026-12-01T10:00:00Z" });
      return { status: 201, body: server.comments };
    }
    if (method === "DELETE" && kind === "comments") {
      server.comments = server.comments.filter((comment) => comment.id !== id);
      return { body: server.comments };
    }
    if (kind === "users") return { body: [admin, alex, { id: "user-sam", username: "sam", display_name: "Sam Ray" }] };
    if (kind === "boards" && action === "members") {
      if (method === "POST") {
        server.state = {
          ...server.state,
          members: [...server.state.members, { id: "user-sam", username: "sam", display_name: "Sam Ray", role: "member" }],
        };
      } else {
        server.state = { ...server.state, members: server.state.members.filter((member) => member.id !== url.split("/").pop()) };
      }
      return { body: server.state };
    }
    if (kind === "boards" && action === "columns") {
      server.state = { ...server.state, columns: [...server.state.columns, { id: "col-new", name: data.name, cards: [] }] };
      return { status: 201, body: server.state };
    }
    if (kind === "boards" && method === "PATCH") server.state = { ...server.state, ...data };
    if (kind === "boards" && method === "DELETE") return { status: 204 };
    if (kind === "columns" && method === "PATCH") server.state = renameColumn(server.state, id, data.name);
    if (kind === "columns" && method === "DELETE") {
      server.state = { ...server.state, columns: server.state.columns.filter((column) => column.id !== id) };
    }
    if (kind === "columns" && action === "move") {
      const columns = server.state.columns.filter((column) => column.id !== id);
      columns.splice(data.index, 0, server.state.columns.find((column) => column.id === id)!);
      server.state = { ...server.state, columns };
    }
    if (kind === "columns" && action === "cards") {
      server.state = {
        ...server.state,
        columns: server.state.columns.map((column) =>
          column.id === id ? { ...column, cards: [...column.cards, card("card-new", { title: data.title })] } : column,
        ),
      };
      return { status: 201, body: server.state };
    }
    if (kind === "cards" && method === "DELETE") server.state = deleteCard(server.state, id);
    if (kind === "cards" && method === "PATCH") server.state = updateCard(server.state, id, data);
    if (kind === "cards" && action === "move") server.state = moveCard(server.state, id, data.column_id, data.index);
    return { body: server.state };
  }

  server.requests = mockFetch(async (request) => {
    const holdIndex = server.hold.indexOf(request.method);
    if (holdIndex !== -1) {
      server.hold.splice(holdIndex, 1);
      await new Promise<void>((resolve) => server.held.push(resolve));
    }
    if (server.failNext.delete(request.method)) return { status: 500, body: { detail: "boom" } };
    return apply(request);
  });
  return server;
}

function sent(server: ReturnType<typeof installServer>, method: string) {
  return server.requests.filter((request) => request.method === method);
}

function renderBoard() {
  return renderAs(admin, <BoardView boardId="board-launch" />);
}

describe("Board", () => {
  let server: ReturnType<typeof installServer>;

  beforeEach(() => {
    server = installServer();
  });

  it("opens with the saved board", async () => {
    renderBoard();
    expect(await screen.findByText("Draft launch brief")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Board name" })).toHaveValue("Product Launch");
    expect(screen.getByText("Ship the spring release.")).toBeInTheDocument();
    expect(screen.getAllByRole("textbox", { name: /^Column / })).toHaveLength(5);
    expect(screen.getByText("4 cards")).toBeInTheDocument();
    expect(server.requests[0]).toMatchObject({ method: "GET", url: "/api/boards/board-launch" });
  });

  it("shows card metadata", async () => {
    renderBoard();
    const brief = await screen.findByTestId("card-card-brief");
    expect(within(brief).getByText("high")).toBeInTheDocument();
    expect(within(brief).getByText("Jan 1")).toHaveAttribute("title", "Overdue");
    expect(within(brief).getByText("Assigned to Default Admin")).toBeInTheDocument();
    expect(within(screen.getByTestId("card-card-dnd")).getByTitle("Comments")).toHaveTextContent("2");
  });

  it("shows a read-only title for members", async () => {
    server.state = { ...seedBoard(), role: "member" };
    renderBoard();
    expect(await screen.findByRole("heading", { name: "Product Launch" })).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Board name" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Board options" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Members" })).toBeInTheDocument();
  });

  it("explains a missing board", async () => {
    mockFetch(() => ({ status: 404, body: { detail: "Board not found" } }));
    renderBoard();
    expect(await screen.findByRole("alert")).toHaveTextContent("does not exist or is not shared with you");
    expect(screen.getByRole("link", { name: "Back to boards" })).toHaveAttribute("href", "/");
  });

  it("shows an error when the board cannot load and recovers on retry", async () => {
    const user = userEvent.setup();
    server.failNext.add("GET");
    renderBoard();
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load the board.");
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Draft launch brief")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("renames the board", async () => {
    const user = userEvent.setup();
    renderBoard();
    const name = await screen.findByRole("textbox", { name: "Board name" });
    await user.clear(name);
    await user.type(name, "Spring Launch{Enter}");
    await waitFor(() => expect(sent(server, "PATCH")).toHaveLength(1));
    expect(sent(server, "PATCH")[0]).toMatchObject({ url: "/api/boards/board-launch", body: { name: "Spring Launch" } });
    expect(name).toHaveValue("Spring Launch");
  });

  it("renames a column and ignores a blank name", async () => {
    const user = userEvent.setup();
    renderBoard();
    const backlog = await screen.findByTestId("column-col-backlog");
    const input = within(backlog).getByRole("textbox", { name: "Column Backlog" });

    await user.clear(input);
    await user.type(input, "Icebox{Enter}");
    expect(within(backlog).getByRole("textbox", { name: "Column Icebox" })).toHaveValue("Icebox");
    await waitFor(() => expect(sent(server, "PATCH")[0]).toMatchObject({ url: "/api/columns/col-backlog" }));

    const renamed = within(backlog).getByRole("textbox", { name: "Column Icebox" });
    await user.clear(renamed);
    await user.keyboard("{Enter}");
    expect(within(backlog).getByRole("textbox", { name: "Column Icebox" })).toHaveValue("Icebox");
    expect(sent(server, "PATCH")).toHaveLength(1);
  });

  it("reverts the column name when the rename fails", async () => {
    const user = userEvent.setup();
    server.failNext.add("PATCH");
    renderBoard();
    const input = await screen.findByRole("textbox", { name: "Column Backlog" });
    await user.clear(input);
    await user.type(input, "Icebox{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent("could not be saved");
    expect(screen.getByRole("textbox", { name: "Column Backlog" })).toHaveValue("Backlog");
  });

  it("adds a card from the column footer", async () => {
    const user = userEvent.setup();
    renderBoard();
    const ready = await screen.findByTestId("column-col-ready");
    await user.click(within(ready).getByRole("button", { name: "Add a card to Ready" }));
    await user.type(within(ready).getByRole("textbox", { name: "New card in Ready" }), "Ship checklist{Enter}");
    expect(await within(ready).findByText("Ship checklist")).toBeInTheDocument();
    expect(sent(server, "POST")[0]).toMatchObject({ url: "/api/columns/col-ready/cards", body: { title: "Ship checklist" } });
    // The form stays open and empty for the next card.
    expect(within(ready).getByRole("textbox", { name: "New card in Ready" })).toHaveValue("");
    await user.click(within(ready).getByRole("button", { name: "Cancel" }));
    expect(within(ready).queryByRole("textbox", { name: "New card in Ready" })).not.toBeInTheDocument();
  });

  it("keeps the new card text when adding fails", async () => {
    const user = userEvent.setup();
    renderBoard();
    const ready = await screen.findByTestId("column-col-ready");
    server.failNext.add("POST");
    await user.click(within(ready).getByRole("button", { name: "Add a card to Ready" }));
    await user.type(within(ready).getByRole("textbox", { name: "New card in Ready" }), "Ship checklist");
    await user.click(within(ready).getByRole("button", { name: "Add card" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("could not be saved");
    expect(within(ready).getByRole("textbox", { name: "New card in Ready" })).toHaveValue("Ship checklist");
  });

  it("deletes a card and restores it when the delete fails", async () => {
    const user = userEvent.setup();
    renderBoard();
    await screen.findByText("Draft launch brief");
    await user.click(screen.getByRole("button", { name: "Delete Collect competitor notes" }));
    expect(screen.queryByText("Collect competitor notes")).not.toBeInTheDocument();

    server.failNext.add("DELETE");
    await user.click(screen.getByRole("button", { name: "Delete Draft launch brief" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("could not be saved");
    expect(await screen.findByText("Draft launch brief")).toBeInTheDocument();
  });

  it("sends changes one at a time and ignores stale snapshots", async () => {
    const user = userEvent.setup();
    renderBoard();
    await screen.findByText("Draft launch brief");
    server.hold.push("DELETE", "DELETE");

    await user.click(screen.getByRole("button", { name: "Delete Draft launch brief" }));
    await user.click(screen.getByRole("button", { name: "Delete Collect competitor notes" }));

    await waitFor(() => expect(sent(server, "DELETE")).toHaveLength(1));
    expect(screen.queryByText("Collect competitor notes")).not.toBeInTheDocument();

    // The first response still contains the second card; it must not reappear.
    server.held.shift()?.();
    await waitFor(() => expect(sent(server, "DELETE")).toHaveLength(2));
    await waitFor(() => expect(server.held).toHaveLength(1));
    expect(screen.queryByText("Collect competitor notes")).not.toBeInTheDocument();

    server.held.shift()?.();
    await waitFor(() => expect(server.state.columns[0].cards).toHaveLength(0));
    expect(screen.queryByText("Draft launch brief")).not.toBeInTheDocument();
  });

  it("edits a card in the dialog and sends only changed fields", async () => {
    const user = userEvent.setup();
    renderBoard();
    await user.click(await screen.findByText("Collect competitor notes"));
    const dialog = screen.getByRole("dialog", { name: "Edit card" });
    expect(within(dialog).getByText("Backlog")).toBeInTheDocument();

    const title = within(dialog).getByRole("textbox", { name: "Title" });
    await user.clear(title);
    await user.type(title, "Competitor notes");
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Priority" }), "urgent");
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Assignee" }), "Alex Kim");
    await user.type(within(dialog).getByLabelText("Due date"), "2027-03-04");
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    const notes = screen.getByTestId("card-card-notes");
    expect(within(notes).getByText("Competitor notes")).toBeInTheDocument();
    expect(within(notes).getByText("urgent")).toBeInTheDocument();
    expect(within(notes).getByText("Mar 4")).toBeInTheDocument();
    await waitFor(() => expect(sent(server, "PATCH")).toHaveLength(1));
    expect(sent(server, "PATCH")[0]).toEqual({
      method: "PATCH",
      url: "/api/cards/card-notes",
      body: { title: "Competitor notes", priority: "urgent", due_date: "2027-03-04", assignee_id: alex.id },
    });
  });

  it("closes the dialog without saving when nothing changed", async () => {
    const user = userEvent.setup();
    renderBoard();
    await user.click(await screen.findByText("Draft launch brief"));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(sent(server, "PATCH")).toHaveLength(0);

    await user.click(screen.getByText("Draft launch brief"));
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("clears a due date and assignee", async () => {
    const user = userEvent.setup();
    renderBoard();
    await user.click(await screen.findByText("Draft launch brief"));
    await user.clear(screen.getByLabelText("Due date"));
    await user.selectOptions(screen.getByRole("combobox", { name: "Assignee" }), "Unassigned");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(sent(server, "PATCH")[0]?.body).toEqual({ due_date: null, assignee_id: null }));
  });

  it("opens a card with Enter", async () => {
    const user = userEvent.setup();
    renderBoard();
    const brief = await screen.findByTestId("card-card-brief");
    brief.focus();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("dialog", { name: "Edit card" })).toBeInTheDocument();
  });

  it("deletes a card from the dialog", async () => {
    const user = userEvent.setup();
    renderBoard();
    await user.click(await screen.findByText("Draft launch brief"));
    await user.click(screen.getByRole("button", { name: "Delete card" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByText("Draft launch brief")).not.toBeInTheDocument();
    await waitFor(() => expect(sent(server, "DELETE")[0]).toMatchObject({ url: "/api/cards/card-brief" }));
  });

  it("adds and deletes comments and updates the count", async () => {
    const user = userEvent.setup();
    renderBoard();
    await user.click(await screen.findByText("Draft launch brief"));
    const dialog = screen.getByRole("dialog");
    expect(await within(dialog).findByText("(0)")).toBeInTheDocument();

    await user.type(within(dialog).getByRole("textbox", { name: "New comment" }), "Looks good");
    await user.click(within(dialog).getByRole("button", { name: "Comment" }));
    expect(await within(dialog).findByText("Looks good")).toBeInTheDocument();
    expect(within(dialog).getByRole("textbox", { name: "New comment" })).toHaveValue("");
    expect(within(screen.getByTestId("card-card-brief")).getByTitle("Comments")).toHaveTextContent("1");

    await user.click(within(dialog).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(within(dialog).queryByText("Looks good")).not.toBeInTheDocument());
    expect(within(screen.getByTestId("card-card-brief")).queryByTitle("Comments")).not.toBeInTheDocument();
  });

  it("shows a comment error", async () => {
    const user = userEvent.setup();
    renderBoard();
    await user.click(await screen.findByText("Draft launch brief"));
    await screen.findByText("(0)");
    server.failNext.add("POST");
    await user.type(screen.getByRole("textbox", { name: "New comment" }), "Hello");
    await user.click(screen.getByRole("button", { name: "Comment" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("boom");
    expect(screen.getByRole("textbox", { name: "New comment" })).toHaveValue("Hello");
  });

  it("filters cards and pauses dragging", async () => {
    const user = userEvent.setup();
    renderBoard();
    await screen.findByText("Draft launch brief");

    await user.type(screen.getByPlaceholderText("Search cards"), "drag");
    expect(screen.getByText("Build drag and drop")).toBeInTheDocument();
    expect(screen.queryByText("Draft launch brief")).not.toBeInTheDocument();
    expect(screen.getByText(/1 of 4 cards/)).toBeInTheDocument();
    expect(screen.getByTestId("card-card-dnd")).toHaveAttribute("aria-disabled", "true");
    expect(within(screen.getByTestId("column-col-backlog")).getByText("No matching cards")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getByText("Draft launch brief")).toBeInTheDocument();

    await user.selectOptions(screen.getByRole("combobox", { name: "Filter by priority" }), "low");
    expect(screen.getByText("Collect competitor notes")).toBeInTheDocument();
    expect(screen.queryByText("Draft launch brief")).not.toBeInTheDocument();
    await user.selectOptions(screen.getByRole("combobox", { name: "Filter by priority" }), "");

    await user.selectOptions(screen.getByRole("combobox", { name: "Filter by assignee" }), "Alex Kim");
    expect(screen.getByText("Design board layout")).toBeInTheDocument();
    expect(screen.queryByText("Draft launch brief")).not.toBeInTheDocument();
    await user.selectOptions(screen.getByRole("combobox", { name: "Filter by assignee" }), "Unassigned");
    expect(screen.getByText("Collect competitor notes")).toBeInTheDocument();
    expect(screen.queryByText("Design board layout")).not.toBeInTheDocument();
  });

  it("adds a column", async () => {
    const user = userEvent.setup();
    renderBoard();
    await screen.findByText("Draft launch brief");
    await user.click(screen.getByRole("button", { name: "Add column" }));
    await user.type(screen.getByRole("textbox", { name: "New column name" }), "Blocked{Enter}");
    expect(await screen.findByRole("textbox", { name: "Column Blocked" })).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "New column name" })).not.toBeInTheDocument();
  });

  it("moves a column with its menu", async () => {
    const user = userEvent.setup();
    renderBoard();
    await screen.findByText("Draft launch brief");
    await user.click(screen.getByRole("button", { name: "Backlog options" }));
    expect(screen.getByRole("menuitem", { name: "Move left" })).toBeDisabled();
    await user.click(screen.getByRole("menuitem", { name: "Move right" }));
    await waitFor(() =>
      expect(screen.getAllByRole("textbox", { name: /^Column / }).map((input) => (input as HTMLInputElement).value)).toEqual([
        "Ready",
        "Backlog",
        "In Progress",
        "Review",
        "Done",
      ]),
    );
    expect(sent(server, "POST")[0]).toMatchObject({ url: "/api/columns/col-backlog/move", body: { index: 1 } });
  });

  it("deletes a column after confirming", async () => {
    const user = userEvent.setup();
    renderBoard();
    await screen.findByText("Draft launch brief");
    await user.click(screen.getByRole("button", { name: "Backlog options" }));
    await user.click(screen.getByRole("menuitem", { name: "Delete column" }));
    const dialog = screen.getByRole("dialog", { name: "Delete column" });
    expect(dialog).toHaveTextContent('Delete "Backlog" and its 2 cards?');
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(sent(server, "DELETE")).toHaveLength(0);

    await user.click(screen.getByRole("button", { name: "Review options" }));
    await user.click(screen.getByRole("menuitem", { name: "Delete column" }));
    expect(screen.getByRole("dialog")).toHaveTextContent('Delete the empty column "Review"?');
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete column" }));
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "Column Review" })).not.toBeInTheDocument());
  });

  it("deletes the board and returns to the list", async () => {
    const user = userEvent.setup();
    renderBoard();
    await screen.findByText("Draft launch brief");
    await user.click(screen.getByRole("button", { name: "Board options" }));
    await user.click(screen.getByRole("menuitem", { name: "Delete board" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete board" }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/"));
    expect(sent(server, "DELETE")[0]).toMatchObject({ url: "/api/boards/board-launch" });
  });

  it("shows why deleting the board failed", async () => {
    const user = userEvent.setup();
    renderBoard();
    await screen.findByText("Draft launch brief");
    server.failNext.add("DELETE");
    await user.click(screen.getByRole("button", { name: "Board options" }));
    await user.click(screen.getByRole("menuitem", { name: "Delete board" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete board" }));
    expect(await within(screen.getByRole("dialog")).findByRole("alert")).toHaveTextContent("boom");
    expect(router.push).not.toHaveBeenCalled();
  });

  it("manages members", async () => {
    const user = userEvent.setup();
    renderBoard();
    await screen.findByText("Draft launch brief");
    await user.click(screen.getByRole("button", { name: "Share" }));
    const dialog = screen.getByRole("dialog", { name: "Board members" });
    expect(within(dialog).getByText("(you)")).toBeInTheDocument();
    const select = within(dialog).getByRole("combobox", { name: "Person to add" });
    await within(dialog).findByRole("option", { name: "Sam Ray (@sam)" });
    // People already on the board are not offered.
    expect(within(dialog).queryByRole("option", { name: /Alex Kim/ })).not.toBeInTheDocument();

    await user.selectOptions(select, "sam");
    await user.click(within(dialog).getByRole("button", { name: "Add" }));
    expect(await within(dialog).findByText("Sam Ray")).toBeInTheDocument();
    expect(sent(server, "POST")[0]).toMatchObject({ url: "/api/boards/board-launch/members", body: { username: "sam" } });

    await user.click(within(dialog).getByRole("button", { name: "Remove Alex Kim" }));
    await waitFor(() => expect(within(dialog).queryByText("Alex Kim")).not.toBeInTheDocument());
    expect(sent(server, "DELETE")[0]).toMatchObject({ url: `/api/boards/board-launch/members/${alex.id}` });
  });

  it("lets a member leave the board", async () => {
    const user = userEvent.setup();
    server.state = { ...seedBoard(), role: "member" };
    renderAs(alex, <BoardView boardId="board-launch" />);
    await screen.findByText("Draft launch brief");
    await user.click(screen.getByRole("button", { name: "Members" }));
    expect(screen.queryByRole("combobox", { name: "Person to add" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Remove/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Leave board" }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/"));
    expect(sent(server, "DELETE")[0]).toMatchObject({ url: `/api/boards/board-launch/members/${alex.id}` });
  });

  it("exposes cards as keyboard-draggable", async () => {
    renderBoard();
    const brief = await screen.findByTestId("card-card-brief");
    expect(brief).toHaveAttribute("tabindex", "0");
    expect(brief).toHaveAttribute("aria-roledescription", "sortable");
  });
});
