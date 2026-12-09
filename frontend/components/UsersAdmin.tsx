"use client";

import { MoreHorizontal, ShieldCheck, UserPlus } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api, type ManagedUser } from "@/lib/api";
import { useAuth } from "./AppShell";
import {
  Avatar,
  ConfirmDialog,
  ErrorText,
  ghostButton,
  inputClass,
  labelClass,
  Menu,
  Modal,
  primaryButton,
  type ConfirmRequest,
} from "./ui";

export function UsersAdmin() {
  const { user } = useAuth();
  const [users, setUsers] = useState<ManagedUser[] | null>(null);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  const [resetting, setResetting] = useState<ManagedUser | null>(null);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);

  const load = useCallback(() => {
    api<ManagedUser[]>("/api/users").then(setUsers, (failure: Error) => setError(failure.message));
  }, []);

  useEffect(() => {
    if (user.is_admin) load();
  }, [load, user.is_admin]);

  if (!user.is_admin) {
    return (
      <main className="flex flex-1 items-center justify-center">
        <p role="alert" className="text-lg font-semibold text-navy">
          Only admins can manage users.
        </p>
      </main>
    );
  }

  async function run(request: Promise<unknown>) {
    try {
      await request;
      setError("");
    } catch (failure) {
      setError((failure as Error).message);
    }
    load();
  }

  return (
    <main className="flex-1 overflow-y-auto">
      <div className="mx-auto max-w-5xl px-6 py-10">
        <header className="flex flex-wrap items-end justify-between gap-4 border-b-2 border-accent pb-6">
          <div>
            <p className="text-sm font-medium text-primary">Administration</p>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight text-navy">Users</h1>
          </div>
          <button type="button" className={primaryButton} onClick={() => setAdding(true)}>
            <UserPlus aria-hidden className="size-4" />
            Add user
          </button>
        </header>
        <div className="mt-4">
          <ErrorText>{error}</ErrorText>
        </div>
        <div className="mt-6 overflow-hidden rounded-2xl bg-white shadow-[0_1px_2px_rgba(3,33,71,0.06),0_8px_24px_rgba(3,33,71,0.05)] ring-1 ring-navy/8">
          <table className="w-full text-left text-sm">
            <thead className="bg-background text-xs font-semibold tracking-wide text-muted uppercase">
              <tr>
                <th className="px-5 py-3">Name</th>
                <th className="px-5 py-3">Role</th>
                <th className="px-5 py-3">Boards</th>
                <th className="px-5 py-3">Joined</th>
                <th className="px-5 py-3">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-navy/6">
              {users?.map((person) => {
                const self = person.id === user.id;
                return (
                  <tr key={person.id} data-testid={`user-${person.username}`}>
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        <Avatar id={person.id} name={person.display_name} />
                        <div>
                          <p className="font-semibold text-navy">
                            {person.display_name}
                            {self ? <span className="font-normal text-muted"> (you)</span> : null}
                          </p>
                          <p className="text-xs text-muted">@{person.username}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3">
                      {person.is_admin ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-secondary/10 px-2 py-0.5 text-xs font-semibold text-secondary">
                          <ShieldCheck aria-hidden className="size-3.5" />
                          Admin
                        </span>
                      ) : (
                        <span className="rounded-full bg-navy/5 px-2 py-0.5 text-xs font-semibold text-muted">Member</span>
                      )}
                    </td>
                    <td className="px-5 py-3 text-navy/80 tabular-nums">{person.board_count}</td>
                    <td className="px-5 py-3 text-muted">
                      {new Date(person.created_at).toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="inline-block">
                        <Menu
                          label={`Actions for ${person.username}`}
                          icon={<MoreHorizontal aria-hidden className="size-4" />}
                          items={[
                            {
                              label: person.is_admin ? "Remove admin" : "Make admin",
                              disabled: self,
                              onSelect: () =>
                                void run(api(`/api/users/${person.id}`, "PATCH", { is_admin: !person.is_admin })),
                            },
                            { label: "Reset password", onSelect: () => setResetting(person) },
                            {
                              label: "Delete user",
                              danger: true,
                              disabled: self,
                              onSelect: () =>
                                setConfirm({
                                  title: "Delete user",
                                  message: `Delete ${person.display_name}? Their ${person.board_count} owned ${
                                    person.board_count === 1 ? "board" : "boards"
                                  } and comments will be removed.`,
                                  action: "Delete user",
                                  onConfirm: () => run(api(`/api/users/${person.id}`, "DELETE")),
                                }),
                            },
                          ]}
                        />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      {adding ? <NewUserDialog onClose={() => setAdding(false)} onCreated={load} /> : null}
      {resetting ? <ResetPasswordDialog person={resetting} onClose={() => setResetting(null)} /> : null}
      {confirm ? <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} /> : null}
    </main>
  );
}

function NewUserDialog({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [form, setForm] = useState({ username: "", display_name: "", password: "", is_admin: false });
  const [error, setError] = useState("");

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    try {
      await api("/api/users", "POST", form);
      onCreated();
      onClose();
    } catch (failure) {
      setError((failure as Error).message);
    }
  }

  return (
    <Modal title="Add user" onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <label htmlFor="new-username" className={labelClass}>
            Username
          </label>
          <input
            id="new-username"
            autoFocus
            required
            minLength={3}
            maxLength={32}
            pattern="[A-Za-z0-9_.\-]+"
            title="Letters, numbers, dots, dashes, and underscores"
            value={form.username}
            onChange={(event) => setForm({ ...form, username: event.target.value })}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="new-display-name" className={labelClass}>
            Display name
          </label>
          <input
            id="new-display-name"
            required
            maxLength={60}
            value={form.display_name}
            onChange={(event) => setForm({ ...form, display_name: event.target.value })}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="new-password" className={labelClass}>
            Password
          </label>
          <input
            id="new-password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            value={form.password}
            onChange={(event) => setForm({ ...form, password: event.target.value })}
            className={inputClass}
          />
          <p className="mt-1 text-xs text-muted">At least 8 characters.</p>
        </div>
        <label className="flex items-center gap-2 text-sm text-navy">
          <input
            type="checkbox"
            checked={form.is_admin}
            onChange={(event) => setForm({ ...form, is_admin: event.target.checked })}
            className="size-4 accent-secondary"
          />
          Administrator
        </label>
        <ErrorText>{error}</ErrorText>
        <div className="flex justify-end gap-2">
          <button type="button" className={ghostButton} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={primaryButton}>
            Create user
          </button>
        </div>
      </form>
    </Modal>
  );
}

function ResetPasswordDialog({ person, onClose }: { person: ManagedUser; onClose: () => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    try {
      await api(`/api/users/${person.id}`, "PATCH", { password });
      onClose();
    } catch (failure) {
      setError((failure as Error).message);
    }
  }

  return (
    <Modal title={`Reset password for ${person.display_name}`} onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <label htmlFor="reset-password" className={labelClass}>
            New password
          </label>
          <input
            id="reset-password"
            type="password"
            autoComplete="new-password"
            autoFocus
            required
            minLength={8}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className={inputClass}
          />
        </div>
        <ErrorText>{error}</ErrorText>
        <div className="flex justify-end gap-2">
          <button type="button" className={ghostButton} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={primaryButton}>
            Set password
          </button>
        </div>
      </form>
    </Modal>
  );
}
