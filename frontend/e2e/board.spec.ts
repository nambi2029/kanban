import { expect, test } from "@playwright/test";
import { cardIds, dragCardTo, dragCardToColumn, resetData, signIn } from "./helpers";

test.beforeEach(async ({ page, request }) => {
  await resetData(request);
  await signIn(page);
  await page.goto("/boards/board-launch");
  await expect(page.getByText("Draft launch brief")).toBeVisible();
});

test("renames a column", async ({ page }) => {
  const input = page.getByRole("textbox", { name: "Column Backlog" });
  await input.fill("Icebox");
  await input.press("Enter");
  await expect(page.getByRole("textbox", { name: "Column Icebox" })).toHaveValue("Icebox");
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Column Icebox" })).toHaveValue("Icebox");
});

test("adds a card to a column", async ({ page }) => {
  const ready = page.getByTestId("column-col-ready");
  await ready.getByRole("button", { name: "Add a card to Ready" }).click();
  await ready.getByRole("textbox", { name: "New card in Ready" }).fill("Ship checklist");
  await ready.getByRole("textbox", { name: "New card in Ready" }).press("Enter");
  await expect(ready.getByText("Ship checklist")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("column-col-ready").getByText("Ship checklist")).toBeVisible();
});

test("edits a card and comments on it", async ({ page }) => {
  await page.getByText("Collect competitor notes").click();
  const dialog = page.getByRole("dialog", { name: "Edit card" });
  await dialog.getByLabel("Title").fill("Competitor notes");
  await dialog.getByLabel("Details").fill("Three differences");
  await dialog.getByLabel("Priority").selectOption("urgent");
  await dialog.getByLabel("Due date").fill("2027-03-04");
  await dialog.getByLabel("Assignee").selectOption({ label: "Default Admin" });
  await dialog.getByRole("textbox", { name: "New comment" }).fill("Started on this");
  await dialog.getByRole("button", { name: "Comment" }).click();
  await expect(dialog.getByText("Started on this")).toBeVisible();
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(dialog).toHaveCount(0);

  await page.reload();
  const notes = page.getByTestId("card-card-notes");
  await expect(notes).toContainText("Competitor notes");
  await expect(notes).toContainText("Three differences");
  await expect(notes).toContainText("urgent");
  await expect(notes).toContainText("Mar 4");
  await expect(notes.getByTitle("Comments")).toHaveText("1");
  await expect(notes.getByText("Assigned to Default Admin")).toBeAttached();
});

test("deletes a card", async ({ page }) => {
  await page.getByRole("button", { name: "Delete Collect competitor notes" }).click();
  await expect(page.getByText("Collect competitor notes")).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("Draft launch brief")).toBeVisible();
  await expect(page.getByText("Collect competitor notes")).toHaveCount(0);
});

test("filters cards", async ({ page }) => {
  await page.getByPlaceholder("Search cards").fill("palette");
  await expect(page.getByText("Review color palette")).toBeVisible();
  await expect(page.getByText("Draft launch brief")).toHaveCount(0);
  await page.getByRole("button", { name: "Clear filters" }).click();
  await page.getByLabel("Filter by priority").selectOption("urgent");
  await expect(page.getByText("Build drag and drop")).toBeVisible();
  await expect(page.getByText(/1 of 6 cards/)).toBeVisible();
});

