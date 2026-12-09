import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { BoardSummary, ManagedUser } from "@/lib/api";
import { admin, alex, mockFetch, renderAs, router, seedBoard } from "@/test/utils";
import { AccountSettings } from "./AccountSettings";
import { AppShell, useAuth } from "./AppShell";
import { BoardList } from "./BoardList";
import { LoginForm } from "./LoginForm";
import { UsersAdmin } from "./UsersAdmin";

describe("LoginForm", () => {
  it("signs in and goes to the boards", async () => {
    const user = userEvent.setup();
    const requests = mockFetch(({ url }) => (url === "/api/auth/me" ? { status: 401 } : { body: admin }));
    render(<LoginForm />);
    await user.type(screen.getByLabelText("Username"), " userid ");
    await user.type(screen.getByLabelText("Password"), "password");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/"));
    expect(requests.at(-1)).toEqual({
      method: "POST",
      url: "/api/auth/login",
      body: { username: "userid", password: "password" },
    });
  });

  it("shows a failed sign-in", async () => {
    const user = userEvent.setup();
    mockFetch(() => ({ status: 401, body: { detail: "Incorrect username or password" } }));
    render(<LoginForm />);
    await user.type(screen.getByLabelText("Username"), "userid");
    await user.type(screen.getByLabelText("Password"), "nope");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Incorrect username or password");
    expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("skips the form for a signed-in user", async () => {
    mockFetch(() => ({ body: admin }));
    render(<LoginForm />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/"));
  });
});

function Greeting() {
  const { user } = useAuth();
  return <p>Hello {user.display_name}</p>;
}

describe("AppShell", () => {
  it("loads the user and shows the navigation", async () => {
    mockFetch(() => ({ body: admin }));
    render(
      <AppShell>
        <Greeting />
      </AppShell>,
    );
    expect(await screen.findByText("Hello Default Admin")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Boards" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Users" })).toHaveAttribute("href", "/users");
    expect(screen.getByRole("link", { name: "Account" })).toBeInTheDocument();
  });

  it("hides user management from non-admins", async () => {
    mockFetch(() => ({ body: alex }));
    render(<AppShell>content</AppShell>);
    expect(await screen.findByText("content")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Users" })).not.toBeInTheDocument();
  });

  it("sends signed-out visitors to the login page", async () => {
    mockFetch(() => ({ status: 401, body: { detail: "Not signed in" } }));
    render(<AppShell>secret</AppShell>);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/login"));
    expect(screen.queryByText("secret")).not.toBeInTheDocument();
  });

  it("offers a retry when the server is down", async () => {
    const user = userEvent.setup();
    let down = true;
    mockFetch(() => (down ? { status: 502 } : { body: admin }));
    render(<AppShell>content</AppShell>);
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not reach the server.");
    down = false;
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("content")).toBeInTheDocument();
  });

  it("signs out", async () => {
    const user = userEvent.setup();
    const requests = mockFetch(({ url }) => (url === "/api/auth/logout" ? { status: 204 } : { body: admin }));
    render(<AppShell>content</AppShell>);
    await user.click(await screen.findByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/login"));
    expect(requests.at(-1)).toMatchObject({ method: "POST", url: "/api/auth/logout" });
  });
});

const summaries: BoardSummary[] = [
  { id: "b1", name: "Product Launch", description: "Spring", role: "owner", owner_name: "Default Admin", card_count: 6, member_count: 1 },
  { id: "b2", name: "Ops", description: "", role: "member", owner_name: "Alex Kim", card_count: 1, member_count: 2 },
];

describe("BoardList", () => {
  it("lists owned and shared boards", async () => {
    mockFetch(() => ({ body: summaries }));
    renderAs(admin, <BoardList />);
    expect(await screen.findByText("Product Launch")).toBeInTheDocument();
    expect(screen.getByText("Welcome back, Default Admin")).toBeInTheDocument();
    const mine = screen.getByRole("heading", { name: "My boards" }).parentElement!;
    expect(within(mine).getByTestId("board-b1")).toHaveAttribute("href", "/boards/b1");
    expect(within(mine).getByText("6 cards")).toBeInTheDocument();
    expect(within(mine).getByText("1 person")).toBeInTheDocument();
    const shared = screen.getByRole("heading", { name: "Shared with me" }).parentElement!;
    expect(within(shared).getByText("by Alex Kim")).toBeInTheDocument();
    expect(within(shared).getByText("No description")).toBeInTheDocument();
    expect(within(shared).getByText("1 card")).toBeInTheDocument();
  });

  it("shows an empty state", async () => {
    mockFetch(() => ({ body: [] }));
    renderAs(alex, <BoardList />);
    expect(await screen.findByText("No boards yet")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "My boards" })).not.toBeInTheDocument();
  });

  it("retries a failed load", async () => {
    const user = userEvent.setup();
    let down = true;
    mockFetch(() => (down ? { status: 500 } : { body: summaries }));
    renderAs(admin, <BoardList />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load your boards.");
    down = false;
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Product Launch")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("creates a board and opens it", async () => {
    const user = userEvent.setup();
    const requests = mockFetch(({ method }) => (method === "POST" ? { status: 201, body: { ...seedBoard(), id: "new" } } : { body: [] }));
    renderAs(admin, <BoardList />);
    await user.click(await screen.findByRole("button", { name: "New board" }));
    const dialog = screen.getByRole("dialog", { name: "New board" });
    await user.type(within(dialog).getByLabelText("Name"), "Roadmap");
    await user.type(within(dialog).getByLabelText("Description"), "Next quarter");
    await user.click(within(dialog).getByRole("button", { name: "Create board" }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/boards/new"));
    expect(requests.at(-1)).toEqual({ method: "POST", url: "/api/boards", body: { name: "Roadmap", description: "Next quarter" } });
  });

  it("shows why a board could not be created", async () => {
    const user = userEvent.setup();
    mockFetch(({ method }) => (method === "POST" ? { status: 422, body: { detail: [{ msg: "Too long" }] } } : { body: [] }));
    renderAs(admin, <BoardList />);
    await user.click(await screen.findByRole("button", { name: "Create your first board" }));
    await user.type(screen.getByLabelText("Name"), "x");
    await user.click(screen.getByRole("button", { name: "Create board" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Too long");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

const managed: ManagedUser[] = [
  { ...alex, created_at: "2026-12-02T12:00:00+00:00", board_count: 1 },
  { ...admin, created_at: "2026-12-01T12:00:00+00:00", board_count: 2 },
];

describe("UsersAdmin", () => {
  it("refuses non-admins", () => {
    mockFetch(() => ({ body: [] }));
    renderAs(alex, <UsersAdmin />);
    expect(screen.getByRole("alert")).toHaveTextContent("Only admins can manage users.");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("lists users with roles", async () => {
    mockFetch(() => ({ body: managed }));
    renderAs(admin, <UsersAdmin />);
    const row = await screen.findByTestId("user-userid");
    expect(row).toHaveTextContent("Default Admin (you)");
    expect(row).toHaveTextContent("Admin");
    expect(row).toHaveTextContent("Dec 1, 2026");
    expect(screen.getByTestId("user-alex")).toHaveTextContent("Member");
  });

  it("protects the signed-in admin from self-demotion and deletion", async () => {
    const user = userEvent.setup();
    mockFetch(() => ({ body: managed }));
    renderAs(admin, <UsersAdmin />);
    await user.click(await screen.findByRole("button", { name: "Actions for userid" }));
    expect(screen.getByRole("menuitem", { name: "Remove admin" })).toBeDisabled();
    expect(screen.getByRole("menuitem", { name: "Delete user" })).toBeDisabled();
  });

  it("adds a user", async () => {
    const user = userEvent.setup();
    const requests = mockFetch(({ method }) => (method === "POST" ? { status: 201, body: alex } : { body: managed }));
    renderAs(admin, <UsersAdmin />);
    await user.click(await screen.findByRole("button", { name: "Add user" }));
    const dialog = screen.getByRole("dialog", { name: "Add user" });
    await user.type(within(dialog).getByLabelText("Username"), "sam");
    await user.type(within(dialog).getByLabelText("Display name"), "Sam Ray");
    await user.type(within(dialog).getByLabelText("Password"), "secret-pass");
    await user.click(within(dialog).getByLabelText("Administrator"));
    await user.click(within(dialog).getByRole("button", { name: "Create user" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(requests.find((request) => request.method === "POST")).toEqual({
      method: "POST",
      url: "/api/users",
      body: { username: "sam", display_name: "Sam Ray", password: "secret-pass", is_admin: true },
    });
  });

  it("shows a duplicate username", async () => {
    const user = userEvent.setup();
    mockFetch(({ method }) => (method === "POST" ? { status: 409, body: { detail: "That username is taken" } } : { body: managed }));
    renderAs(admin, <UsersAdmin />);
    await user.click(await screen.findByRole("button", { name: "Add user" }));
    await user.type(screen.getByLabelText("Username"), "alex");
    await user.type(screen.getByLabelText("Display name"), "Alex");
    await user.type(screen.getByLabelText("Password"), "secret-pass");
    await user.click(screen.getByRole("button", { name: "Create user" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That username is taken");
  });

  it("toggles admin, resets a password, and deletes a user", async () => {
    const user = userEvent.setup();
    const requests = mockFetch(({ method }) => (method === "DELETE" ? { status: 204 } : { body: method === "GET" ? managed : alex }));
    renderAs(admin, <UsersAdmin />);

    await user.click(await screen.findByRole("button", { name: "Actions for alex" }));
    await user.click(screen.getByRole("menuitem", { name: "Make admin" }));
    await waitFor(() => expect(requests.some((request) => request.method === "PATCH")).toBe(true));
    expect(requests.find((request) => request.method === "PATCH")).toMatchObject({ url: `/api/users/${alex.id}`, body: { is_admin: true } });

    await user.click(screen.getByRole("button", { name: "Actions for alex" }));
    await user.click(screen.getByRole("menuitem", { name: "Reset password" }));
    const reset = screen.getByRole("dialog", { name: "Reset password for Alex Kim" });
    await user.type(within(reset).getByLabelText("New password"), "fresh-pass");
    await user.click(within(reset).getByRole("button", { name: "Set password" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(requests.filter((request) => request.method === "PATCH").at(-1)?.body).toEqual({ password: "fresh-pass" });

    await user.click(screen.getByRole("button", { name: "Actions for alex" }));
    await user.click(screen.getByRole("menuitem", { name: "Delete user" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Their 1 owned board and comments will be removed.");
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete user" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(requests.find((request) => request.method === "DELETE")).toMatchObject({ url: `/api/users/${alex.id}` });
  });

  it("shows a failed action", async () => {
    const user = userEvent.setup();
    mockFetch(({ method }) => (method === "PATCH" ? { status: 400, body: { detail: "Nope" } } : { body: managed }));
    renderAs(admin, <UsersAdmin />);
    await user.click(await screen.findByRole("button", { name: "Actions for alex" }));
    await user.click(screen.getByRole("menuitem", { name: "Make admin" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Nope");

    await user.click(screen.getByRole("button", { name: "Actions for alex" }));
    await user.click(screen.getByRole("menuitem", { name: "Reset password" }));
    await user.type(screen.getByLabelText("New password"), "fresh-pass");
    await user.click(screen.getByRole("button", { name: "Set password" }));
    expect(await within(screen.getByRole("dialog")).findByRole("alert")).toHaveTextContent("Nope");
  });
});

describe("AccountSettings", () => {
  it("saves the display name", async () => {
    const user = userEvent.setup();
    const requests = mockFetch(() => ({ body: { ...admin, display_name: "Pat Lee" } }));
    const { setUser } = renderAs(admin, <AccountSettings />);
    const input = screen.getByLabelText("Display name");
    await user.clear(input);
    await user.type(input, "Pat Lee");
    await user.click(screen.getByRole("button", { name: "Save profile" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Profile saved.");
    expect(setUser).toHaveBeenCalledWith({ ...admin, display_name: "Pat Lee" });
    expect(requests[0]).toEqual({ method: "PATCH", url: "/api/auth/me", body: { display_name: "Pat Lee" } });
  });

  it("shows a profile error", async () => {
    const user = userEvent.setup();
    mockFetch(() => ({ status: 422, body: { detail: [{ msg: "Too long" }] } }));
    renderAs(admin, <AccountSettings />);
    await user.click(screen.getByRole("button", { name: "Save profile" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Too long");
  });

  it("changes the password", async () => {
    const user = userEvent.setup();
    const requests = mockFetch(() => ({ status: 204 }));
    renderAs(admin, <AccountSettings />);
    await user.type(screen.getByLabelText("Current password"), "password");
    await user.type(screen.getByLabelText("New password"), "better-pass");
    await user.type(screen.getByLabelText("Confirm new password"), "better-pass");
    await user.click(screen.getByRole("button", { name: "Change password" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Password changed.");
    expect(screen.getByLabelText("Current password")).toHaveValue("");
    expect(requests[0]).toEqual({
      method: "POST",
      url: "/api/auth/password",
      body: { current_password: "password", new_password: "better-pass" },
    });
  });

  it("checks the confirmation and shows server errors", async () => {
    const user = userEvent.setup();
    const requests = mockFetch(() => ({ status: 400, body: { detail: "Current password is incorrect" } }));
    renderAs(admin, <AccountSettings />);
    await user.type(screen.getByLabelText("Current password"), "wrong");
    await user.type(screen.getByLabelText("New password"), "better-pass");
    await user.type(screen.getByLabelText("Confirm new password"), "other-pass");
    await user.click(screen.getByRole("button", { name: "Change password" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The new passwords do not match.");
    expect(requests).toHaveLength(0);

    await user.clear(screen.getByLabelText("Confirm new password"));
    await user.type(screen.getByLabelText("Confirm new password"), "better-pass");
    await user.click(screen.getByRole("button", { name: "Change password" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Current password is incorrect");
  });
});
