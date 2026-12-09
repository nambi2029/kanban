"use client";

import { UserPlus } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { api, type Person } from "@/lib/api";
import type { Board } from "@/lib/board";
import { useAuth } from "./AppShell";
import { Avatar, ErrorText, inputClass, Modal, primaryButton } from "./ui";

type MembersDialogProps = {
  board: Board;
  onChange: (board: Board) => void;
  onLeave: () => void;
  onClose: () => void;
};

export function MembersDialog({ board, onChange, onLeave, onClose }: MembersDialogProps) {
  const { user } = useAuth();
  const [people, setPeople] = useState<Person[]>([]);
  const [username, setUsername] = useState("");
  const [error, setError] = useState("");
  const isOwner = board.role === "owner";

  useEffect(() => {
    if (!isOwner) return;
    let active = true;
    api<Person[]>("/api/users/directory").then(
      (data) => active && setPeople(data),
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [isOwner]);

  const candidates = people.filter((person) => !board.members.some((member) => member.id === person.id));

  async function run(request: () => Promise<void>) {
    try {
      await request();
      setError("");
    } catch (failure) {
      setError((failure as Error).message);
    }
  }

  function onAdd(event: FormEvent) {
    event.preventDefault();
    if (!username) return;
    void run(async () => {
      onChange(await api<Board>(`/api/boards/${board.id}/members`, "POST", { username }));
      setUsername("");
    });
  }

  return (
    <Modal title="Board members" onClose={onClose}>
      <ul className="divide-y divide-navy/6">
        {board.members.map((member) => (
          <li key={member.id} className="flex items-center gap-3 py-2.5">
            <Avatar id={member.id} name={member.display_name} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-navy">
                {member.display_name}
                {member.id === user.id ? <span className="font-normal text-muted"> (you)</span> : null}
              </p>
              <p className="text-xs text-muted">@{member.username}</p>
            </div>
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${
                member.role === "owner" ? "bg-accent/15 text-[#8a6506]" : "bg-primary/10 text-[#167aa8]"
              }`}
            >
              {member.role}
            </span>
            {isOwner && member.role === "member" ? (
              <button
                type="button"
                aria-label={`Remove ${member.display_name}`}
                className="rounded-lg px-2 py-1 text-xs font-medium text-muted transition hover:bg-red-50 hover:text-red-600"
                onClick={() =>
                  void run(async () => onChange(await api<Board>(`/api/boards/${board.id}/members/${member.id}`, "DELETE")))
                }
              >
                Remove
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      {isOwner ? (
        <form onSubmit={onAdd} className="mt-4 flex gap-2">
          <label htmlFor="member-username" className="sr-only">
            Person to add
          </label>
          <select
            id="member-username"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            className={inputClass}
          >
            <option value="">{candidates.length ? "Choose a person" : "Everyone is already on this board"}</option>
            {candidates.map((person) => (
              <option key={person.id} value={person.username}>
                {person.display_name} (@{person.username})
              </option>
            ))}
          </select>
          <button type="submit" disabled={!username} className={`${primaryButton} shrink-0`}>
            <UserPlus aria-hidden className="size-4" />
            Add
          </button>
        </form>
      ) : (
        <button
          type="button"
          className="mt-4 rounded-lg px-3 py-2 text-sm font-medium text-red-600 transition hover:bg-red-50"
          onClick={() =>
            void run(async () => {
              await api(`/api/boards/${board.id}/members/${user.id}`, "DELETE");
              onLeave();
            })
          }
        >
          Leave board
        </button>
      )}
      <div className="mt-3">
        <ErrorText>{error}</ErrorText>
      </div>
    </Modal>
  );
}
