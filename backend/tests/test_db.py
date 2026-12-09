import sqlite3
import threading

from app.db import (
    add_card,
    hash_password,
    init_db,
    move_card,
    session,
    verify_password,
)


def positions(db_path):
    with session(db_path) as connection:
        rows = connection.execute("SELECT column_id, position FROM cards ORDER BY column_id, position").fetchall()
    grouped: dict[str, list[int]] = {}
    for row in rows:
        grouped.setdefault(row["column_id"], []).append(row["position"])
    return grouped


def test_password_hashes_are_salted_and_verifiable():
    first, second = hash_password("password"), hash_password("password")
    assert first != second
    assert verify_password("password", first)
    assert not verify_password("Password", first)


def test_passwords_are_not_stored_in_plain_text(db_path):
    init_db(db_path)
    with session(db_path) as connection:
        stored = connection.execute("SELECT password_hash FROM users").fetchone()[0]
    assert "password" not in stored


def test_init_is_idempotent(db_path):
    init_db(db_path)
    init_db(db_path)
    with session(db_path) as connection:
        assert connection.execute("SELECT COUNT(*) FROM users").fetchone()[0] == 1
        assert connection.execute("SELECT COUNT(*) FROM boards").fetchone()[0] == 2


def test_upgrades_a_single_board_database(db_path):
    legacy = sqlite3.connect(db_path)
    legacy.executescript(
        "CREATE TABLE columns (id TEXT PRIMARY KEY, name TEXT NOT NULL, position INTEGER NOT NULL UNIQUE);"
        "CREATE TABLE cards (id TEXT PRIMARY KEY, column_id TEXT, title TEXT, details TEXT, position INTEGER);"
        "INSERT INTO columns VALUES ('col-x', 'Old', 0);"
    )
    legacy.close()
    init_db(db_path)
    with session(db_path) as connection:
        assert connection.execute("PRAGMA user_version").fetchone()[0] == 2
        assert connection.execute("SELECT COUNT(*) FROM columns WHERE id = 'col-x'").fetchone()[0] == 0
        assert connection.execute("SELECT COUNT(*) FROM columns").fetchone()[0] == 8


def test_move_only_rewrites_the_source_and_destination_columns(db_path):
    init_db(db_path)
    with session(db_path) as connection:
        before = connection.total_changes
        move_card(connection, "card-brief", "col-ready", 0)
        # Backlog keeps 1 card, Ready ends with 2: three rows rewritten.
        assert connection.total_changes - before == 3


def test_failed_session_rolls_back(db_path):
    init_db(db_path)
    try:
        with session(db_path) as connection:
            add_card(connection, "col-done", {"title": "Lost"})
            raise RuntimeError("boom")
    except RuntimeError:
        pass
    with session(db_path) as connection:
        assert connection.execute("SELECT COUNT(*) FROM cards WHERE title = 'Lost'").fetchone()[0] == 0


def test_concurrent_moves_keep_positions_dense(db_path):
    init_db(db_path)
    errors: list[Exception] = []

    def worker(card_id, column_id):
        try:
            for index in range(10):
                with session(db_path) as connection:
                    move_card(connection, card_id, column_id, index % 3)
        except Exception as error:  # noqa: BLE001
            errors.append(error)

    threads = [
        threading.Thread(target=worker, args=("card-brief", "col-done")),
        threading.Thread(target=worker, args=("card-notes", "col-done")),
        threading.Thread(target=worker, args=("card-layout", "col-backlog")),
    ]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    assert errors == []
    for column_positions in positions(db_path).values():
        assert column_positions == list(range(len(column_positions)))
