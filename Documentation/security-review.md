# Security Review: Kanban MVP

Date: 2026-12-09
Scope: `backend/app/`, `frontend/` (app code, `next.config.ts`, dependencies), `dev.sh`, `.gitignore`.
This is a report only. No code was changed during this review.

## Method

- I read the backend and frontend code.
- I ran `npm audit` on the frontend dependencies, both with and without the dev dependencies.
- I sent test requests to a throwaway copy of the backend, using a temporary database and `KANBAN_TESTING=1`. They checked:
  - which request content types the endpoints accept;
  - how CORS preflight requests are answered;
  - how the server handles the `Host` header;
  - whether the API docs can be reached.

## Summary

There are no high or critical issues. Both servers listen only on `127.0.0.1`, so all of the risks below assume the app stays on your own machine. Most of them become more serious if the app is ever exposed on a network.

| # | Finding | Severity |
| --- | --- | --- |
| 1 | DNS rebinding can read and change the board | Low-medium |
| 2 | No authentication; binding beyond localhost exposes everything | Low (by design) |
| 3 | The test-only reset endpoint can be triggered from another site | Low (test mode only) |
| 4 | API docs are publicly reachable | Informational |
| 5 | Python dependencies are not pinned | Low |
| 6 | No limit on the number of cards | Low |
| 7 | Development servers only | Informational |

## Findings

### 1. DNS rebinding can read and change the board (low-medium)

`backend/app/main.py`

The backend accepts any `Host` header. A request with `Host: attacker.example` returned 200.

A malicious website can point its own domain at `127.0.0.1`. This is called DNS rebinding. Your browser then treats requests to `localhost:8000`, or to `localhost:3000` through the proxy, as same-origin for that site. While the servers are running, such a page could read every card and rename, add, move or delete them.

**Recommendation:** add `TrustedHostMiddleware` with `allowed_hosts=["127.0.0.1", "localhost"]` in `create_app`.

### 2. No authentication; binding beyond localhost exposes everything (low, by design)

`dev.sh`

AGENTS.md rules out user management for the MVP, so having no authentication is expected. However, nothing prevents someone from changing `--host 127.0.0.1` to `0.0.0.0` in `dev.sh` or in a deployment. If that happens, anyone on the network can edit the board.

**Recommendation:** document this in `dev.sh` and the README. Add authentication before any deployment that is reachable from a network.

### 3. The test-only reset endpoint can be triggered from another site (low, test mode only)

`backend/app/main.py`

`POST /api/board/reset` takes no request body, so a plain cross-site form post can call it. A request with `Content-Type: text/plain` returned 200.

While `KANBAN_TESTING=1` is set, any website you visit could wipe the board. Only the Playwright config sets this flag, and it uses its own `.e2e-kanban.db`.

The normal endpoints are protected:

- POST requests with non-JSON content types are rejected with 422. This includes `text/plain` and `application/x-www-form-urlencoded`.
- Cross-origin DELETE and PATCH preflight requests get no CORS approval. The OPTIONS request returned 405 with no `Access-Control-Allow-Origin` header.

**Recommendation:** keep `KANBAN_TESTING` out of `dev.sh` and out of any deployment, or require a JSON body on the reset endpoint.

### 4. API docs are publicly reachable (informational)

`backend/app/main.py`

`/docs` and `/openapi.json` both return 200 and describe every endpoint. This is harmless for local use.

**Recommendation:** if the app is deployed, turn them off with `FastAPI(docs_url=None, redoc_url=None, openapi_url=None)`.

### 5. Python dependencies are not pinned (low, supply chain)

`backend/requirements.txt`

`fastapi`, `uvicorn`, `httpx` and `pytest` are listed without versions or hashes, so every install picks up whatever is newest. `pytest` and `httpx` are only used by the tests but are installed with the app. The versions installed at the time of this review were:

| Package | Version |
| --- | --- |
| fastapi | 0.165.2 |
| starlette | 1.10.0 |
| uvicorn | 0.56.0 |
| pydantic | 2.14.4 |
| httpx | 0.29.0 |

The frontend has `package-lock.json`, and `npm audit` found 0 vulnerabilities, including in dev dependencies.

**Recommendation:** pin the backend versions, for example with `pip freeze` or `uv lock`, and move the test tools into a separate dev requirements file.

### 6. No limit on the number of cards (low)

`backend/app/main.py`, `backend/app/db.py`

Each field has a maximum length (name 60, title 200, details 2000), but the number of cards is unlimited. A local script, or a page using finding 1, could fill the disk.

**Recommendation:** this is not worth fixing for a local single-user app. Add a card limit or rate limiting if the app is ever deployed.

### 7. Development servers only (informational)

`dev.sh`

`dev.sh` runs `next dev` and uvicorn with default settings. That is fine for local use, but it is not a production setup: it has no security headers, such as CSP or `X-Frame-Options`, and no HTTPS.

**Recommendation:** for a deployment, use `next build` and `next start` behind a reverse proxy that handles TLS and sets security headers.

## Checked and found fine

- **SQL injection:** every query in `db.py` uses `?` parameters. No SQL is built with string formatting.
- **XSS:** React escapes card titles and details. The app code has no `dangerouslySetInnerHTML`, `innerHTML` or `eval`.
- **Input validation:** Pydantic models enforce length limits and `index >= 0`. Unknown ids return 404.
- **Secrets:** git tracks no `.db` or `.env` files. `.gitignore` covers `*.db`, `.env*` and `.venv/`.
- **Error responses:** they do not leak stack traces or internal details.
- **Proxy:** `next.config.ts` forwards only `/api/*`, and only to `127.0.0.1:8000`.
- **Network binding:** both servers listen only on `127.0.0.1`.

## Recommended order

1. Finding 1: add `TrustedHostMiddleware`. This is a one-line fix and closes the only way a remote site could reach the board during normal use.
2. Finding 5: pin the backend dependencies.
3. Findings 2, 3, 4 and 7: handle them before any deployment beyond localhost.
