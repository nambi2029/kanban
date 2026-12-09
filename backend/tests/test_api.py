from fastapi.testclient import TestClient

from app.main import create_app


def make_client(tmp_path):
    database = tmp_path / "kanban.db"
    return TestClient(create_app(str(database), testing=True)), database


def test_root_redirects_to_the_board(tmp_path):
    client, _ = make_client(tmp_path)
    response = client.get("/", follow_redirects=False)
    assert response.status_code == 307
    assert response.headers["location"] == "http://127.0.0.1:3000"


def test_seeded_board_has_five_columns(tmp_path):
    client, _ = make_client(tmp_path)
    response = client.get("/api/board")
    assert response.status_code == 200
    board = response.json()
    assert [column["name"] for column in board["columns"]] == [
        "Backlog",
        "Ready",
        "In Progress",
        "Review",
        "Done",
    ]
    assert board["columns"][0]["cards"][0]["title"] == "Draft launch brief"
    assert len(board["columns"]) == 5


def test_rename_updates_only_the_targeted_column(tmp_path):
    client, _ = make_client(tmp_path)
    response = client.patch("/api/columns/col-ready", json={"name": "Queued"})
    assert response.status_code == 200
    names = [column["name"] for column in response.json()["columns"]]
    assert names == ["Backlog", "Queued", "In Progress", "Review", "Done"]


def test_blank_rename_is_rejected(tmp_path):
    client, _ = make_client(tmp_path)
    response = client.patch("/api/columns/col-ready", json={"name": "   "})
    assert response.status_code == 422
    names = [column["name"] for column in client.get("/api/board").json()["columns"]]
    assert "Ready" in names


def test_add_appends_a_card_to_the_chosen_column(tmp_path):
    client, _ = make_client(tmp_path)
    response = client.post(
        "/api/columns/col-done/cards",
        json={"title": "Ship checklist", "details": "Write the release notes"},
    )
    assert response.status_code == 201
    done = response.json()["columns"][4]
    assert done["cards"][-1]["title"] == "Ship checklist"
    assert done["cards"][-1]["details"] == "Write the release notes"
    assert len(response.json()["columns"]) == 5


def test_delete_removes_the_card_and_leaves_other_columns(tmp_path):
    client, _ = make_client(tmp_path)
    before = client.get("/api/board").json()
    response = client.delete("/api/cards/card-brief")
    assert response.status_code == 200
    board = response.json()
    titles = [card["title"] for card in board["columns"][0]["cards"]]
    assert titles == ["Collect competitor notes"]
    assert board["columns"][1:] == before["columns"][1:]
    assert len(board["columns"]) == 5


def test_move_reorders_within_a_column_and_across_columns(tmp_path):
    client, _ = make_client(tmp_path)
    reordered = client.post("/api/cards/card-brief/move", json={"column_id": "col-backlog", "index": 1})
    assert reordered.status_code == 200
    assert [card["id"] for card in reordered.json()["columns"][0]["cards"]] == [
        "card-notes",
        "card-brief",
    ]

    moved = client.post("/api/cards/card-brief/move", json={"column_id": "col-progress", "index": 0})
    assert moved.status_code == 200
    board = moved.json()
    assert [card["id"] for card in board["columns"][0]["cards"]] == ["card-notes"]
    assert [card["id"] for card in board["columns"][2]["cards"]] == ["card-brief", "card-dnd"]
    assert len(board["columns"]) == 5


def test_changes_persist_in_the_same_database_file(tmp_path):
    database = tmp_path / "kanban.db"
    first = TestClient(create_app(str(database)))
    created = first.post(
        "/api/columns/col-review/cards",
        json={"title": "QA pass", "details": "Walk the new form"},
    )
    assert created.status_code == 201
    first.close()

    second = TestClient(create_app(str(database)))
    review = second.get("/api/board").json()["columns"][3]
    assert review["cards"][-1]["title"] == "QA pass"
    second.close()


def test_unknown_ids_return_404(tmp_path):
    client, _ = make_client(tmp_path)
    assert client.patch("/api/columns/nope", json={"name": "X"}).status_code == 404
    assert client.post("/api/columns/nope/cards", json={"title": "X"}).status_code == 404
    assert client.delete("/api/cards/nope").status_code == 404
    assert client.post("/api/cards/nope/move", json={"column_id": "col-done", "index": 0}).status_code == 404
    assert (
        client.post("/api/cards/card-brief/move", json={"column_id": "nope", "index": 0}).status_code
        == 404
    )
    assert client.get("/api/board").json()["columns"][0]["cards"][0]["id"] == "card-brief"


def test_overlong_values_are_rejected(tmp_path):
    client, _ = make_client(tmp_path)
    assert client.patch("/api/columns/col-ready", json={"name": "x" * 61}).status_code == 422
    assert client.post("/api/columns/col-ready/cards", json={"title": "x" * 201}).status_code == 422
    assert (
        client.post("/api/columns/col-ready/cards", json={"title": "ok", "details": "x" * 2001}).status_code
        == 422
    )


def test_move_past_the_end_appends(tmp_path):
    client, _ = make_client(tmp_path)
    board = client.post("/api/cards/card-brief/move", json={"column_id": "col-ready", "index": 99}).json()
    assert [card["id"] for card in board["columns"][1]["cards"]] == ["card-layout", "card-brief"]
