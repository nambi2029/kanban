import { expect, test, type Page } from "@playwright/test";

test.beforeEach(async ({ request }) => {
  const response = await request.post("http://127.0.0.1:8000/api/board/reset");
  expect(response.ok()).toBeTruthy();
});

async function dragCardToColumn(page: Page, cardId: string, columnId: string) {
  const card = page.getByTestId(`card-${cardId}`);
  const column = page.getByTestId(`column-${columnId}`);
  await column.scrollIntoViewIfNeeded();
  const cardBox = await card.boundingBox();
  const columnBox = await column.boundingBox();
  if (!cardBox || !columnBox) throw new Error("Missing drag target");

  const startX = cardBox.x + cardBox.width / 2;
  const startY = cardBox.y + cardBox.height / 2;
  const endX = columnBox.x + columnBox.width / 2;
  const endY = columnBox.y + Math.min(columnBox.height / 2, 180);

  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX + 16, startY + 12, { steps: 5 });
  await page.mouse.move(endX, endY, { steps: 24 });
  await page.mouse.up();
}

test("loads the dummy board", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Product board" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Column Backlog" })).toBeVisible();
  await expect(page.getByText("Draft launch brief")).toBeVisible();
  await expect(page.getByText("Review color palette")).toBeVisible();
});

test("renames a column", async ({ page }) => {
  await page.goto("/");
  const input = page.getByRole("textbox", { name: "Column Backlog" });
  await input.fill("Icebox");
  await input.press("Enter");
  await expect(page.getByRole("textbox", { name: "Column Icebox" })).toHaveValue("Icebox");
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Column Icebox" })).toHaveValue("Icebox");
});

test("adds a card to the chosen column", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Add card" })).toHaveCount(1);
  await page.getByRole("combobox", { name: "Column" }).selectOption({ label: "Ready" });
  await page.getByRole("textbox", { name: "Title" }).fill("Ship checklist");
  await page.getByRole("textbox", { name: "Details" }).fill("Write the release notes");
  await page.getByRole("button", { name: "Add card" }).click();
  const ready = page.getByTestId("column-col-ready");
  await expect(ready.getByText("Ship checklist")).toBeVisible();
  await expect(ready.getByText("Write the release notes")).toBeVisible();
  await expect(page.getByTestId("column-col-backlog").getByText("Ship checklist")).toHaveCount(0);
  await page.reload();
  await expect(ready.getByText("Ship checklist")).toBeVisible();
});

test("deletes a card", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Delete Collect competitor notes" }).click();
  await expect(page.getByText("Collect competitor notes")).toHaveCount(0);
});

test("drags a card into another column", async ({ page }) => {
  await page.goto("/");
  await dragCardToColumn(page, "card-brief", "col-progress");
  const progress = page.getByTestId("column-col-progress");
  await expect(progress.getByTestId("card-card-brief")).toBeVisible();
  await expect(page.getByTestId("column-col-backlog").getByTestId("card-card-brief")).toHaveCount(0);
  await page.reload();
  await expect(progress.getByTestId("card-card-brief")).toBeVisible();
});

async function dragCardTo(page: Page, cardId: string, endX: number, endY: number) {
  const box = await page.getByTestId(`card-${cardId}`).boundingBox();
  if (!box) throw new Error("Missing card");
  const startX = box.x + box.width / 2;
  const startY = box.y + box.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX + 16, startY + 12, { steps: 5 });
  await page.mouse.move(endX, endY, { steps: 24 });
  await page.mouse.up();
}

async function cardIds(page: Page, columnId: string) {
  return page
    .getByTestId(`column-${columnId}`)
    .locator('[data-testid^="card-"]')
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-testid")));
}

test("reorders a card within its column", async ({ page }) => {
  await page.goto("/");
  const target = await page.getByTestId("card-card-notes").boundingBox();
  if (!target) throw new Error("Missing card");
  await dragCardTo(page, "card-brief", target.x + target.width / 2, target.y + target.height * 0.75);
  await expect.poll(() => cardIds(page, "col-backlog")).toEqual(["card-card-notes", "card-card-brief"]);
  await page.reload();
  await expect.poll(() => cardIds(page, "col-backlog")).toEqual(["card-card-notes", "card-card-brief"]);
});

test("drops a card at the end of its own column", async ({ page }) => {
  await page.goto("/");
  const column = await page.getByTestId("column-col-backlog").boundingBox();
  if (!column) throw new Error("Missing column");
  await dragCardTo(page, "card-brief", column.x + column.width / 2, column.y + column.height - 40);
  await expect.poll(() => cardIds(page, "col-backlog")).toEqual(["card-card-notes", "card-card-brief"]);
});

test("drops before or after a card in another column", async ({ page }) => {
  await page.goto("/");
  let target = await page.getByTestId("card-card-layout").boundingBox();
  if (!target) throw new Error("Missing card");
  await dragCardTo(page, "card-brief", target.x + target.width / 2, target.y + target.height - 4);
  await expect.poll(() => cardIds(page, "col-ready")).toEqual(["card-card-layout", "card-card-brief"]);

  target = await page.getByTestId("card-card-layout").boundingBox();
  if (!target) throw new Error("Missing card");
  await dragCardTo(page, "card-notes", target.x + target.width / 2, target.y + 4);
  await expect
    .poll(() => cardIds(page, "col-ready"))
    .toEqual(["card-card-notes", "card-card-layout", "card-card-brief"]);
  await page.reload();
  await expect
    .poll(() => cardIds(page, "col-ready"))
    .toEqual(["card-card-notes", "card-card-layout", "card-card-brief"]);
});

test("moves a card with the keyboard", async ({ page }) => {
  await page.goto("/");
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

test("shows an error and retries when the board cannot load", async ({ page }) => {
  let down = true;
  await page.route("**/api/board", (route) =>
    down ? route.fulfill({ status: 500, body: "down" }) : route.continue(),
  );
  await page.goto("/");
  await expect(page.getByRole("alert").filter({ hasText: "Could not load the board." })).toBeVisible();
  down = false;
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByText("Draft launch brief")).toBeVisible();
});

test("restores the board when a save fails", async ({ page }) => {
  await page.route("**/api/cards/*", (route) =>
    route.request().method() === "DELETE" ? route.fulfill({ status: 500, body: "down" }) : route.continue(),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Delete Collect competitor notes" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "could not be saved" })).toBeVisible();
  await expect(page.getByText("Collect competitor notes")).toBeVisible();
});
