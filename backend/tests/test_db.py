import threading

from app.db import add_card, get_board, init_db, move_card, session


def positions(db_path):
    with session(db_path) as connection:
        rows = connection.execute("SELECT column_id, position FROM cards ORDER BY column_id, position").fetchall()
    grouped: dict[str, list[int]] = {}
    for row in rows:
        grouped.setdefault(row["column_id"], []).append(row["position"])
    return grouped


def test_move_only_rewrites_the_source_and_destination_columns(tmp_path):
    db_path = str(tmp_path / "kanban.db")
    init_db(db_path)
    with session(db_path) as connection:
        before = connection.total_changes
        assert move_card(connection, "card-brief", "col-ready", 0)
        # Backlog keeps 1 card, Ready ends with 2: three rows rewritten.
        assert connection.total_changes - before == 3


def test_failed_session_rolls_back(tmp_path):
    db_path = str(tmp_path / "kanban.db")
    init_db(db_path)
    try:
        with session(db_path) as connection:
            add_card(connection, "col-done", "Lost", "")
            raise RuntimeError
    except RuntimeError:
        pass
    with session(db_path) as connection:
        titles = [card["title"] for card in get_board(connection)["columns"][4]["cards"]]
    assert "Lost" not in titles


def test_concurrent_moves_keep_positions_consistent(tmp_path):
    db_path = str(tmp_path / "kanban.db")
    init_db(db_path)
    with session(db_path) as connection:
        for i in range(20):
            add_card(connection, "col-backlog", f"Card {i}", "")
        ids = [card["id"] for card in get_board(connection)["columns"][0]["cards"]]

    columns = ["col-backlog", "col-ready", "col-progress", "col-review", "col-done"]

    errors = []

    def worker(offset):
        try:
            for step in range(30):
                card_id = ids[(offset + step) % len(ids)]
                with session(db_path) as connection:
                    move_card(connection, card_id, columns[(offset + step) % 5], step % 3)
        except Exception as error:
            errors.append(error)

    threads = [threading.Thread(target=worker, args=(n,)) for n in range(8)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    assert errors == []
    grouped = positions(db_path)
    assert sum(len(values) for values in grouped.values()) == 26
    for values in grouped.values():
        assert values == list(range(len(values)))
