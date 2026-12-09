"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { initials } from "@/lib/board";

export const inputClass =
  "w-full rounded-lg border border-navy/12 bg-white px-3 py-2 text-sm text-navy outline-none transition placeholder:text-muted focus:border-primary focus:ring-3 focus:ring-primary/15 disabled:bg-background";

export const primaryButton =
  "inline-flex items-center justify-center gap-1.5 rounded-lg bg-secondary px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-[#5e2e75] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-secondary disabled:opacity-50";

export const ghostButton =
  "inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-navy/80 ring-1 ring-navy/10 transition hover:bg-navy/5 focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50";

export const dangerButton =
  "inline-flex items-center justify-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600";

export const labelClass = "mb-1.5 block text-xs font-semibold tracking-wide text-muted uppercase";

const avatarColors = ["bg-primary", "bg-secondary", "bg-navy", "bg-[#b78607]"];

export function Avatar({ id, name, size = "md" }: { id: string; name: string; size?: "sm" | "md" }) {
  const hash = [...id].reduce((total, char) => total + char.charCodeAt(0), 0);
  return (
    <span
      title={name}
      aria-hidden
      className={`grid shrink-0 place-items-center rounded-full font-semibold text-white ring-2 ring-white ${
        avatarColors[hash % avatarColors.length]
      } ${size === "sm" ? "size-6 text-[10px]" : "size-8 text-xs"}`}
    >
      {initials(name)}
    </span>
  );
}

type ModalProps = {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
};

export function Modal({ title, onClose, children, wide = false }: ModalProps) {
  const titleId = useId();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-navy/40 p-4 backdrop-blur-[2px] sm:pt-[10vh]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`w-full ${wide ? "max-w-2xl" : "max-w-md"} rounded-2xl bg-white shadow-[0_24px_64px_rgba(3,33,71,0.25)] ring-1 ring-navy/10`}
      >
        <header className="flex items-center justify-between gap-4 border-b border-navy/8 px-6 py-4">
          <h2 id={titleId} className="text-lg font-semibold tracking-tight text-navy">
            {title}
          </h2>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="grid size-8 place-items-center rounded-lg text-muted transition hover:bg-navy/5 hover:text-navy"
          >
            <X aria-hidden className="size-4" />
          </button>
        </header>
        <div className="px-6 py-5">{children}</div>
      </div>
    </div>
  );
}

export type ConfirmRequest = {
  title: string;
  message: string;
  action: string;
  onConfirm: () => void | Promise<void>;
};

export function ConfirmDialog({ request, onClose }: { request: ConfirmRequest; onClose: () => void }) {
  const [error, setError] = useState("");
  return (
    <Modal title={request.title} onClose={onClose}>
      <p className="text-sm leading-6 text-navy/80">{request.message}</p>
      <div className="mt-3">
        <ErrorText>{error}</ErrorText>
      </div>
      <div className="mt-6 flex justify-end gap-2">
        <button type="button" className={ghostButton} onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          autoFocus
          className={dangerButton}
          onClick={async () => {
            try {
              await request.onConfirm();
              onClose();
            } catch (failure) {
              setError((failure as Error).message);
            }
          }}
        >
          {request.action}
        </button>
      </div>
    </Modal>
  );
}

type MenuItem = { label: string; onSelect: () => void; danger?: boolean; disabled?: boolean };

export function Menu({ label, icon, items }: { label: string; icon: ReactNode; items: MenuItem[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="grid size-8 place-items-center rounded-lg text-muted transition hover:bg-navy/5 hover:text-navy focus-visible:outline-2 focus-visible:outline-primary"
      >
        {icon}
      </button>
      {open ? (
        <div
          role="menu"
          className="absolute right-0 z-40 mt-1 min-w-44 overflow-hidden rounded-xl bg-white py-1 shadow-[0_12px_32px_rgba(3,33,71,0.18)] ring-1 ring-navy/10"
        >
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onClick={() => {
                setOpen(false);
                item.onSelect();
              }}
              className={`block w-full px-4 py-2 text-left text-sm transition hover:bg-navy/5 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent ${
                item.danger ? "text-red-600" : "text-navy"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function ErrorText({ children }: { children: ReactNode }) {
  return children ? (
    <p role="alert" className="text-sm font-medium text-red-600">
      {children}
    </p>
  ) : null;
}
