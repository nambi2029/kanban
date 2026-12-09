import { describe, expect, it, vi } from "vitest";
import { mockFetch } from "@/test/utils";
import { api, ApiError, UNAUTHORIZED_EVENT } from "./api";

describe("api", () => {
  it("sends JSON and returns the parsed body", async () => {
    const requests = mockFetch(() => ({ body: { ok: true } }));
    await expect(api("/api/things", "POST", { name: "x" })).resolves.toEqual({ ok: true });
    expect(requests).toEqual([{ method: "POST", url: "/api/things", body: { name: "x" } }]);
    const init = vi.mocked(fetch).mock.calls[0][1];
    expect(init?.headers).toEqual({ "Content-Type": "application/json" });
  });

  it("sends no body or content type for reads", async () => {
    mockFetch(() => ({ body: [] }));
    await api("/api/things");
    const init = vi.mocked(fetch).mock.calls[0][1];
    expect(init).toMatchObject({ method: "GET", headers: undefined, body: undefined });
  });

  it("returns undefined for 204", async () => {
    mockFetch(() => ({ status: 204 }));
    await expect(api("/api/things/1", "DELETE")).resolves.toBeUndefined();
  });

  it("rejects with the server's message", async () => {
    mockFetch(() => ({ status: 409, body: { detail: "That username is taken" } }));
    const error = await api("/api/users", "POST", {}).catch((failure) => failure);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 409, message: "That username is taken" });
  });

  it("uses the first validation message", async () => {
    mockFetch(() => ({ status: 422, body: { detail: [{ loc: ["body"], msg: "String should have at least 8 characters" }] } }));
    await expect(api("/api/users", "POST", {})).rejects.toThrow("String should have at least 8 characters");
  });

  it("falls back to a generic message", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("oops", { status: 500 })));
    await expect(api("/api/boards")).rejects.toMatchObject({ status: 500, message: "Something went wrong" });
  });

  it("reports a network failure as status 0", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await expect(api("/api/boards")).rejects.toMatchObject({ status: 0, message: "Could not reach the server" });
  });

  it("announces a lost session", async () => {
    const listener = vi.fn();
    window.addEventListener(UNAUTHORIZED_EVENT, listener);
    mockFetch(() => ({ status: 401, body: { detail: "Not signed in" } }));
    await expect(api("/api/boards")).rejects.toMatchObject({ status: 401 });
    expect(listener).toHaveBeenCalledTimes(1);
    // A failed sign-in is not a lost session.
    await expect(api("/api/auth/login", "POST", {})).rejects.toMatchObject({ status: 401 });
    expect(listener).toHaveBeenCalledTimes(1);
    window.removeEventListener(UNAUTHORIZED_EVENT, listener);
  });
});
