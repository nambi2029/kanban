import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { vi } from "vitest";
import { AuthContext } from "@/components/AppShell";
import type { User } from "@/lib/api";
import type { Board, Card } from "@/lib/board";

export const admin: User = { id: "user-default", username: "userid", display_name: "Default Admin", is_admin: true };
export const alex: User = { id: "user-alex", username: "alex", display_name: "Alex Kim", is_admin: false };

export function card(id: string, overrides: Partial<Card> = {}): Card {
  return {
    id,
    title: id,
    details: "",
    priority: "medium",
    due_date: null,
    assignee_id: null,
    comment_count: 0,
    ...overrides,
  };
}

export function seedBoard(): Board {
  return {
    id: "board-launch",
    name: "Product Launch",
    description: "Ship the spring release.",
    role: "owner",
    members: [
      { id: admin.id, username: admin.username, display_name: admin.display_name, role: "owner" },
      { id: alex.id, username: alex.username, display_name: alex.display_name, role: "member" },
    ],
    columns: [
      {
        id: "col-backlog",
        name: "Backlog",
        cards: [
          card("card-brief", {
            title: "Draft launch brief",
            details: "Outline the story.",
            priority: "high",
            due_date: "2000-01-01",
            assignee_id: admin.id,
          }),
          card("card-notes", { title: "Collect competitor notes", details: "Capture differences.", priority: "low" }),
        ],
      },
      { id: "col-ready", name: "Ready", cards: [card("card-layout", { title: "Design board layout", assignee_id: alex.id })] },
      { id: "col-progress", name: "In Progress", cards: [card("card-dnd", { title: "Build drag and drop", comment_count: 2 })] },
      { id: "col-review", name: "Review", cards: [] },
      { id: "col-done", name: "Done", cards: [] },
    ],
  };
}

export function renderAs(user: User, ui: ReactNode) {
  const setUser = vi.fn();
  return { setUser, ...render(<AuthContext value={{ user, setUser }}>{ui}</AuthContext>) };
}

export type Request = { method: string; url: string; body: unknown };
export type Reply = { status?: number; body?: unknown };

// Replaces fetch with a handler. Requests are recorded in order.
export function mockFetch(handler: (request: Request) => Reply | Promise<Reply>) {
  const requests: Request[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = {
        method: (init?.method ?? "GET").toUpperCase(),
        url: String(input),
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      };
      requests.push(request);
      const { status = 200, body } = await handler(request);
      return new Response(status === 204 ? null : JSON.stringify(body ?? {}), {
        status,
        headers: { "Content-Type": "application/json" },
      });
    }),
  );
  return requests;
}

export const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn(), forward: vi.fn(), prefetch: vi.fn() };
