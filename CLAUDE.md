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
.venv/bin/pytest tests/test_api.py::test_name      # one test
```

Frontend (run from `frontend/`):

```bash
npm test                                  # Vitest unit/component tests
npx vitest run lib/board.test.ts -t "name" # one file / one test
npm run lint
npm run build
npx playwright test                       # E2E
npx playwright test -g "loads the dummy board"
```

Playwright starts its own backend and Next dev server (`reuseExistingServer: false`), so stop `dev.sh` first or the ports will clash. The E2E backend uses `backend/.e2e-kanban.db` with `KANBAN_TESTING=1`, which enables `POST /api/board/reset`; each test resets the board through it.

## Architecture

- `backend/app/main.py`: `create_app(db_path, testing)` builds the FastAPI app; tests construct it with a temp DB. Every mutating endpoint returns the full board JSON (`{columns: [{id, name, cards: [{id, title, details}]}]}`), so the client just replaces its state with the response. DB path comes from `KANBAN_DB` (default `backend/kanban.db`); `/` redirects to `KANBAN_FRONTEND_URL` (default `http://127.0.0.1:3000`).
- `backend/app/db.py`: raw `sqlite3`, two tables (`columns`, `cards`) ordered by integer `position`. Seed data (5 columns, dummy cards) is inserted when the DB is empty. `move_card` rewrites positions only in the source and destination columns.
- `frontend/next.config.ts` proxies `/api/*` to the backend at 127.0.0.1:8000, so the client always fetches relative `/api/...` URLs.
- `frontend/components/Board.tsx` is the only stateful component: fetches the board on mount, uses dnd-kit (`DndContext`, `closestCorners`, `DragOverlay`) for drag and drop, applies changes optimistically with the pure functions in `frontend/lib/board.ts`, then sends the API call and replaces state with the server response. `Column.tsx` and `Card.tsx` are presentational.
- `frontend/lib/board.ts` and `backend/app/db.py` implement the same move/delete/rename semantics; keep them in sync.
- Seed data lives only in `backend/app/db.py`.
- `Board.tsx` sends mutations one at a time through a queue and applies a response only when no later change is pending; a failed save reloads the board. `placeCard` in `lib/board.ts` decides where a dropped card lands.
- `session()` in `db.py` opens every connection with `BEGIN IMMEDIATE`, so concurrent writes are serialized.
- Colors from AGENTS.md are exposed as Tailwind theme tokens in `frontend/app/globals.css` (`accent`, `primary`, `secondary`, `navy`, `muted`).
- E2E tests locate elements by `data-testid` (`card-<id>`, `column-<id>`).
