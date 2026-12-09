# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Project requirements, color scheme and coding standards live in AGENTS.md and apply here:

@AGENTS.md

Next.js in `frontend/` is a newer version than your training data (16.x, React 19, Tailwind 4 via the Turbopack loader). Read `frontend/AGENTS.md` and the guides in `frontend/node_modules/next/dist/docs/` before writing Next.js code. `next dev` rewrites `frontend/AGENTS.md`; leave that block alone.

## Commands

Setup:

```bash
cd backend && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
cd frontend && npm install
```

Run both servers (API on 127.0.0.1:8000, web on 127.0.0.1:3000): `./dev.sh` from the repo root.

Backend (run from `backend/`):

```bash
.venv/bin/pytest                                   # all tests
.venv/bin/pytest --cov=app                         # with coverage
.venv/bin/pytest tests/test_cards.py::test_name     # one test
```

Frontend (run from `frontend/`):

```bash
npm test                                  # Vitest unit/component tests
npm run coverage                          # with coverage
npx vitest run lib/board.test.ts -t "name" # one file / one test
npm run lint
npm run build
npx playwright test                       # E2E
npx playwright test -g "lists the seeded boards"
```

Playwright starts its own backend and Next dev server (`reuseExistingServer: false`), so stop `dev.sh` first or the ports will clash. The E2E backend uses `backend/.e2e-kanban.db` with `KANBAN_TESTING=1`, which enables `POST /api/reset`; each test resets the data through it.

## Architecture

- `backend/app/main.py`: `create_app(db_path, testing)` builds the FastAPI app; tests construct it with a temp DB. Each request gets one connection from the `connection` dependency (a `BEGIN IMMEDIATE` transaction, rolled back on error). `current_user` reads the `kanban_session` cookie; `admin_user` requires an admin. Board-scoped routes resolve their board via `require_board` and answer 404 when the user is neither owner nor member, so ids do not leak. Every board mutation returns the full board JSON so the client replaces its state with the response.
- `backend/app/db.py`: raw `sqlite3`. Tables: `users`, `sessions`, `boards`, `board_members`, `columns`, `cards`, `comments`, all with `ON DELETE CASCADE`. `PRAGMA user_version` is the schema version; an older database has its demo tables dropped and reseeded. Seed data (admin `userid`/`password`, two boards) lives only here.
- `/api/reset` exists only with `KANBAN_TESTING=1`; it reseeds and clears all sessions.
- `frontend/next.config.ts` proxies `/api/*` to the backend at 127.0.0.1:8000, so the client fetches relative URLs and the session cookie is same-origin.
- `frontend/lib/api.ts`: `api()` wraps fetch and throws `ApiError`; a 401 dispatches `UNAUTHORIZED_EVENT`, which `AppShell` turns into a redirect to `/login`.
- `frontend/app/(app)/layout.tsx` wraps signed-in pages in `AppShell`, which loads `/api/auth/me` and provides `useAuth()`. `/login` sits outside the group.
- `frontend/components/Board.tsx` is the stateful board screen: dnd-kit drag and drop, optimistic updates with the pure functions in `frontend/lib/board.ts`, a mutation queue that applies a response only when no later change is pending, and a reload after a failed save. Dragging is disabled while a filter is active. `lib/board.ts` and `db.py` implement the same move/delete semantics; keep them in sync.
- Colors from AGENTS.md are Tailwind theme tokens in `frontend/app/globals.css` (`accent`, `primary`, `secondary`, `navy`, `muted`). Shared UI pieces (`Modal`, `Menu`, `ConfirmDialog`, `Avatar`, button classes) are in `components/ui.tsx`.
- Tests: `backend/tests/conftest.py` has `client` (signed-in admin) and `make_user` fixtures. Frontend component tests use `test/utils.tsx` (`mockFetch`, `renderAs`, `seedBoard`); `next/navigation` is mocked in `vitest.setup.ts`. E2E tests sign in through the API (`e2e/helpers.ts`) and locate elements by role or `data-testid` (`card-<id>`, `column-<id>`, `board-<id>`, `user-<username>`).
- Playwright runs with one worker because every test resets the shared E2E database.
