"use client";

import { LayoutGrid, LogIn } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { api, type User } from "@/lib/api";
import { ErrorText, inputClass, labelClass, primaryButton } from "./ui";

export function LoginForm() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Someone already signed in skips the form.
  useEffect(() => {
    let active = true;
    fetch("/api/auth/me")
      .then((response) => {
        if (active && response.ok) router.replace("/");
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [router]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api<User>("/api/auth/login", "POST", { username: username.trim(), password });
      router.replace("/");
    } catch (failure) {
      setError((failure as Error).message);
      setBusy(false);
    }
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-navy p-6">
      <div aria-hidden className="absolute -top-40 -left-40 size-[32rem] rounded-full bg-primary/25 blur-3xl" />
      <div aria-hidden className="absolute -right-32 -bottom-48 size-[30rem] rounded-full bg-secondary/35 blur-3xl" />
      <div className="relative w-full max-w-sm">
        <div className="mb-8 flex items-center justify-center gap-3 text-white">
          <span className="grid size-11 place-items-center rounded-xl bg-accent text-navy">
            <LayoutGrid aria-hidden className="size-5" />
          </span>
          <span className="text-2xl font-semibold tracking-tight">Kanban Studio</span>
        </div>
        <form
          onSubmit={onSubmit}
          className="space-y-5 rounded-2xl bg-white p-8 shadow-[0_24px_64px_rgba(0,0,0,0.35)]"
        >
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-navy">Sign in</h1>
            <p className="mt-1 text-sm text-muted">Plan, track, and ship work with your team.</p>
          </div>
          <div>
            <label htmlFor="username" className={labelClass}>
              Username
            </label>
            <input
              id="username"
              autoComplete="username"
              autoFocus
              required
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="password" className={labelClass}>
              Password
            </label>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className={inputClass}
            />
          </div>
          <ErrorText>{error}</ErrorText>
          <button type="submit" disabled={busy} className={`${primaryButton} w-full py-2.5`}>
            <LogIn aria-hidden className="size-4" />
            {busy ? "Signing in..." : "Sign in"}
          </button>
        </form>
      </div>
    </main>
  );
}
