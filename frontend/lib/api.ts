export type User = {
  id: string;
  username: string;
  display_name: string;
  is_admin: boolean;
};

export type ManagedUser = User & { created_at: string; board_count: number };

export type Person = Pick<User, "id" | "username" | "display_name">;

export type BoardSummary = {
  id: string;
  name: string;
  description: string;
  role: "owner" | "member";
  owner_name: string;
  card_count: number;
  member_count: number;
};

export type Comment = {
  id: string;
  body: string;
  created_at: string;
  user_id: string;
  author: string;
};

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

function describe(detail: unknown): string {
  if (typeof detail === "string") return detail;
  // FastAPI validation errors are a list of {loc, msg}.
  if (Array.isArray(detail) && detail[0]?.msg) return String(detail[0].msg).replace(/^Value error, /, "");
  return "Something went wrong";
}

// AppShell listens for this and sends the user to the login page.
export const UNAUTHORIZED_EVENT = "kanban:unauthorized";

// Calls the API. Resolves with the parsed JSON (undefined for 204) or rejects
// with an ApiError. A 401 outside sign-in announces UNAUTHORIZED_EVENT.
export async function api<T = unknown>(path: string, method = "GET", body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "Could not reach the server");
  }
  if (response.status === 401 && path !== "/api/auth/login") {
    window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
  }
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new ApiError(response.status, describe(data.detail));
  }
  return (response.status === 204 ? undefined : await response.json()) as T;
}
