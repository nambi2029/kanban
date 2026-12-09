# Kanban Studio

Project management with Kanban boards: sign-in, user administration, multiple shared boards, cards with priority, due date, assignee, and comments.

Sign in with username `userid` and password `password` (an admin). Change the password from the Account page.

## Run

After the setup below, `./dev.sh` from the repo root starts both servers. To run them separately, use two terminals:

```bash
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000
```

```bash
cd frontend
npm install
npm run dev
```

Open http://127.0.0.1:3000. Port 8000 is the API; a request to its root redirects to the app.

```bash
# backend
.venv/bin/pytest --cov=app

# frontend
npm run coverage
npx playwright test
```
