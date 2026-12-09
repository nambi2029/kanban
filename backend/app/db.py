import hashlib
import hmac
import secrets
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta
from pathlib import Path

SCHEMA_VERSION = 2
SESSION_DAYS = 30
PRIORITIES = ("low", "medium", "high", "urgent")
DEFAULT_COLUMNS = ["Backlog", "Ready", "In Progress", "Review", "Done"]

DEFAULT_USER = ("user-default", "userid", "Default Admin", "password")

SEED_BOARDS = [
    ("board-launch", "Product Launch", "Ship the spring release on time."),
    ("board-website", "Website Refresh", "New marketing site and docs."),
]

SEED_COLUMNS = [
    ("col-backlog", "board-launch", "Backlog", 0),
    ("col-ready", "board-launch", "Ready", 1),
    ("col-progress", "board-launch", "In Progress", 2),
    ("col-review", "board-launch", "Review", 3),
    ("col-done", "board-launch", "Done", 4),
    ("col-web-todo", "board-website", "To Do", 0),
    ("col-web-doing", "board-website", "Doing", 1),
    ("col-web-done", "board-website", "Done", 2),
]

# id, column, title, details, priority, due date, assignee, position
SEED_CARDS = [
    ("card-brief", "col-backlog", "Draft launch brief",
     "Outline the story, audience, and success metric for the next release.",
     "high", "2027-01-15", "user-default", 0),
    ("card-notes", "col-backlog", "Collect competitor notes",
     "Capture three positioning differences worth responding to.",
     "low", None, None, 1),
    ("card-layout", "col-ready", "Design board layout",
     "Set column widths, card elevation, and the accent line.",
     "medium", None, "user-default", 0),
    ("card-dnd", "col-progress", "Build drag and drop",
     "Move cards across the five columns with the pointer.",
     "urgent", "2026-12-20", "user-default", 0),
    ("card-palette", "col-review", "Review color palette",
     "Check navy headings, blue labels, and purple actions.",
     "medium", None, None, 0),
    ("card-scaffold", "col-done", "Scaffold the app",
     "Next.js client is in place with dummy board data.",
     "medium", None, "user-default", 0),
    ("card-hero", "col-web-todo", "Write hero copy",
     "Headline, subhead, and primary call to action.",
     "high", "2027-01-08", None, 0),
    ("card-nav", "col-web-doing", "Rebuild navigation",
     "Collapse the menu to five top-level links.",
     "medium", None, "user-default", 0),
]

