def column(board, column_id):
    return next(item for item in board["columns"] if item["id"] == column_id)


def card_ids(board, column_id):
    return [card["id"] for card in column(board, column_id)["cards"]]


# Columns


def test_rename_updates_only_the_targeted_column(client):
    response = client.patch("/api/columns/col-ready", json={"name": " Queued "})
    assert response.status_code == 200
    names = [item["name"] for item in response.json()["columns"]]
    assert names == ["Backlog", "Queued", "In Progress", "Review", "Done"]


def test_blank_or_long_rename_is_rejected(client):
    assert client.patch("/api/columns/col-ready", json={"name": "   "}).status_code == 422
    assert client.patch("/api/columns/col-ready", json={"name": "x" * 61}).status_code == 422
    names = [item["name"] for item in client.get("/api/boards/board-launch").json()["columns"]]
    assert "Ready" in names


def test_add_column_appends(client):
    response = client.post("/api/boards/board-launch/columns", json={"name": "Blocked"})
    assert response.status_code == 201
    assert [item["name"] for item in response.json()["columns"]][-1] == "Blocked"


def test_move_column(client):
    response = client.post("/api/columns/col-done/move", json={"index": 0})
    assert [item["id"] for item in response.json()["columns"]] == [
        "col-done", "col-backlog", "col-ready", "col-progress", "col-review",
    ]
    response = client.post("/api/columns/col-done/move", json={"index": 99})
    assert [item["id"] for item in response.json()["columns"]][-1] == "col-done"


def test_delete_column_removes_its_cards(client):
    response = client.delete("/api/columns/col-backlog")
    assert response.status_code == 200
    board = response.json()
    assert [item["id"] for item in board["columns"]] == ["col-ready", "col-progress", "col-review", "col-done"]
    assert client.get("/api/cards/card-brief/comments").status_code == 404
    # Positions stay dense so a new column lands at the end.
    board = client.post("/api/boards/board-launch/columns", json={"name": "Later"}).json()
    assert board["columns"][-1]["name"] == "Later"


def test_last_column_cannot_be_deleted(client):
    client.delete("/api/columns/col-web-todo")
    client.delete("/api/columns/col-web-doing")
    response = client.delete("/api/columns/col-web-done")
    assert response.status_code == 400


def test_unknown_column_is_not_found(client):
    assert client.patch("/api/columns/nope", json={"name": "X"}).status_code == 404
    assert client.delete("/api/columns/nope").status_code == 404
    assert client.post("/api/columns/nope/cards", json={"title": "X"}).status_code == 404


# Cards


def test_add_appends_a_card_with_defaults(client):
    response = client.post(
        "/api/columns/col-done/cards",
        json={"title": " Ship checklist ", "details": "Write the release notes"},
    )
    assert response.status_code == 201
    card = column(response.json(), "col-done")["cards"][-1]
    assert card["title"] == "Ship checklist"
    assert card["details"] == "Write the release notes"
    assert card["priority"] == "medium"
    assert card["due_date"] is None
    assert card["assignee_id"] is None


def test_add_card_with_all_fields(client):
    response = client.post(
        "/api/columns/col-ready/cards",
        json={"title": "Fix", "priority": "urgent", "due_date": "2027-02-01", "assignee_id": "user-default"},
    )
    card = column(response.json(), "col-ready")["cards"][-1]
    assert (card["priority"], card["due_date"], card["assignee_id"]) == ("urgent", "2027-02-01", "user-default")


def test_card_fields_are_validated(client):
    for body in [
        {"title": "   "},
        {"title": "x" * 201},
        {"title": "ok", "details": "x" * 2001},
        {"title": "ok", "priority": "critical"},
        {"title": "ok", "due_date": "next week"},
    ]:
        assert client.post("/api/columns/col-ready/cards", json=body).status_code == 422, body


def test_assignee_must_be_on_the_board(client, make_user):
    alex = make_user("alex")
    body = {"title": "ok", "assignee_id": alex.user["id"]}
    assert client.post("/api/columns/col-ready/cards", json=body).status_code == 422
    assert client.patch("/api/cards/card-brief", json={"assignee_id": alex.user["id"]}).status_code == 422
    client.post("/api/boards/board-launch/members", json={"username": "alex"})
    assert client.post("/api/columns/col-ready/cards", json=body).status_code == 201


