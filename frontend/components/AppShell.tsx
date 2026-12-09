"use client";

import { LayoutGrid, LogOut, RotateCw, Settings, Users } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, ApiError, UNAUTHORIZED_EVENT, type User } from "@/lib/api";
import { Avatar, primaryButton } from "./ui";

type Auth = { user: User; setUser: (user: User) => void };

export const AuthContext = createContext<Auth | null>(null);

export function useAuth(): Auth {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error("useAuth needs an AppShell");
  return auth;
}

export function AppShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<User | null>(null);
  const [offline, setOffline] = useState(false);

  const load = useCallback(() => {
    api<User>("/api/auth/me").then(setUser, (error: ApiError) => setOffline(error.status !== 401));
  }, []);

  useEffect(() => {
    load();
    const signedOut = () => router.replace("/login");
    window.addEventListener(UNAUTHORIZED_EVENT, signedOut);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, signedOut);
  }, [load, router]);

  async function signOut() {
    await api("/api/auth/logout", "POST").catch(() => undefined);
    router.replace("/login");
  }

  if (!user) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-3 text-center">
        {offline ? (
          <>
            <p role="alert" className="text-lg font-semibold text-navy">
              Could not reach the server.
            </p>
            <p className="text-sm text-muted">Check that the API server is running, then try again.</p>
            <button
              type="button"
              onClick={() => {
                setOffline(false);
                load();
              }}
              className={primaryButton}
            >
              <RotateCw aria-hidden className="size-4" />
              Retry
            </button>
          </>
        ) : (
          <p className="text-sm text-muted">Loading...</p>
        )}
      </main>
    );
  }

  const links = [
    { href: "/", label: "Boards", icon: LayoutGrid, active: pathname === "/" || pathname.startsWith("/boards") },
    ...(user.is_admin ? [{ href: "/users", label: "Users", icon: Users, active: pathname === "/users" }] : []),
    { href: "/account", label: "Account", icon: Settings, active: pathname === "/account" },
  ];

  return (
    <AuthContext value={{ user, setUser }}>
      <div className="flex h-screen flex-col">
        <nav className="flex shrink-0 items-center gap-6 bg-navy px-6 py-2.5 text-white">
          <Link href="/" className="flex items-center gap-2.5 font-semibold tracking-tight">
            <span className="grid size-8 place-items-center rounded-lg bg-accent text-navy">
              <LayoutGrid aria-hidden className="size-4" />
            </span>
            Kanban Studio
          </Link>
          <ul className="flex items-center gap-1">
            {links.map(({ href, label, icon: Icon, active }) => (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                    active ? "bg-white/12 text-white" : "text-white/70 hover:bg-white/8 hover:text-white"
                  }`}
                >
                  <Icon aria-hidden className="size-4" />
                  {label}
                </Link>
              </li>
            ))}
          </ul>
          <div className="ml-auto flex items-center gap-3">
            <Avatar id={user.id} name={user.display_name} />
            <span className="hidden text-sm font-medium sm:inline" data-testid="current-user">
              {user.display_name}
            </span>
            <button
              type="button"
              onClick={signOut}
              className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-white/70 transition hover:bg-white/8 hover:text-white"
            >
              <LogOut aria-hidden className="size-4" />
              Sign out
            </button>
          </div>
        </nav>
        <div className="flex min-h-0 flex-1 flex-col">{children}</div>
      </div>
    </AuthContext>
  );
}
