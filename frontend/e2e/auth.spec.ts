import { expect, test } from "@playwright/test";
import { resetData, signIn } from "./helpers";

test.beforeEach(async ({ request }) => {
  await resetData(request);
});

test("redirects signed-out visitors to the login page", async ({ page }) => {
  await page.goto("/boards/board-launch");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
});

test("signs in with the default account and signs out", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Username").fill("userid");
  await page.getByLabel("Password").fill("password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Your boards" })).toBeVisible();
  await expect(page.getByTestId("current-user")).toHaveText("Default Admin");

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
});

test("rejects a wrong password", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Username").fill("userid");
  await page.getByLabel("Password").fill("wrong-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert").and(page.locator("p"))).toHaveText("Incorrect username or password");
  await expect(page).toHaveURL(/\/login$/);
});

test("a signed-in user skips the login page", async ({ page }) => {
  await signIn(page);
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Your boards" })).toBeVisible();
});

test("changes the password and the display name", async ({ page }) => {
  await signIn(page);
  await page.goto("/account");
  await page.getByLabel("Display name").fill("Pat Lee");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("Profile saved.")).toBeVisible();
  await expect(page.getByTestId("current-user")).toHaveText("Pat Lee");

  await page.getByLabel("Current password").fill("password");
  await page.getByLabel("New password", { exact: true }).fill("better-pass");
  await page.getByLabel("Confirm new password").fill("better-pass");
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByText("Password changed.")).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByLabel("Username").fill("userid");
  await page.getByLabel("Password").fill("better-pass");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Your boards" })).toBeVisible();
});