def test_edit_card_changes_only_sent_fields(client):
    response = client.patch("/api/cards/card-brief", json={"title": "Final brief", "priority": "low"})
    assert response.status_code == 200
    card = column(response.json(), "col-backlog")["cards"][0]
    assert card["title"] == "Final brief"
    assert card["priority"] == "low"
    assert card["due_date"] == "2027-01-15"
    assert card["details"].startswith("Outline")


def test_edit_card_clears_optional_fields(client):
    response = client.patch("/api/cards/card-brief", json={"due_date": None, "assignee_id": None})
    card = column(response.json(), "col-backlog")["cards"][0]
    assert card["due_date"] is None
    assert card["assignee_id"] is None
    assert client.patch("/api/cards/card-brief", json={"title": None}).status_code == 422


def test_delete_card_closes_the_gap(client):
    response = client.delete("/api/cards/card-brief")
    assert response.status_code == 200
    assert card_ids(response.json(), "col-backlog") == ["card-notes"]
    board = client.post("/api/columns/col-backlog/cards", json={"title": "Next"}).json()
    assert [card["title"] for card in column(board, "col-backlog")["cards"]] == ["Collect competitor notes", "Next"]


def test_unknown_card_is_not_found(client):
    assert client.delete("/api/cards/nope").status_code == 404
    assert client.patch("/api/cards/nope", json={"title": "X"}).status_code == 404
    assert client.post("/api/cards/nope/move", json={"column_id": "col-done", "index": 0}).status_code == 404


def test_move_between_columns(client):
    response = client.post("/api/cards/card-brief/move", json={"column_id": "col-review", "index": 0})
    assert response.status_code == 200
    board = response.json()
    assert card_ids(board, "col-backlog") == ["card-notes"]
    assert card_ids(board, "col-review") == ["card-brief", "card-palette"]


def test_move_within_a_column(client):
    board = client.post("/api/cards/card-brief/move", json={"column_id": "col-backlog", "index": 1}).json()
    assert card_ids(board, "col-backlog") == ["card-notes", "card-brief"]


def test_move_index_is_clamped(client):
    board = client.post("/api/cards/card-brief/move", json={"column_id": "col-done", "index": 50}).json()
    assert card_ids(board, "col-done") == ["card-scaffold", "card-brief"]
    assert client.post("/api/cards/card-brief/move", json={"column_id": "col-done", "index": -1}).status_code == 422


def test_move_to_another_board_is_rejected(client):
    response = client.post("/api/cards/card-brief/move", json={"column_id": "col-web-todo", "index": 0})
    assert response.status_code == 404
    assert "card-brief" in card_ids(client.get("/api/boards/board-launch").json(), "col-backlog")


# Comments


def test_list_seeded_comments(client):
    comments = client.get("/api/cards/card-dnd/comments").json()
    assert len(comments) == 1
    assert comments[0]["author"] == "Default Admin"
    assert comments[0]["body"] == "Keyboard support works too."


def test_add_and_delete_comment(client):
    response = client.post("/api/cards/card-brief/comments", json={"body": "  Looks good  "})
    assert response.status_code == 201
    comments = response.json()
    assert comments[-1]["body"] == "Looks good"
    assert comments[-1]["user_id"] == "user-default"
    board = client.get("/api/boards/board-launch").json()
    assert column(board, "col-backlog")["cards"][0]["comment_count"] == 1
    response = client.delete(f"/api/comments/{comments[-1]['id']}")
    assert response.status_code == 200
    assert response.json() == []


def test_blank_comment_is_rejected(client):
    assert client.post("/api/cards/card-brief/comments", json={"body": "  "}).status_code == 422


def test_only_the_author_deletes_a_comment(client, make_user):
    alex = make_user("alex")
    client.post("/api/boards/board-launch/members", json={"username": "alex"})
    assert alex.delete("/api/comments/comment-1").status_code == 403
    assert client.delete("/api/comments/missing").status_code == 404


def test_reset_restores_seed_data(client, app):
    from conftest import login

    client.delete("/api/boards/board-launch")
    assert client.post("/api/reset").status_code == 204
    # Reset clears sessions too.
    assert client.get("/api/boards").status_code == 401
    assert len(login(app).get("/api/boards").json()) == 2


def test_reset_is_only_available_when_testing(db_path):
    from fastapi.testclient import TestClient

    from app.main import create_app

    assert TestClient(create_app(db_path)).post("/api/reset").status_code in (404, 405)