test("adds, moves, and deletes columns", async ({ page }) => {
  await page.getByRole("button", { name: "Add column" }).click();
  await page.getByRole("textbox", { name: "New column name" }).fill("Blocked");
  await page.getByRole("textbox", { name: "New column name" }).press("Enter");
  await expect(page.getByRole("textbox", { name: "Column Blocked" })).toBeVisible();

  await page.getByRole("button", { name: "Blocked options" }).click();
  await page.getByRole("menuitem", { name: "Move left" }).click();
  const names = page.getByRole("textbox", { name: /^Column / });
  await expect(names.nth(4)).toHaveValue("Blocked");

  await page.getByRole("button", { name: "Backlog options" }).click();
  await page.getByRole("menuitem", { name: "Delete column" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete column" }).click();
  await expect(page.getByRole("textbox", { name: "Column Backlog" })).toHaveCount(0);

  await page.reload();
  await expect(names).toHaveCount(5);
  await expect(names.first()).toHaveValue("Ready");
  await expect(names.nth(3)).toHaveValue("Blocked");
});

test("drags a card into another column", async ({ page }) => {
  await dragCardToColumn(page, "card-brief", "col-progress");
  const progress = page.getByTestId("column-col-progress");
  await expect(progress.getByTestId("card-card-brief")).toBeVisible();
  await expect(page.getByTestId("column-col-backlog").getByTestId("card-card-brief")).toHaveCount(0);
  await page.reload();
  await expect(progress.getByTestId("card-card-brief")).toBeVisible();
});

test("reorders a card within its column", async ({ page }) => {
  const target = await page.getByTestId("card-card-notes").boundingBox();
  if (!target) throw new Error("Missing card");
  await dragCardTo(page, "card-brief", target.x + target.width / 2, target.y + target.height * 0.75);
  await expect.poll(() => cardIds(page, "col-backlog")).toEqual(["card-card-notes", "card-card-brief"]);
  await page.reload();
  await expect.poll(() => cardIds(page, "col-backlog")).toEqual(["card-card-notes", "card-card-brief"]);
});

test("drops before or after a card in another column", async ({ page }) => {
  let target = await page.getByTestId("card-card-layout").boundingBox();
  if (!target) throw new Error("Missing card");
  await dragCardTo(page, "card-brief", target.x + target.width / 2, target.y + target.height - 4);
  await expect.poll(() => cardIds(page, "col-ready")).toEqual(["card-card-layout", "card-card-brief"]);

  target = await page.getByTestId("card-card-layout").boundingBox();
  if (!target) throw new Error("Missing card");
  await dragCardTo(page, "card-notes", target.x + target.width / 2, target.y + 4);
  await expect.poll(() => cardIds(page, "col-ready")).toEqual(["card-card-notes", "card-card-layout", "card-card-brief"]);
  await page.reload();
  await expect.poll(() => cardIds(page, "col-ready")).toEqual(["card-card-notes", "card-card-layout", "card-card-brief"]);
});

test("moves a card with the keyboard", async ({ page }) => {
  const announcer = page.locator("[aria-live]").first();
  await page.getByTestId("card-card-brief").focus();
  await page.keyboard.press("Space");
  await expect(announcer).toContainText("over droppable area card-brief");
  // dnd-kit measures drop targets just after pickup; retry until the move registers.
  await expect(async () => {
    await page.keyboard.press("ArrowRight");
    await expect(announcer).toContainText("over droppable area card-layout", { timeout: 1000 });
  }).toPass();
  await page.keyboard.press("Space");
  await expect(page.getByTestId("column-col-ready").getByTestId("card-card-brief")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("column-col-ready").getByTestId("card-card-brief")).toBeVisible();
});

test("restores the board when a save fails", async ({ page }) => {
  await page.route("**/api/cards/*", (route) =>
    route.request().method() === "DELETE" ? route.fulfill({ status: 500, body: "down" }) : route.continue(),
  );
  await page.getByRole("button", { name: "Delete Collect competitor notes" }).click();
  await expect(page.getByRole("alert").and(page.locator("p")).filter({ hasText: "could not be saved" })).toBeVisible();
  await expect(page.getByText("Collect competitor notes")).toBeVisible();
});

test("shows an error and retries when the board cannot load", async ({ page }) => {
  let down = true;
  await page.route("**/api/boards/board-launch", (route) =>
    down ? route.fulfill({ status: 500, body: "down" }) : route.continue(),
  );
  await page.reload();
  await expect(page.getByRole("alert").and(page.locator("p")).filter({ hasText: "Could not load the board." })).toBeVisible();
  down = false;
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByText("Draft launch brief")).toBeVisible();
});
