import { expect, test } from "@playwright/test";
import { createUser, resetData, signIn } from "./helpers";

test.beforeEach(async ({ request }) => {
  await resetData(request);
});

test("an admin adds a user who can then sign in", async ({ page, browser }) => {
  await signIn(page);
  await page.goto("/users");
  await page.getByRole("button", { name: "Add user" }).click();
  const dialog = page.getByRole("dialog", { name: "Add user" });
  await dialog.getByLabel("Username").fill("alex");
  await dialog.getByLabel("Display name").fill("Alex Kim");
  await dialog.getByLabel("Password").fill("secret-pass");
  await dialog.getByRole("button", { name: "Create user" }).click();
  await expect(page.getByTestId("user-alex")).toContainText("Alex Kim");

  const other = await browser.newPage();
  await other.goto("/login");
  await other.getByLabel("Username").fill("alex");
  await other.getByLabel("Password").fill("secret-pass");
  await other.getByRole("button", { name: "Sign in" }).click();
  await expect(other.getByText("No boards yet")).toBeVisible();
  // Non-admins have no user management.
  await expect(other.getByRole("link", { name: "Users" })).toHaveCount(0);
  await other.goto("/users");
  await expect(other.getByRole("alert").and(other.locator("p"))).toHaveText("Only admins can manage users.");
  await other.close();
});

test("an admin promotes, resets, and deletes a user", async ({ page, browser }) => {
  await signIn(page);
  await createUser(page, "sam", "Sam Ray");
  await page.goto("/users");
  const row = page.getByTestId("user-sam");

  await row.getByRole("button", { name: "Actions for sam" }).click();
  await page.getByRole("menuitem", { name: "Make admin" }).click();
  await expect(row).toContainText("Admin");

  await row.getByRole("button", { name: "Actions for sam" }).click();
  await page.getByRole("menuitem", { name: "Reset password" }).click();
  await page.getByLabel("New password").fill("fresh-pass-1");
  await page.getByRole("button", { name: "Set password" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  const sam = await browser.newPage();
  await signIn(sam, "sam", "fresh-pass-1");
  await sam.goto("/users");
  await expect(sam.getByTestId("user-userid")).toBeVisible();

  await row.getByRole("button", { name: "Actions for sam" }).click();
  await page.getByRole("menuitem", { name: "Delete user" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete user" }).click();
  await expect(row).toHaveCount(0);

  // The deleted user's open session ends.
  await sam.reload();
  await expect(sam).toHaveURL(/\/login$/);
  await sam.close();
});

test("an owner shares a board and the member collaborates", async ({ page, browser }) => {
  await signIn(page);
  await createUser(page, "alex", "Alex Kim");
  await page.goto("/boards/board-launch");
  await page.getByRole("button", { name: "Share" }).click();
  const dialog = page.getByRole("dialog", { name: "Board members" });
  await dialog.getByLabel("Person to add").selectOption("alex");
  await dialog.getByRole("button", { name: "Add" }).click();
  await expect(dialog.getByText("Alex Kim")).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).click();

  const alex = await browser.newPage();
  await signIn(alex, "alex", "secret-pass");
  await alex.goto("/");
  await expect(alex.getByRole("heading", { name: "Shared with me" })).toBeVisible();
  await alex.getByTestId("board-board-launch").click();
  await expect(alex.getByRole("heading", { name: "Product Launch" })).toBeVisible();
  const ready = alex.getByTestId("column-col-ready");
  await ready.getByRole("button", { name: "Add a card to Ready" }).click();
  await ready.getByRole("textbox", { name: "New card in Ready" }).fill("Alex's task");
  await ready.getByRole("button", { name: "Add card" }).click();
  await expect(ready.getByText("Alex's task")).toBeVisible();

  // The owner sees the member's work and can assign it to them.
  await page.reload();
  await page.getByText("Alex's task").click();
  await page.getByRole("dialog").getByLabel("Assignee").selectOption({ label: "Alex Kim" });
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.getByLabel("Filter by assignee").selectOption({ label: "Alex Kim" });
  await expect(page.getByText(/1 of 7 cards/)).toBeVisible();

  // The member leaves; the board disappears from their list.
  await alex.getByRole("button", { name: "Members", exact: true }).click();
  await alex.getByRole("button", { name: "Leave board" }).click();
  await expect(alex.getByText("No boards yet")).toBeVisible();
  await alex.close();
});
