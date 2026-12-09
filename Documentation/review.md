# Code Review: Kanban MVP

Review date: 2026-12-08. All findings were fixed on the same day; see "Resolution" under each finding and the "Fix summary" at the end.

Scope: `backend/app/`, `frontend/components/`, `frontend/lib/`, `frontend/next.config.ts`, tests, `dev.sh`, `.gitignore`.

## Summary

The codebase is small and easy to read, and it is organized the way CLAUDE.md describes. The API contract is simple: every mutation returns the full board, and the client replaces its state with the response. The move, delete and rename semantics match between `lib/board.ts` and `db.py`.

The main weakness was error handling on the client. A failed or unreachable backend gave either a blank page or a board that no longer matched what was stored. There was also a possible race between overlapping requests, and some drag-and-drop placements could not be reached.

| Check | At review | After fixes |
| --- | --- | --- |
| Backend `pytest` | 8 passed | 14 passed |
| Frontend `npm test` (Vitest) | 9 passed | 24 passed |
| Playwright E2E | not run | 11 passed (5 consecutive full runs) |
| `npm run lint` | clean | clean |
| `tsc --noEmit` | not run | clean |
| `npm run build` | not run | succeeds |

## Findings

Findings are listed most severe first.

### 1. Error responses from the initial load crash or blank the page (medium) - Fixed

`frontend/components/Board.tsx`

The initial `fetch("/api/board")` never checked `response.ok` and had no `catch`. If the backend was down, the page showed only a header with no message. If the backend returned a JSON error body, `data.columns[0]` threw.

**Resolution:** `fetchBoard()` returns `null` on a non-OK response or a network error. The board then shows "Could not load the board." with a Retry button.

**Tests:**
- Vitest: "shows an error when the board cannot load and recovers on retry" and "shows an error when fetch itself rejects".
- E2E: "shows an error and retries when the board cannot load".

### 2. Failed mutations leave the optimistic state in place (medium) - Fixed

`frontend/components/Board.tsx`

`save()` returned silently when a request failed, so the optimistic change stayed on screen even though nothing was stored.

**Resolution:** When a save fails, the board is reloaded from the server. A message ("Your last change could not be saved. The board shows what is stored.") replaces the subtitle until the next successful save.

**Tests:**
- Vitest: "restores a card when the delete fails" and "reverts the column name when the rename fails".
- E2E: "restores the board when a save fails".

### 3. Out-of-order responses can overwrite newer state (low-medium) - Fixed

`frontend/components/Board.tsx`

Each response replaced the whole board, so a late, older snapshot could undo a newer change. For example, a deleted card could reappear.

**Resolution:** Mutations go through a promise queue, so they reach the server in order. A response is applied only when no later mutation is still pending, so an intermediate snapshot never overwrites an optimistic change that is still queued.

**Test:** Vitest "sends changes one at a time and ignores stale snapshots". It holds both requests, checks that the second is sent only after the first completes, and checks that the first response does not bring back the second card. Without the guard, this test fails.

### 4. Column name input does not sync with server state (low) - Fixed

`frontend/components/Column.tsx`

The input copied `column.name` into state once and never updated it afterwards.

**Resolution:** The input keeps a `draft` only while the user is editing. Otherwise it shows `column.name` from the board, so server responses and rollbacks are reflected.

**Test:** Vitest "reverts the column name when the rename fails".

### 5. Every blur sends a PATCH, even when the name is unchanged (low) - Fixed

`frontend/components/Column.tsx`

**Resolution:** `commitName` calls `onRename` only when the trimmed name is non-empty and different from the current name.

**Test:** Vitest "does not send a rename when the name is unchanged".

### 6. Some drop targets cannot be reached (low) - Fixed

`frontend/components/Board.tsx`, `frontend/lib/board.ts`

Dropping a card on the empty area of its own column did nothing. In another column, a card dropped onto a card always went before it.

**Resolution:** Placement logic moved into a pure function, `placeCard` in `lib/board.ts`:
- Within a column, the card takes the slot of the card it is dropped on, which matches the sortable animation.
- Dropping on a column, including the card's own column, appends the card.
- In another column, the card goes before or after the card it is dropped on, depending on whether the dragged card's center is above or below that card's center.

**Tests:**
- Vitest: five `placeCard` unit tests.
- E2E: "reorders a card within its column", "drops a card at the end of its own column" and "drops before or after a card in another column".

### 7. Drag and drop works only with a pointer (low, accessibility) - Fixed

`frontend/components/Board.tsx`, `frontend/components/Card.tsx`

**Resolution:**
- Added `KeyboardSensor` with `sortableKeyboardCoordinates`.
- Cards keep the attributes dnd-kit provides (`role="button"`, `aria-roledescription`, `aria-describedby`), so screen readers announce them as draggable.
- Space picks a card up, the arrow keys move it, and Space drops it.

**Tests:**
- Vitest: "exposes cards as keyboard-draggable".
- E2E: "moves a card with the keyboard".

