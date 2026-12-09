import { expect, test } from "@playwright/test";
import { resetData, signIn } from "./helpers";

test.beforeEach(async ({ page, request }) => {
  await resetData(request);
  await signIn(page);
});

test("lists the seeded boards and opens one", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("board-board-launch")).toContainText("6 cards");
  await expect(page.getByTestId("board-board-website")).toContainText("Website Refresh");
  await page.getByTestId("board-board-launch").click();
  await expect(page).toHaveURL(/\/boards\/board-launch$/);
  await expect(page.getByRole("textbox", { name: "Board name" })).toHaveValue("Product Launch");
  await expect(page.getByText("Draft launch brief")).toBeVisible();
  await page.getByRole("link", { name: "All boards" }).click();
  await expect(page.getByRole("heading", { name: "Your boards" })).toBeVisible();
});

test("creates a board with the default columns", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "New board" }).click();
  await page.getByLabel("Name").fill("Q3 Roadmap");
  await page.getByLabel("Description").fill("Plans for the quarter");
  await page.getByRole("button", { name: "Create board" }).click();
  await expect(page).toHaveURL(/\/boards\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("textbox", { name: "Board name" })).toHaveValue("Q3 Roadmap");
  await expect(page.getByText("Plans for the quarter")).toBeVisible();
  await expect(page.getByRole("textbox", { name: /^Column / })).toHaveCount(5);
  await page.goto("/");
  await expect(page.getByText("Q3 Roadmap")).toBeVisible();
});

test("renames a board", async ({ page }) => {
  await page.goto("/boards/board-website");
  const name = page.getByRole("textbox", { name: "Board name" });
  await name.fill("Marketing Site");
  await name.press("Enter");
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Board name" })).toHaveValue("Marketing Site");
});

test("deletes a board", async ({ page }) => {
  await page.goto("/boards/board-website");
  await page.getByRole("button", { name: "Board options" }).click();
  await page.getByRole("menuitem", { name: "Delete board" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete board" }).click();
  await expect(page.getByRole("heading", { name: "Your boards" })).toBeVisible();
  await expect(page.getByText("Website Refresh")).toHaveCount(0);
  await page.goto("/boards/board-website");
  await expect(page.getByRole("alert").and(page.locator("p"))).toContainText("does not exist");
});