SEED_COMMENTS = [
    ("comment-1", "card-dnd", "user-default", "Keyboard support works too.", "2026-12-01T09:00:00+00:00"),
]

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    display_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    is_admin INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS boards (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS board_members (
    board_id TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (board_id, user_id)
);
CREATE TABLE IF NOT EXISTS columns (
    id TEXT PRIMARY KEY,
    board_id TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    position INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS cards (
    id TEXT PRIMARY KEY,
    column_id TEXT NOT NULL REFERENCES columns(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    details TEXT NOT NULL,
    priority TEXT NOT NULL DEFAULT 'medium',
    due_date TEXT,
    assignee_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    position INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS comments (
    id TEXT PRIMARY KEY,
    card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL
);
"""


def now() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def new_id() -> str:
    return str(uuid.uuid4())


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1)
    return f"{salt.hex()}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    salt, digest = stored.split("$")
    candidate = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=2**14, r=8, p=1)
    return hmac.compare_digest(candidate.hex(), digest)


def connect(db_path: str) -> sqlite3.Connection:
    Path(db_path).parent.mkdir(parents=True, exist_ok=True)
    # FastAPI may run a dependency and its endpoint on different worker threads.
    connection = sqlite3.connect(db_path, autocommit=True, check_same_thread=False)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    return connection


@contextmanager
def session(db_path: str):
    connection = connect(db_path)
    connection.execute("BEGIN IMMEDIATE")
    try:
        yield connection
        connection.execute("COMMIT")
    except Exception:
        connection.execute("ROLLBACK")
        raise
    finally:
        connection.close()


def seed(connection: sqlite3.Connection) -> None:
    user_id, username, display_name, password = DEFAULT_USER
    connection.execute(
        "INSERT INTO users (id, username, display_name, password_hash, is_admin, created_at)"
        " VALUES (?, ?, ?, ?, 1, ?)",
        (user_id, username, display_name, hash_password(password), now()),
    )
    connection.executemany(
        "INSERT INTO boards (id, owner_id, name, description, created_at) VALUES (?, ?, ?, ?, ?)",
        [(board_id, user_id, name, description, now()) for board_id, name, description in SEED_BOARDS],
    )
    connection.executemany(
        "INSERT INTO columns (id, board_id, name, position) VALUES (?, ?, ?, ?)",
        SEED_COLUMNS,
    )
    connection.executemany(
        "INSERT INTO cards (id, column_id, title, details, priority, due_date, assignee_id, position)"
        " VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        SEED_CARDS,
    )
    connection.executemany(
        "INSERT INTO comments (id, card_id, user_id, body, created_at) VALUES (?, ?, ?, ?, ?)",
        SEED_COMMENTS,
    )


def init_db(db_path: str) -> None:
    with session(db_path) as connection:
        if connection.execute("PRAGMA user_version").fetchone()[0] < SCHEMA_VERSION:
            # The single-board schema (version 0) held only demo data.
            connection.execute("DROP TABLE IF EXISTS cards")
            connection.execute("DROP TABLE IF EXISTS columns")
            connection.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")
        connection.executescript(SCHEMA)
        if connection.execute("SELECT COUNT(*) FROM users").fetchone()[0] == 0:
            seed(connection)


def reset_db(connection: sqlite3.Connection) -> None:
    for table in ("comments", "cards", "columns", "board_members", "boards", "sessions", "users"):
        connection.execute(f"DELETE FROM {table}")
    seed(connection)


# Users and sessions


def public_user(row: sqlite3.Row) -> dict:
    return {
        "id": row["id"],
        "username": row["username"],
        "display_name": row["display_name"],
        "is_admin": bool(row["is_admin"]),
    }


def get_user(connection: sqlite3.Connection, user_id: str) -> dict | None:
    row = connection.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    return public_user(row) if row else None


def authenticate(connection: sqlite3.Connection, username: str, password: str) -> dict | None:
    row = connection.execute("SELECT * FROM users WHERE username = ?", (username,)).fetchone()
    if row is None or not verify_password(password, row["password_hash"]):
        return None
    return public_user(row)


def create_session(connection: sqlite3.Connection, user_id: str) -> str:
    token = secrets.token_urlsafe(32)
    expires = (datetime.now(UTC) + timedelta(days=SESSION_DAYS)).isoformat(timespec="seconds")
    connection.execute(
        "INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)",
        (token, user_id, expires),
    )
    return token


def session_user(connection: sqlite3.Connection, token: str) -> dict | None:
    row = connection.execute(
        "SELECT users.* FROM sessions JOIN users ON users.id = sessions.user_id"
        " WHERE sessions.token = ? AND sessions.expires_at > ?",
        (token, now()),
    ).fetchone()
    return public_user(row) if row else None


def delete_session(connection: sqlite3.Connection, token: str) -> None:
    connection.execute("DELETE FROM sessions WHERE token = ?", (token,))


def list_users(connection: sqlite3.Connection) -> list[dict]:
    rows = connection.execute(
        "SELECT users.*, (SELECT COUNT(*) FROM boards WHERE owner_id = users.id) AS board_count"
        " FROM users ORDER BY username COLLATE NOCASE"
    ).fetchall()
    return [
        {**public_user(row), "created_at": row["created_at"], "board_count": row["board_count"]}
        for row in rows
    ]


def create_user(
    connection: sqlite3.Connection, username: str, display_name: str, password: str, is_admin: bool
) -> dict | None:
    if connection.execute("SELECT 1 FROM users WHERE username = ?", (username,)).fetchone():
        return None
    user_id = new_id()
    connection.execute(
        "INSERT INTO users (id, username, display_name, password_hash, is_admin, created_at)"
        " VALUES (?, ?, ?, ?, ?, ?)",
        (user_id, username, display_name, hash_password(password), int(is_admin), now()),
    )
    return get_user(connection, user_id)


def update_user(connection: sqlite3.Connection, user_id: str, changes: dict) -> dict | None:
    if get_user(connection, user_id) is None:
        return None
    if "display_name" in changes:
        connection.execute(
            "UPDATE users SET display_name = ? WHERE id = ?", (changes["display_name"], user_id)
        )
    if "is_admin" in changes:
        connection.execute("UPDATE users SET is_admin = ? WHERE id = ?", (int(changes["is_admin"]), user_id))
    if "password" in changes:
        set_password(connection, user_id, changes["password"])
    return get_user(connection, user_id)


def set_password(connection: sqlite3.Connection, user_id: str, password: str) -> None:
    connection.execute(
        "UPDATE users SET password_hash = ? WHERE id = ?", (hash_password(password), user_id)
    )


def check_password(connection: sqlite3.Connection, user_id: str, password: str) -> bool:
    row = connection.execute("SELECT password_hash FROM users WHERE id = ?", (user_id,)).fetchone()
    return verify_password(password, row["password_hash"])


def delete_user(connection: sqlite3.Connection, user_id: str) -> bool:
    return connection.execute("DELETE FROM users WHERE id = ?", (user_id,)).rowcount > 0


def user_directory(connection: sqlite3.Connection) -> list[dict]:
    rows = connection.execute(
        "SELECT id, username, display_name FROM users ORDER BY display_name COLLATE NOCASE"
    ).fetchall()
    return [dict(row) for row in rows]


# Boards and access


def board_role(connection: sqlite3.Connection, board_id: str, user_id: str) -> str | None:
    row = connection.execute(
        "SELECT owner_id = ? AS is_owner,"
        " EXISTS(SELECT 1 FROM board_members WHERE board_id = boards.id AND user_id = ?) AS is_member"
        " FROM boards WHERE id = ?",
        (user_id, user_id, board_id),
    ).fetchone()
    if row is None:
        return None
    if row["is_owner"]:
        return "owner"
    return "member" if row["is_member"] else None


def column_board(connection: sqlite3.Connection, column_id: str) -> str | None:
    row = connection.execute("SELECT board_id FROM columns WHERE id = ?", (column_id,)).fetchone()
    return row["board_id"] if row else None


def card_board(connection: sqlite3.Connection, card_id: str) -> str | None:
    row = connection.execute(
        "SELECT columns.board_id FROM cards JOIN columns ON columns.id = cards.column_id"
        " WHERE cards.id = ?",
        (card_id,),
    ).fetchone()
    return row["board_id"] if row else None


def board_people(connection: sqlite3.Connection, board_id: str) -> list[dict]:
    """The owner first, then members by name."""
    rows = connection.execute(
        "SELECT users.id, users.username, users.display_name, users.id = boards.owner_id AS is_owner"
        " FROM boards JOIN users ON users.id = boards.owner_id OR users.id IN"
        " (SELECT user_id FROM board_members WHERE board_id = boards.id)"
        " WHERE boards.id = ? ORDER BY is_owner DESC, users.display_name COLLATE NOCASE",
        (board_id,),
    ).fetchall()
    return [
        {"id": row["id"], "username": row["username"], "display_name": row["display_name"],
         "role": "owner" if row["is_owner"] else "member"}
        for row in rows
    ]


def list_boards(connection: sqlite3.Connection, user_id: str) -> list[dict]:
    rows = connection.execute(
        "SELECT boards.id, boards.name, boards.description, boards.created_at,"
        " boards.owner_id = :user AS is_owner, users.display_name AS owner_name,"
        " (SELECT COUNT(*) FROM cards JOIN columns ON columns.id = cards.column_id"
        "  WHERE columns.board_id = boards.id) AS card_count,"
        " (SELECT COUNT(*) FROM board_members WHERE board_id = boards.id) + 1 AS member_count"
        " FROM boards JOIN users ON users.id = boards.owner_id"
        " WHERE boards.owner_id = :user"
        " OR boards.id IN (SELECT board_id FROM board_members WHERE user_id = :user)"
        " ORDER BY boards.created_at, boards.name",
        {"user": user_id},
    ).fetchall()
    return [
        {
            "id": row["id"],
            "name": row["name"],
            "description": row["description"],
            "role": "owner" if row["is_owner"] else "member",
            "owner_name": row["owner_name"],
            "card_count": row["card_count"],
            "member_count": row["member_count"],
        }
        for row in rows
    ]


def create_board(connection: sqlite3.Connection, owner_id: str, name: str, description: str) -> str:
    board_id = new_id()
    connection.execute(
        "INSERT INTO boards (id, owner_id, name, description, created_at) VALUES (?, ?, ?, ?, ?)",
        (board_id, owner_id, name, description, now()),
    )
    connection.executemany(
        "INSERT INTO columns (id, board_id, name, position) VALUES (?, ?, ?, ?)",
        [(new_id(), board_id, column, position) for position, column in enumerate(DEFAULT_COLUMNS)],
    )
    return board_id


def update_board(connection: sqlite3.Connection, board_id: str, changes: dict) -> None:
    for field in ("name", "description"):
        if field in changes:
            connection.execute(f"UPDATE boards SET {field} = ? WHERE id = ?", (changes[field], board_id))


def delete_board(connection: sqlite3.Connection, board_id: str) -> None:
    connection.execute("DELETE FROM boards WHERE id = ?", (board_id,))


def add_member(connection: sqlite3.Connection, board_id: str, user_id: str) -> None:
    connection.execute(
        "INSERT OR IGNORE INTO board_members (board_id, user_id) VALUES (?, ?)", (board_id, user_id)
    )


def remove_member(connection: sqlite3.Connection, board_id: str, user_id: str) -> bool:
    removed = connection.execute(
        "DELETE FROM board_members WHERE board_id = ? AND user_id = ?", (board_id, user_id)
    ).rowcount
    # Cards on this board can only be assigned to people on it.
    connection.execute(
        "UPDATE cards SET assignee_id = NULL WHERE assignee_id = ? AND column_id IN"
        " (SELECT id FROM columns WHERE board_id = ?)",
        (user_id, board_id),
    )
    return removed > 0


def get_board(connection: sqlite3.Connection, board_id: str, user_id: str) -> dict:
    board = connection.execute("SELECT * FROM boards WHERE id = ?", (board_id,)).fetchone()
    columns = connection.execute(
        "SELECT id, name FROM columns WHERE board_id = ? ORDER BY position", (board_id,)
    ).fetchall()
    cards = connection.execute(
        "SELECT cards.*, (SELECT COUNT(*) FROM comments WHERE card_id = cards.id) AS comment_count"
        " FROM cards JOIN columns ON columns.id = cards.column_id"
        " WHERE columns.board_id = ? ORDER BY cards.position",
        (board_id,),
    ).fetchall()
    grouped: dict[str, list[dict]] = {column["id"]: [] for column in columns}
    for card in cards:
        grouped[card["column_id"]].append(
            {
                "id": card["id"],
                "title": card["title"],
                "details": card["details"],
                "priority": card["priority"],
                "due_date": card["due_date"],
                "assignee_id": card["assignee_id"],
                "comment_count": card["comment_count"],
            }
        )
    return {
        "id": board["id"],
        "name": board["name"],
        "description": board["description"],
        "role": board_role(connection, board_id, user_id),
        "members": board_people(connection, board_id),
        "columns": [
            {"id": column["id"], "name": column["name"], "cards": grouped[column["id"]]}
            for column in columns
        ],
    }


# Columns


def add_column(connection: sqlite3.Connection, board_id: str, name: str) -> str:
    position = connection.execute(
        "SELECT COALESCE(MAX(position), -1) + 1 FROM columns WHERE board_id = ?", (board_id,)
    ).fetchone()[0]
    column_id = new_id()
    connection.execute(
        "INSERT INTO columns (id, board_id, name, position) VALUES (?, ?, ?, ?)",
        (column_id, board_id, name, position),
    )
    return column_id


def rename_column(connection: sqlite3.Connection, column_id: str, name: str) -> None:
    connection.execute("UPDATE columns SET name = ? WHERE id = ?", (name, column_id))


def column_count(connection: sqlite3.Connection, board_id: str) -> int:
    return connection.execute("SELECT COUNT(*) FROM columns WHERE board_id = ?", (board_id,)).fetchone()[0]


def delete_column(connection: sqlite3.Connection, column_id: str) -> None:
    board_id = column_board(connection, column_id)
    connection.execute("DELETE FROM columns WHERE id = ?", (column_id,))
    reorder_columns(connection, board_id, [row["id"] for row in connection.execute(
        "SELECT id FROM columns WHERE board_id = ? ORDER BY position", (board_id,)
    )])


def move_column(connection: sqlite3.Connection, column_id: str, to_index: int) -> None:
    board_id = column_board(connection, column_id)
    ids = [row["id"] for row in connection.execute(
        "SELECT id FROM columns WHERE board_id = ? ORDER BY position", (board_id,)
    )]
    ids.remove(column_id)
    ids.insert(max(0, min(to_index, len(ids))), column_id)
    reorder_columns(connection, board_id, ids)


def reorder_columns(connection: sqlite3.Connection, board_id: str, ids: list[str]) -> None:
    connection.executemany(
        "UPDATE columns SET position = ? WHERE id = ?",
        [(position, column_id) for position, column_id in enumerate(ids)],
    )


# Cards


def add_card(connection: sqlite3.Connection, column_id: str, fields: dict) -> str:
    position = connection.execute(
        "SELECT COALESCE(MAX(position), -1) + 1 FROM cards WHERE column_id = ?",
        (column_id,),
    ).fetchone()[0]
    card_id = new_id()
    connection.execute(
        "INSERT INTO cards (id, column_id, title, details, priority, due_date, assignee_id, position)"
        " VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        (
            card_id,
            column_id,
            fields["title"],
            fields.get("details", ""),
            fields.get("priority", "medium"),
            fields.get("due_date"),
            fields.get("assignee_id"),
            position,
        ),
    )
    return card_id


def update_card(connection: sqlite3.Connection, card_id: str, changes: dict) -> None:
    for field in ("title", "details", "priority", "due_date", "assignee_id"):
        if field in changes:
            connection.execute(f"UPDATE cards SET {field} = ? WHERE id = ?", (changes[field], card_id))


def delete_card(connection: sqlite3.Connection, card_id: str) -> None:
    row = connection.execute(
        "SELECT column_id, position FROM cards WHERE id = ?",
        (card_id,),
    ).fetchone()
    connection.execute("DELETE FROM cards WHERE id = ?", (card_id,))
    connection.execute(
        "UPDATE cards SET position = position - 1 WHERE column_id = ? AND position > ?",
        (row["column_id"], row["position"]),
    )


def move_card(connection: sqlite3.Connection, card_id: str, to_column_id: str, to_index: int) -> None:
    """Both the card and the column must be on the same board; the caller checks."""
    source_id = connection.execute("SELECT column_id FROM cards WHERE id = ?", (card_id,)).fetchone()[0]

    def card_ids(column_id: str) -> list[str]:
        return [row["id"] for row in connection.execute(
            "SELECT id FROM cards WHERE column_id = ? ORDER BY position", (column_id,)
        )]

    source = card_ids(source_id)
    source.remove(card_id)
    destination = source if to_column_id == source_id else card_ids(to_column_id)
    destination.insert(max(0, min(to_index, len(destination))), card_id)
    for column_id, ids in {source_id: source, to_column_id: destination}.items():
        connection.executemany(
            "UPDATE cards SET column_id = ?, position = ? WHERE id = ?",
            [(column_id, position, item) for position, item in enumerate(ids)],
        )


# Comments


def list_comments(connection: sqlite3.Connection, card_id: str) -> list[dict]:
    rows = connection.execute(
        "SELECT comments.id, comments.body, comments.created_at, comments.user_id,"
        " users.display_name AS author FROM comments JOIN users ON users.id = comments.user_id"
        " WHERE card_id = ? ORDER BY comments.created_at, comments.rowid",
        (card_id,),
    ).fetchall()
    return [dict(row) for row in rows]


def add_comment(connection: sqlite3.Connection, card_id: str, user_id: str, body: str) -> None:
    connection.execute(
        "INSERT INTO comments (id, card_id, user_id, body, created_at) VALUES (?, ?, ?, ?, ?)",
        (new_id(), card_id, user_id, body, now()),
    )


def get_comment(connection: sqlite3.Connection, comment_id: str) -> sqlite3.Row | None:
    return connection.execute("SELECT * FROM comments WHERE id = ?", (comment_id,)).fetchone()


def delete_comment(connection: sqlite3.Connection, comment_id: str) -> None:
    connection.execute("DELETE FROM comments WHERE id = ?", (comment_id,))
