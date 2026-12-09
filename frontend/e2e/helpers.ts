import { expect, type APIRequestContext, type Page } from "@playwright/test";

export const API = "http://127.0.0.1:8000";

export async function resetData(request: APIRequestContext) {
  const response = await request.post(`${API}/api/reset`);
  expect(response.ok()).toBeTruthy();
}

// Signs in through the API; the session cookie is shared with the page.
export async function signIn(page: Page, username = "userid", password = "password") {
  const response = await page.request.post("/api/auth/login", { data: { username, password } });
  expect(response.ok()).toBeTruthy();
}

export async function createUser(page: Page, username: string, displayName: string, password = "secret-pass") {
  const response = await page.request.post("/api/users", {
    data: { username, display_name: displayName, password },
  });
  expect(response.status()).toBe(201);
}

export async function dragCardTo(page: Page, cardId: string, endX: number, endY: number) {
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

export async function dragCardToColumn(page: Page, cardId: string, columnId: string) {
  const column = page.getByTestId(`column-${columnId}`);
  await column.scrollIntoViewIfNeeded();
  const box = await column.boundingBox();
  if (!box) throw new Error("Missing column");
  await dragCardTo(page, cardId, box.x + box.width / 2, box.y + Math.min(box.height / 2, 180));
}

export async function cardIds(page: Page, columnId: string) {
  return page
    .getByTestId(`column-${columnId}`)
    .locator('[data-testid^="card-"]:not([data-testid="card-assignee"])')
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-testid")));
}
