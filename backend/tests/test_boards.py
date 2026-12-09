def test_root_redirects_to_the_frontend(client):
    response = client.get("/", follow_redirects=False)
    assert response.status_code == 307
    assert response.headers["location"] == "http://127.0.0.1:3000"


def test_default_user_has_two_seeded_boards(client):
    boards = client.get("/api/boards").json()
    assert [board["name"] for board in boards] == ["Product Launch", "Website Refresh"]
    launch = boards[0]
    assert launch["role"] == "owner"
    assert launch["card_count"] == 6
    assert launch["member_count"] == 1
    assert launch["owner_name"] == "Default Admin"


def test_seeded_board_has_five_columns_and_rich_cards(client):
    board = client.get("/api/boards/board-launch").json()
    assert board["name"] == "Product Launch"
    assert board["role"] == "owner"
    assert [column["name"] for column in board["columns"]] == ["Backlog", "Ready", "In Progress", "Review", "Done"]
    brief = board["columns"][0]["cards"][0]
    assert brief == {
        "id": "card-brief",
        "title": "Draft launch brief",
        "details": "Outline the story, audience, and success metric for the next release.",
        "priority": "high",
        "due_date": "2027-01-15",
        "assignee_id": "user-default",
        "comment_count": 0,
    }
    assert board["columns"][2]["cards"][0]["comment_count"] == 1
    assert board["members"] == [
        {"id": "user-default", "username": "userid", "display_name": "Default Admin", "role": "owner"}
    ]


def test_create_board_with_default_columns(client):
    response = client.post("/api/boards", json={"name": "  Q3 Roadmap ", "description": "Plans"})
    assert response.status_code == 201
    board = response.json()
    assert board["name"] == "Q3 Roadmap"
    assert board["description"] == "Plans"
    assert [column["name"] for column in board["columns"]] == ["Backlog", "Ready", "In Progress", "Review", "Done"]
    assert all(column["cards"] == [] for column in board["columns"])
    assert len(client.get("/api/boards").json()) == 3


def test_board_name_is_required(client):
    assert client.post("/api/boards", json={"name": "  "}).status_code == 422
    assert client.post("/api/boards", json={"name": "x" * 61}).status_code == 422


def test_rename_and_describe_board(client):
    response = client.patch("/api/boards/board-launch", json={"name": "Launch", "description": "New"})
    assert response.status_code == 200
    assert response.json()["name"] == "Launch"
    assert response.json()["description"] == "New"
    assert client.patch("/api/boards/board-launch", json={"name": None}).status_code == 422


def test_delete_board_cascades(client, db_path):
    from app.db import session

    assert client.delete("/api/boards/board-launch").status_code == 204
    assert client.get("/api/boards/board-launch").status_code == 404
    with session(db_path) as connection:
        assert connection.execute("SELECT COUNT(*) FROM cards WHERE column_id LIKE 'col-%' AND column_id NOT LIKE 'col-web%'").fetchone()[0] == 0
        assert connection.execute("SELECT COUNT(*) FROM comments").fetchone()[0] == 0


def test_unknown_board_is_not_found(client):
    assert client.get("/api/boards/missing").status_code == 404
    assert client.patch("/api/boards/missing", json={"name": "X"}).status_code == 404
    assert client.delete("/api/boards/missing").status_code == 404


def test_other_users_cannot_see_a_private_board(make_user):
    alex = make_user("alex")
    assert alex.get("/api/boards").json() == []
    # Every board-scoped route answers 404 so ids do not leak.
    assert alex.get("/api/boards/board-launch").status_code == 404
    assert alex.patch("/api/columns/col-ready", json={"name": "X"}).status_code == 404
    assert alex.post("/api/columns/col-ready/cards", json={"title": "X"}).status_code == 404
    assert alex.patch("/api/cards/card-brief", json={"title": "X"}).status_code == 404
    assert alex.delete("/api/cards/card-brief").status_code == 404
    assert alex.post("/api/cards/card-brief/move", json={"column_id": "col-done", "index": 0}).status_code == 404
    assert alex.get("/api/cards/card-brief/comments").status_code == 404
    assert alex.post("/api/boards/board-launch/columns", json={"name": "X"}).status_code == 404
    assert alex.delete("/api/comments/comment-1").status_code == 404


def test_owner_shares_a_board_with_a_member(client, make_user):
    alex = make_user("alex")
    response = client.post("/api/boards/board-launch/members", json={"username": "alex"})
    assert response.status_code == 200
    assert [person["username"] for person in response.json()["members"]] == ["userid", "alex"]
    assert response.json()["members"][1]["role"] == "member"

    shared = alex.get("/api/boards").json()
    assert [board["name"] for board in shared] == ["Product Launch"]
    assert shared[0]["role"] == "member"
    assert shared[0]["member_count"] == 2
    assert alex.get("/api/boards/board-launch").json()["role"] == "member"
    # Members work on cards.
    assert alex.post("/api/columns/col-ready/cards", json={"title": "From Alex"}).status_code == 201


def test_adding_a_member_twice_or_the_owner_is_a_no_op(client, make_user):
    make_user("alex")
    client.post("/api/boards/board-launch/members", json={"username": "alex"})
    response = client.post("/api/boards/board-launch/members", json={"username": "alex"})
    assert len(response.json()["members"]) == 2
    response = client.post("/api/boards/board-launch/members", json={"username": "userid"})
    assert len(response.json()["members"]) == 1 + 1


def test_adding_an_unknown_member_is_not_found(client):
    assert client.post("/api/boards/board-launch/members", json={"username": "ghost"}).status_code == 404


def test_members_cannot_administer_the_board(client, make_user):
    alex = make_user("alex")
    make_user("sam")
    client.post("/api/boards/board-launch/members", json={"username": "alex"})
    assert alex.patch("/api/boards/board-launch", json={"name": "Mine"}).status_code == 403
    assert alex.delete("/api/boards/board-launch").status_code == 403
    assert alex.post("/api/boards/board-launch/members", json={"username": "sam"}).status_code == 403
    assert alex.delete("/api/boards/board-launch/members/user-default").status_code == 403


def test_owner_removes_a_member_and_their_assignments(client, make_user):
    alex = make_user("alex")
    client.post("/api/boards/board-launch/members", json={"username": "alex"})
    client.patch("/api/cards/card-notes", json={"assignee_id": alex.user["id"]})
    response = client.delete(f"/api/boards/board-launch/members/{alex.user['id']}")
    assert response.status_code == 200
    assert len(response.json()["members"]) == 1
    notes = response.json()["columns"][0]["cards"][1]
    assert notes["assignee_id"] is None
    assert alex.get("/api/boards/board-launch").status_code == 404


def test_member_can_leave(client, make_user):
    alex = make_user("alex")
    client.post("/api/boards/board-launch/members", json={"username": "alex"})
    response = alex.delete(f"/api/boards/board-launch/members/{alex.user['id']}")
    assert response.status_code == 200
    assert response.json() == {"left": True}
    assert alex.get("/api/boards").json() == []


def test_removing_a_non_member_is_not_found(client):
    assert client.delete("/api/boards/board-launch/members/user-default").status_code == 404
