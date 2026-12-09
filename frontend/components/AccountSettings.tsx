"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { api, type User } from "@/lib/api";
import { useAuth } from "./AppShell";
import { ErrorText, inputClass, labelClass, primaryButton } from "./ui";

export function AccountSettings() {
  const { user, setUser } = useAuth();
  const [name, setName] = useState(user.display_name);
  const [profileStatus, setProfileStatus] = useState({ error: "", done: "" });
  const [passwords, setPasswords] = useState({ current: "", next: "", confirm: "" });
  const [passwordStatus, setPasswordStatus] = useState({ error: "", done: "" });

  async function saveProfile(event: FormEvent) {
    event.preventDefault();
    try {
      setUser(await api<User>("/api/auth/me", "PATCH", { display_name: name }));
      setProfileStatus({ error: "", done: "Profile saved." });
    } catch (failure) {
      setProfileStatus({ error: (failure as Error).message, done: "" });
    }
  }

  async function savePassword(event: FormEvent) {
    event.preventDefault();
    if (passwords.next !== passwords.confirm) {
      setPasswordStatus({ error: "The new passwords do not match.", done: "" });
      return;
    }
    try {
      await api("/api/auth/password", "POST", {
        current_password: passwords.current,
        new_password: passwords.next,
      });
      setPasswords({ current: "", next: "", confirm: "" });
      setPasswordStatus({ error: "", done: "Password changed." });
    } catch (failure) {
      setPasswordStatus({ error: (failure as Error).message, done: "" });
    }
  }

  return (
    <main className="flex-1 overflow-y-auto">
      <div className="mx-auto max-w-2xl px-6 py-10">
        <header className="border-b-2 border-accent pb-6">
          <p className="text-sm font-medium text-primary">@{user.username}</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-navy">Account</h1>
        </header>
        <Section title="Profile" onSubmit={saveProfile} action="Save profile" status={profileStatus}>
          <label htmlFor="display-name" className={labelClass}>
            Display name
          </label>
          <input
            id="display-name"
            required
            maxLength={60}
            value={name}
            onChange={(event) => setName(event.target.value)}
            className={inputClass}
          />
        </Section>
        <Section title="Password" onSubmit={savePassword} action="Change password" status={passwordStatus}>
          {(
            [
              ["current", "Current password", "current-password"],
              ["next", "New password", "new-password"],
              ["confirm", "Confirm new password", "new-password"],
            ] as const
          ).map(([key, label, autoComplete]) => (
            <div key={key} className="mb-3">
              <label htmlFor={`password-${key}`} className={labelClass}>
                {label}
              </label>
              <input
                id={`password-${key}`}
                type="password"
                required
                minLength={key === "current" ? undefined : 8}
                autoComplete={autoComplete}
                value={passwords[key]}
                onChange={(event) => setPasswords({ ...passwords, [key]: event.target.value })}
                className={inputClass}
              />
            </div>
          ))}
        </Section>
      </div>
    </main>
  );
}

type SectionProps = {
  title: string;
  action: string;
  status: { error: string; done: string };
  onSubmit: (event: FormEvent) => void;
  children: ReactNode;
};

function Section({ title, action, status, onSubmit, children }: SectionProps) {
  return (
    <form
      onSubmit={onSubmit}
      aria-label={title}
      className="mt-8 rounded-2xl bg-white p-6 shadow-[0_1px_2px_rgba(3,33,71,0.06),0_8px_24px_rgba(3,33,71,0.05)] ring-1 ring-navy/8"
    >
      <h2 className="mb-4 text-lg font-semibold tracking-tight text-navy">{title}</h2>
      {children}
      <div className="mt-4 flex items-center gap-3">
        <button type="submit" className={primaryButton}>
          {action}
        </button>
        {status.done ? (
          <p role="status" className="text-sm font-medium text-primary">
            {status.done}
          </p>
        ) : null}
        <ErrorText>{status.error}</ErrorText>
      </div>
    </form>
  );
}
