"use client";

import { Trash2 } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { api, type Comment } from "@/lib/api";
import { PRIORITIES, type Card, type CardChanges, type Member, type Priority } from "@/lib/board";
import { useAuth } from "./AppShell";
import { Avatar, ErrorText, ghostButton, inputClass, labelClass, Modal, primaryButton } from "./ui";

type CardDialogProps = {
  card: Card;
  columnName: string;
  members: Member[];
  onSave: (changes: CardChanges) => void;
  onDelete: () => void;
  onCommentsChanged: (count: number) => void;
  onClose: () => void;
};

export function CardDialog({
  card,
  columnName,
  members,
  onSave,
  onDelete,
  onCommentsChanged,
  onClose,
}: CardDialogProps) {
  const [title, setTitle] = useState(card.title);
  const [details, setDetails] = useState(card.details);
  const [priority, setPriority] = useState<Priority>(card.priority);
  const [due, setDue] = useState(card.due_date ?? "");
  const [assignee, setAssignee] = useState(card.assignee_id ?? "");

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const next: CardChanges = {
      title: title.trim(),
      details: details.trim(),
      priority,
      due_date: due || null,
      assignee_id: assignee || null,
    };
    const changes = Object.fromEntries(
      Object.entries(next).filter(([key, value]) => card[key as keyof CardChanges] !== value),
    ) as CardChanges;
    if (Object.keys(changes).length > 0) onSave(changes);
    onClose();
  }

  return (
    <Modal title="Edit card" onClose={onClose} wide>
      <p className="-mt-2 mb-4 text-xs text-muted">
        In <span className="font-semibold text-primary">{columnName}</span>
      </p>
      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <label htmlFor="card-title" className={labelClass}>
            Title
          </label>
          <input
            id="card-title"
            required
            maxLength={200}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="card-details" className={labelClass}>
            Details
          </label>
          <textarea
            id="card-details"
            rows={4}
            maxLength={2000}
            value={details}
            onChange={(event) => setDetails(event.target.value)}
            placeholder="Add more context"
            className={inputClass}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="card-priority" className={labelClass}>
              Priority
            </label>
            <select
              id="card-priority"
              value={priority}
              onChange={(event) => setPriority(event.target.value as Priority)}
              className={`${inputClass} capitalize`}
            >
              {PRIORITIES.map((value) => (
                <option key={value} value={value}>
                  {value[0].toUpperCase() + value.slice(1)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="card-due" className={labelClass}>
              Due date
            </label>
            <input
              id="card-due"
              type="date"
              value={due}
              onChange={(event) => setDue(event.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="card-assignee" className={labelClass}>
              Assignee
            </label>
            <select
              id="card-assignee"
              value={assignee}
              onChange={(event) => setAssignee(event.target.value)}
              className={inputClass}
            >
              <option value="">Unassigned</option>
              {members.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.display_name}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={onDelete}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-red-600 transition hover:bg-red-50"
          >
            <Trash2 aria-hidden className="size-4" />
            Delete card
          </button>
          <div className="flex gap-2">
            <button type="button" className={ghostButton} onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className={primaryButton}>
              Save changes
            </button>
          </div>
        </div>
      </form>
      <Comments cardId={card.id} onChanged={onCommentsChanged} />
    </Modal>
  );
}

function Comments({ cardId, onChanged }: { cardId: string; onChanged: (count: number) => void }) {
  const { user } = useAuth();
  const [comments, setComments] = useState<Comment[] | null>(null);
  const [body, setBody] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    api<Comment[]>(`/api/cards/${cardId}/comments`).then(
      (data) => active && setComments(data),
      () => active && setError("Could not load comments."),
    );
    return () => {
      active = false;
    };
  }, [cardId]);

  async function change(request: Promise<Comment[]>) {
    try {
      const data = await request;
      setComments(data);
      setError("");
      onChanged(data.length);
      return true;
    } catch (failure) {
      setError((failure as Error).message);
      return false;
    }
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!body.trim()) return;
    if (await change(api<Comment[]>(`/api/cards/${cardId}/comments`, "POST", { body }))) setBody("");
  }

  return (
    <section className="mt-6 border-t border-navy/8 pt-5" aria-label="Comments">
      <h3 className="mb-3 text-sm font-semibold text-navy">
        Comments {comments ? <span className="text-muted">({comments.length})</span> : null}
      </h3>
      <ul className="space-y-3">
        {comments?.map((comment) => (
          <li key={comment.id} className="flex gap-3">
            <Avatar id={comment.user_id} name={comment.author} />
            <div className="min-w-0 flex-1 rounded-xl bg-background px-3.5 py-2.5 ring-1 ring-navy/5">
              <div className="flex items-center gap-2 text-xs">
                <span className="font-semibold text-navy">{comment.author}</span>
                <time className="text-muted" dateTime={comment.created_at}>
                  {new Date(comment.created_at).toLocaleString("en-US", {
                    month: "short",
                    day: "numeric",
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </time>
                {comment.user_id === user.id ? (
                  <button
                    type="button"
                    className="ml-auto text-muted transition hover:text-red-600"
                    onClick={() => void change(api<Comment[]>(`/api/comments/${comment.id}`, "DELETE"))}
                  >
                    Delete
                  </button>
                ) : null}
              </div>
              <p className="mt-1 text-sm whitespace-pre-wrap text-navy/85">{comment.body}</p>
            </div>
          </li>
        ))}
      </ul>
      <form onSubmit={onSubmit} className="mt-4 flex gap-2">
        <textarea
          aria-label="New comment"
          rows={1}
          maxLength={2000}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          placeholder="Write a comment"
          className={`${inputClass} min-h-10 resize-y`}
        />
        <button type="submit" className={`${primaryButton} shrink-0 self-start`}>
          Comment
        </button>
      </form>
      <div className="mt-2">
        <ErrorText>{error}</ErrorText>
      </div>
    </section>
  );
}
