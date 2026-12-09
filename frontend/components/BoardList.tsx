"use client";

import { Layers, Plus, RotateCw, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api, type BoardSummary } from "@/lib/api";
import type { Board } from "@/lib/board";
import { useAuth } from "./AppShell";
import { ErrorText, ghostButton, inputClass, labelClass, Modal, primaryButton } from "./ui";

export function BoardList() {
  const { user } = useAuth();
  const router = useRouter();
  const [boards, setBoards] = useState<BoardSummary[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [creating, setCreating] = useState(false);

  const load = useCallback(() => {
    api<BoardSummary[]>("/api/boards").then(
      (data) => {
        setBoards(data);
        setLoadFailed(false);
      },
      () => setLoadFailed(true),
    );
  }, []);

  useEffect(load, [load]);

  const owned = boards?.filter((board) => board.role === "owner") ?? [];
  const shared = boards?.filter((board) => board.role === "member") ?? [];

  return (
    <main className="flex-1 overflow-y-auto">
      <div className="mx-auto max-w-6xl px-6 py-10">
        <header className="flex flex-wrap items-end justify-between gap-4 border-b-2 border-accent pb-6">
          <div>
            <p className="text-sm font-medium text-primary">Welcome back, {user.display_name}</p>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight text-navy">Your boards</h1>
          </div>
          <button type="button" className={primaryButton} onClick={() => setCreating(true)}>
            <Plus aria-hidden className="size-4" />
            New board
          </button>
        </header>

        {loadFailed ? (
          <div className="mt-16 flex flex-col items-center gap-3 text-center">
            <p role="alert" className="text-lg font-semibold text-navy">
              Could not load your boards.
            </p>
            <button type="button" className={primaryButton} onClick={load}>
              <RotateCw aria-hidden className="size-4" />
              Retry
            </button>
          </div>
        ) : null}

        {boards && boards.length === 0 ? (
          <div className="mt-16 flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-navy/10 px-6 py-16 text-center">
            <Layers aria-hidden className="size-10 text-primary" />
            <p className="text-lg font-semibold text-navy">No boards yet</p>
            <p className="max-w-sm text-sm text-muted">
              Create a board to start planning, or ask a teammate to share one with you.
            </p>
            <button type="button" className={`${primaryButton} mt-2`} onClick={() => setCreating(true)}>
              <Plus aria-hidden className="size-4" />
              Create your first board
            </button>
          </div>
        ) : null}

        {owned.length > 0 ? <BoardGrid title="My boards" boards={owned} /> : null}
        {shared.length > 0 ? <BoardGrid title="Shared with me" boards={shared} /> : null}
      </div>
      {creating ? (
        <NewBoardDialog
          onClose={() => setCreating(false)}
          onCreated={(board) => router.push(`/boards/${board.id}`)}
        />
      ) : null}
    </main>
  );
}

function BoardGrid({ title, boards }: { title: string; boards: BoardSummary[] }) {
  return (
    <section className="mt-10">
      <h2 className="mb-4 text-xs font-semibold tracking-wider text-muted uppercase">{title}</h2>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {boards.map((board) => (
          <li key={board.id}>
            <Link
              href={`/boards/${board.id}`}
              data-testid={`board-${board.id}`}
              className="group relative flex h-full flex-col overflow-hidden rounded-2xl bg-white p-5 pt-6 shadow-[0_1px_2px_rgba(3,33,71,0.06),0_8px_24px_rgba(3,33,71,0.05)] ring-1 ring-navy/8 transition hover:-translate-y-0.5 hover:shadow-[0_4px_8px_rgba(3,33,71,0.08),0_16px_40px_rgba(3,33,71,0.10)] focus-visible:outline-2 focus-visible:outline-primary"
            >
              <span aria-hidden className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-primary via-secondary to-accent" />
              <h3 className="text-lg font-semibold tracking-tight text-navy group-hover:text-primary">{board.name}</h3>
              <p className="mt-1 line-clamp-2 min-h-10 text-sm text-muted">
                {board.description || "No description"}
              </p>
              <div className="mt-5 flex items-center gap-4 text-xs font-medium text-muted">
                <span className="flex items-center gap-1.5">
                  <Layers aria-hidden className="size-3.5" />
                  {board.card_count} {board.card_count === 1 ? "card" : "cards"}
                </span>
                <span className="flex items-center gap-1.5">
                  <Users aria-hidden className="size-3.5" />
                  {board.member_count} {board.member_count === 1 ? "person" : "people"}
                </span>
                {board.role === "member" ? <span className="ml-auto text-primary">by {board.owner_name}</span> : null}
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function NewBoardDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (board: Board) => void }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      onCreated(await api<Board>("/api/boards", "POST", { name, description }));
    } catch (failure) {
      setError((failure as Error).message);
      setBusy(false);
    }
  }

  return (
    <Modal title="New board" onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <label htmlFor="board-name" className={labelClass}>
            Name
          </label>
          <input
            id="board-name"
            autoFocus
            required
            maxLength={60}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. Q3 Roadmap"
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="board-description" className={labelClass}>
            Description
          </label>
          <textarea
            id="board-description"
            rows={3}
            maxLength={2000}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="What is this board for?"
            className={inputClass}
          />
        </div>
        <p className="text-xs text-muted">New boards start with Backlog, Ready, In Progress, Review, and Done.</p>
        <ErrorText>{error}</ErrorText>
        <div className="flex justify-end gap-2">
          <button type="button" className={ghostButton} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" disabled={busy} className={primaryButton}>
            Create board
          </button>
        </div>
      </form>
    </Modal>
  );
}
