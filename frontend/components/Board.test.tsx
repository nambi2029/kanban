import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addCard, deleteCard, renameColumn, type Board } from "@/lib/board";
import { Board as BoardView } from "./Board";

const seed: Board = {
  columns: [
    {
      id: "col-backlog",
      name: "Backlog",
      cards: [
        { id: "card-brief", title: "Draft launch brief", details: "Outline the story." },
        { id: "card-notes", title: "Collect competitor notes", details: "Capture differences." },
      ],
    },
    {
      id: "col-ready",
      name: "Ready",
      cards: [{ id: "card-layout", title: "Design board layout", details: "" }],
    },
    {
      id: "col-progress",
      name: "In Progress",
      cards: [{ id: "card-dnd", title: "Build drag and drop", details: "" }],
    },
    { id: "col-review", name: "Review", cards: [] },
    { id: "col-done", name: "Done", cards: [] },
  ],
};

function reply(body: unknown, ok = true) {
  return { ok, json: async () => body } as Response;
}

// A fake API. `failNext` makes the next request of that method fail;
// each method listed in `hold` makes one request of that method wait in `held` until released.
function installServer() {
  const server = {
    state: structuredClone(seed),
    failNext: new Set<string>(),
    held: [] as (() => void)[],
    hold: [] as string[],
  };

  function apply(url: string, method: string, init?: RequestInit) {
    if (method === "PATCH") {
      const body = JSON.parse(String(init?.body)) as { name: string };
      server.state = renameColumn(server.state, url.split("/").pop() ?? "", body.name);
    } else if (method === "POST" && url.endsWith("/cards")) {
      const parts = url.split("/");
      const body = JSON.parse(String(init?.body)) as { title: string; details: string };
      server.state = addCard(server.state, parts[parts.length - 2] ?? "", {
        id: "card-new",
        title: body.title,
        details: body.details,
      });
    } else if (method === "DELETE") {
      server.state = deleteCard(server.state, url.split("/").pop() ?? "");
    }
  }

  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method ?? "GET").toUpperCase();
      const holdIndex = server.hold.indexOf(method);
      if (holdIndex !== -1) {
        server.hold.splice(holdIndex, 1);
        await new Promise<void>((resolve) => server.held.push(resolve));
      }
      if (server.failNext.delete(method)) return reply({ detail: "boom" }, false);
      apply(url, method, init);
      return reply(structuredClone(server.state));
    }),
  );
  return server;
}

function calls(method: string) {
  return vi
    .mocked(fetch)
    .mock.calls.filter(([, init]) => (init?.method ?? "GET").toUpperCase() === method);
}

