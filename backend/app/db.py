import sqlite3
import uuid
from contextlib import contextmanager
from pathlib import Path

SEED_COLUMNS = [
    ("col-backlog", "Backlog", 0),
    ("col-ready", "Ready", 1),
    ("col-progress", "In Progress", 2),
    ("col-review", "Review", 3),
    ("col-done", "Done", 4),
]

SEED_CARDS = [
    (
        "card-brief",
        "col-backlog",
        "Draft launch brief",
        "Outline the story, audience, and success metric for the next release.",
        0,
    ),
    (
        "card-notes",
        "col-backlog",
        "Collect competitor notes",
        "Capture three positioning differences worth responding to.",
        1,
    ),
    (
        "card-layout",
        "col-ready",
        "Design board layout",
        "Set column widths, card elevation, and the accent line.",
        0,
    ),
    (
        "card-dnd",
        "col-progress",
        "Build drag and drop",
        "Move cards across the five columns with the pointer.",
        0,
    ),
    (
        "card-palette",
        "col-review",
        "Review color palette",
        "Check navy headings, blue labels, and purple actions.",
        0,
    ),
    (
        "card-scaffold",
        "col-done",
        "Scaffold the app",
        "Next.js client is in place with dummy board data.",
        0,
    ),
]


def connect(db_path: str) -> sqlite3.Connection:
    Path(db_path).parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(db_path, autocommit=True)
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
    connection.executemany(
        "INSERT INTO columns (id, name, position) VALUES (?, ?, ?)",
        SEED_COLUMNS,
    )
    connection.executemany(
        "INSERT INTO cards (id, column_id, title, details, position) VALUES (?, ?, ?, ?, ?)",
        SEED_CARDS,
    )


def init_db(db_path: str) -> None:
    with session(db_path) as connection:
        connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS columns (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                position INTEGER NOT NULL UNIQUE
            );
            CREATE TABLE IF NOT EXISTS cards (
                id TEXT PRIMARY KEY,
                column_id TEXT NOT NULL REFERENCES columns(id),
                title TEXT NOT NULL,
                details TEXT NOT NULL,
                position INTEGER NOT NULL
            );
            """
        )
        count = connection.execute("SELECT COUNT(*) FROM columns").fetchone()[0]
        if count == 0:
            seed(connection)


def reset_db(connection: sqlite3.Connection) -> None:
    connection.execute("DELETE FROM cards")
    connection.execute("DELETE FROM columns")
    seed(connection)


def get_board(connection: sqlite3.Connection) -> dict:
    columns = connection.execute("SELECT id, name FROM columns ORDER BY position").fetchall()
    cards = connection.execute(
        "SELECT id, column_id, title, details FROM cards ORDER BY position"
    ).fetchall()
    grouped: dict[str, list[dict]] = {column["id"]: [] for column in columns}
    for card in cards:
        grouped[card["column_id"]].append(
            {"id": card["id"], "title": card["title"], "details": card["details"]}
        )
    return {
        "columns": [
            {"id": column["id"], "name": column["name"], "cards": grouped[column["id"]]}
            for column in columns
        ]
    }


def rename_column(connection: sqlite3.Connection, column_id: str, name: str) -> bool:
    updated = connection.execute(
        "UPDATE columns SET name = ? WHERE id = ?",
        (name, column_id),
    )
    return updated.rowcount > 0


def add_card(connection: sqlite3.Connection, column_id: str, title: str, details: str) -> str | None:
    column = connection.execute("SELECT id FROM columns WHERE id = ?", (column_id,)).fetchone()
    if column is None:
        return None
    position = connection.execute(
        "SELECT COALESCE(MAX(position), -1) + 1 FROM cards WHERE column_id = ?",
        (column_id,),
    ).fetchone()[0]
    card_id = str(uuid.uuid4())
    connection.execute(
        "INSERT INTO cards (id, column_id, title, details, position) VALUES (?, ?, ?, ?, ?)",
        (card_id, column_id, title, details, position),
    )
    return card_id


def delete_card(connection: sqlite3.Connection, card_id: str) -> bool:
    row = connection.execute(
        "SELECT column_id, position FROM cards WHERE id = ?",
        (card_id,),
    ).fetchone()
    if row is None:
        return False
    connection.execute("DELETE FROM cards WHERE id = ?", (card_id,))
    connection.execute(
        "UPDATE cards SET position = position - 1 WHERE column_id = ? AND position > ?",
        (row["column_id"], row["position"]),
    )
    return True


def move_card(connection: sqlite3.Connection, card_id: str, to_column_id: str, to_index: int) -> bool:
    board = get_board(connection)
    destination = next((column for column in board["columns"] if column["id"] == to_column_id), None)
    if destination is None:
        return False

    source = next(
        (column for column in board["columns"] if any(item["id"] == card_id for item in column["cards"])),
        None,
    )
    if source is None:
        return False
    card = next(item for item in source["cards"] if item["id"] == card_id)
    source["cards"].remove(card)

    index = max(0, min(to_index, len(destination["cards"])))
    destination["cards"].insert(index, card)
    for column in {source["id"]: source, destination["id"]: destination}.values():
        for position, item in enumerate(column["cards"]):
            connection.execute(
                "UPDATE cards SET column_id = ?, position = ? WHERE id = ?",
                (column["id"], position, item["id"]),
            )
    return True