### 8. `move_card` is not atomic across concurrent requests (low) - Fixed

`backend/app/db.py`

**Resolution:** Connections open in autocommit mode, and `session()` starts every request with `BEGIN IMMEDIATE` and ends with `COMMIT` or `ROLLBACK`. Concurrent writers now wait for each other instead of failing with "database is locked" or overwriting each other's changes.

**Tests:**
- `tests/test_db.py::test_concurrent_moves_keep_positions_consistent` runs 8 threads × 30 moves and checks that no thread errors and that every column's positions are `0..n-1`. With a plain deferred `BEGIN`, this test fails.
- `test_failed_session_rolls_back` checks that a failed session rolls back.

### 9. `move_card` rewrites every card on the board (nit) - Fixed

`backend/app/db.py`

**Resolution:** Only the source and destination columns are rewritten, and a same-column move rewrites its column once.

**Test:** `test_move_only_rewrites_the_source_and_destination_columns` checks this with `total_changes`.

### 10. Hard-coded frontend URL in the root redirect (nit) - Fixed

`backend/app/main.py`

**Resolution:** The redirect target comes from `KANBAN_FRONTEND_URL`, with `http://127.0.0.1:3000` as the default.

**Test:** The existing redirect test still passes.

### 11. Import from an internal dnd-kit path (nit) - Fixed

`frontend/components/Card.tsx`

**Resolution:** The types now come from `ReturnType<typeof useSortable>`, so there is no deep `dist/` import.

### 12. `dummy-data.ts` duplicates the seed data (nit) - Fixed

**Resolution:**
- `frontend/lib/dummy-data.ts` is deleted.
- The selected column starts as `""` and is set from the first board response.
- The component test has its own small fixture.
- The seed data now lives only in `backend/app/db.py`.

### 13. No input length limits (nit) - Fixed

`backend/app/main.py`, `frontend/components/Board.tsx`, `frontend/components/Column.tsx`

**Resolution:**
- The backend rejects a column name over 60 characters, a title over 200 or details over 2000 (422).
- The matching inputs have the same `maxLength`.

**Test:** `test_overlong_values_are_rejected`.

### 14. Clearing the add-card form before the save (nit) - Fixed

`frontend/components/Board.tsx`

**Resolution:** The form is cleared only after the server confirms the new card.

**Test:** Vitest "keeps the form filled when adding a card fails". The add-card test also checks that the form is cleared after a successful save.

## Tests

The gaps noted in the review are covered:

- **Backend 404 paths:** `test_unknown_ids_return_404` covers rename, add, delete, move of an unknown card, and move to an unknown column.
- **Out-of-range move:** `test_move_past_the_end_appends` (backend) and "clamps an out-of-range index to the end" (Vitest).
- **Unknown ids in `moveCard`:** "returns the same board for unknown ids".
- **Failure handling in `Board`:** six new Vitest tests (findings 1-5 and 14).
- **Reordering within a column:** covered by E2E.

The E2E run needs the Playwright Chromium browser (`npx playwright install chromium`). It was missing on this machine and was installed during the fixes.

## Documentation and config - Fixed

- AGENTS.md now says the app persists data through a FastAPI + SQLite backend. The contradicting note in CLAUDE.md is removed.
- CLAUDE.md describes the save queue, `placeCard`, `BEGIN IMMEDIATE`, the column-scoped move rewrite, and `KANBAN_FRONTEND_URL`.
- The README mentions `./dev.sh`.
- `cacheComponents` and `partialPrefetching` are removed from `next.config.ts`. The page renders entirely in the browser, and the build still succeeds.

## Fix summary

| File | Change |
| --- | --- |
| `backend/app/db.py` | Autocommit connections, `BEGIN IMMEDIATE` sessions, column-scoped move rewrite |
| `backend/app/main.py` | Length limits, `KANBAN_FRONTEND_URL` |
| `backend/tests/test_api.py` | 404, length-limit and out-of-range move tests |
| `backend/tests/test_db.py` | New: concurrency, rollback and rewrite-scope tests |
| `frontend/lib/board.ts` | New `placeCard` |
| `frontend/lib/board.test.ts` | `placeCard` and `moveCard` edge-case tests |
| `frontend/components/Board.tsx` | Load errors with Retry, save queue, stale-response guard, failure reload, keyboard sensor, form cleared after save |
| `frontend/components/Column.tsx` | Draft-based name input, no-op rename skipped, `maxLength` |
| `frontend/components/Card.tsx` | Keeps dnd-kit a11y attributes, public types only |
| `frontend/components/Board.test.tsx` | Own fixture, controllable fake API, failure and ordering tests |
| `frontend/e2e/board.spec.ts` | Six new E2E tests (placement, keyboard, load and save failures) |
| `frontend/lib/dummy-data.ts` | Deleted |
| `frontend/next.config.ts` | Unused options removed |
| `AGENTS.md`, `CLAUDE.md`, `README.md` | Documentation updates |