describe("Board", () => {
  let server: ReturnType<typeof installServer>;

  beforeEach(() => {
    server = installServer();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("opens with the saved board", async () => {
    render(<BoardView />);

    expect(screen.getByRole("heading", { name: "Product board" })).toBeInTheDocument();
    expect(await screen.findByText("Draft launch brief")).toBeInTheDocument();
    expect(screen.getByText("Build drag and drop")).toBeInTheDocument();
    expect(screen.getAllByRole("textbox", { name: /Column / })).toHaveLength(5);
    expect(screen.getByRole("combobox", { name: "Column" })).toHaveValue("col-backlog");
  });

  it("shows an error when the board cannot load and recovers on retry", async () => {
    const user = userEvent.setup();
    server.failNext.add("GET");
    render(<BoardView />);

    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load the board.");
    expect(screen.queryByRole("button", { name: "Add card" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Draft launch brief")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows an error when fetch itself rejects", async () => {
    vi.mocked(fetch).mockRejectedValueOnce(new TypeError("Failed to fetch"));
    render(<BoardView />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load the board.");
  });

  it("renames a column and restores a blank name", async () => {
    const user = userEvent.setup();
    render(<BoardView />);
    const backlog = await screen.findByTestId("column-col-backlog");
    const input = within(backlog).getByRole("textbox", { name: "Column Backlog" });

    await user.clear(input);
    await user.type(input, "Icebox");
    await user.keyboard("{Enter}");

    expect(within(backlog).getByRole("textbox", { name: "Column Icebox" })).toHaveValue("Icebox");
    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        "/api/columns/col-backlog",
        expect.objectContaining({ method: "PATCH" }),
      );
    });

    const renamed = within(backlog).getByRole("textbox", { name: "Column Icebox" });
    await user.clear(renamed);
    await user.keyboard("{Enter}");

    expect(within(backlog).getByRole("textbox", { name: "Column Icebox" })).toHaveValue("Icebox");
  });

  it("does not send a rename when the name is unchanged", async () => {
    const user = userEvent.setup();
    render(<BoardView />);
    const input = await screen.findByRole("textbox", { name: "Column Backlog" });

    await user.click(input);
    await user.tab();
    await user.click(input);
    await user.keyboard("{Enter}");

    expect(calls("PATCH")).toHaveLength(0);
  });

  it("reverts the column name when the rename fails", async () => {
    const user = userEvent.setup();
    server.failNext.add("PATCH");
    render(<BoardView />);
    const input = await screen.findByRole("textbox", { name: "Column Backlog" });

    await user.clear(input);
    await user.type(input, "Icebox{Enter}");

    expect(await screen.findByRole("alert")).toHaveTextContent("could not be saved");
    expect(screen.getByRole("textbox", { name: "Column Backlog" })).toHaveValue("Backlog");
  });

  it("adds a card to the chosen column and deletes a card", async () => {
    const user = userEvent.setup();
    render(<BoardView />);
    const ready = await screen.findByTestId("column-col-ready");

    await user.selectOptions(screen.getByRole("combobox", { name: "Column" }), "col-ready");
    await user.type(screen.getByRole("textbox", { name: "Title" }), "Ship checklist");
    await user.type(screen.getByRole("textbox", { name: "Details" }), "Write the release notes");
    await user.click(screen.getByRole("button", { name: "Add card" }));

    expect(await within(ready).findByText("Ship checklist")).toBeInTheDocument();
    expect(within(ready).getByText("Write the release notes")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Title" })).toHaveValue("");

    await user.click(screen.getByRole("button", { name: "Delete Collect competitor notes" }));
    expect(screen.queryByText("Collect competitor notes")).not.toBeInTheDocument();
  });

  it("keeps the form filled when adding a card fails", async () => {
    const user = userEvent.setup();
    render(<BoardView />);
    await screen.findByText("Draft launch brief");
    server.failNext.add("POST");

    await user.type(screen.getByRole("textbox", { name: "Title" }), "Ship checklist");
    await user.click(screen.getByRole("button", { name: "Add card" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("could not be saved");
    expect(screen.getByRole("textbox", { name: "Title" })).toHaveValue("Ship checklist");
    expect(screen.queryByText("Ship checklist", { selector: "h3" })).not.toBeInTheDocument();
  });

  it("restores a card when the delete fails", async () => {
    const user = userEvent.setup();
    render(<BoardView />);
    await screen.findByText("Draft launch brief");
    server.failNext.add("DELETE");

    await user.click(screen.getByRole("button", { name: "Delete Draft launch brief" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("could not be saved");
    expect(await screen.findByText("Draft launch brief")).toBeInTheDocument();
  });

  it("sends changes one at a time and ignores stale snapshots", async () => {
    const user = userEvent.setup();
    render(<BoardView />);
    await screen.findByText("Draft launch brief");
    server.hold.push("DELETE", "DELETE");

    await user.click(screen.getByRole("button", { name: "Delete Draft launch brief" }));
    await user.click(screen.getByRole("button", { name: "Delete Collect competitor notes" }));

    // The second delete is queued until the first one finishes.
    await waitFor(() => expect(calls("DELETE")).toHaveLength(1));
    expect(screen.queryByText("Draft launch brief")).not.toBeInTheDocument();
    expect(screen.queryByText("Collect competitor notes")).not.toBeInTheDocument();

    // The first response still contains the second card; it must not reappear.
    server.held.shift()?.();
    await waitFor(() => expect(calls("DELETE")).toHaveLength(2));
    await waitFor(() => expect(server.held).toHaveLength(1));
    expect(screen.queryByText("Collect competitor notes")).not.toBeInTheDocument();

    server.held.shift()?.();
    await waitFor(() => expect(server.state.columns[0].cards).toHaveLength(0));
    expect(screen.queryByText("Draft launch brief")).not.toBeInTheDocument();
  });

  it("exposes cards as keyboard-draggable", async () => {
    render(<BoardView />);
    const card = await screen.findByTestId("card-card-brief");
    expect(card).toHaveAttribute("tabindex", "0");
    expect(card).toHaveAttribute("aria-roledescription", "sortable");
    expect(card).toHaveAttribute("aria-describedby");
  });
});
