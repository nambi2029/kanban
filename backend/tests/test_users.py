from fastapi.testclient import TestClient

from conftest import login


def test_admin_lists_users(client):
    users = client.get("/api/users").json()
    assert [user["username"] for user in users] == ["userid"]
    assert users[0]["board_count"] == 2
    assert users[0]["is_admin"] is True


def test_admin_creates_a_user_who_can_sign_in(app, client):
    response = client.post(
        "/api/users",
        json={"username": "alex", "display_name": "Alex Kim", "password": "secret-pass"},
    )
    assert response.status_code == 201
    assert response.json()["is_admin"] is False
    alex = login(app, "alex", "secret-pass")
    assert alex.get("/api/auth/me").json()["display_name"] == "Alex Kim"
    # New users start with no boards.
    assert alex.get("/api/boards").json() == []


def test_duplicate_username_conflicts(client, make_user):
    make_user("alex")
    response = client.post(
        "/api/users", json={"username": "ALEX", "display_name": "Other", "password": "secret-pass"}
    )
    assert response.status_code == 409


def test_user_fields_are_validated(client):
    for body in [
        {"username": "ab", "display_name": "A", "password": "secret-pass"},
        {"username": "has space", "display_name": "A", "password": "secret-pass"},
        {"username": "alex", "display_name": "", "password": "secret-pass"},
        {"username": "alex", "display_name": "A", "password": "short"},
    ]:
        assert client.post("/api/users", json=body).status_code == 422, body


def test_non_admins_cannot_manage_users(make_user):
    alex = make_user("alex")
    assert alex.get("/api/users").status_code == 403
    assert alex.post("/api/users", json={"username": "x" * 5, "display_name": "X", "password": "secret-pass"}).status_code == 403
    assert alex.patch("/api/users/user-default", json={"is_admin": False}).status_code == 403
    assert alex.delete("/api/users/user-default").status_code == 403


def test_directory_is_open_to_any_user(make_user):
    alex = make_user("alex")
    people = alex.get("/api/users/directory").json()
    assert {person["username"] for person in people} == {"userid", "alex"}
    assert "is_admin" not in people[0]


def test_admin_edits_a_user(app, client, make_user):
    alex = make_user("alex")
    response = client.patch(f"/api/users/{alex.user['id']}", json={"display_name": "Alexandra", "is_admin": True})
    assert response.status_code == 200
    assert response.json()["display_name"] == "Alexandra"
    assert response.json()["is_admin"] is True
    assert alex.get("/api/users").status_code == 200


def test_admin_resets_a_password(app, client, make_user):
    alex = make_user("alex")
    response = client.patch(f"/api/users/{alex.user['id']}", json={"password": "fresh-pass"})
    assert response.status_code == 200
    login(app, "alex", "fresh-pass")


def test_edit_rejects_null_for_required_fields(client, make_user):
    alex = make_user("alex")
    assert client.patch(f"/api/users/{alex.user['id']}", json={"display_name": None}).status_code == 422


def test_admin_cannot_demote_or_delete_self(client):
    assert client.patch("/api/users/user-default", json={"is_admin": False}).status_code == 400
    assert client.delete("/api/users/user-default").status_code == 400


def test_unknown_user_is_not_found(client):
    assert client.patch("/api/users/missing", json={"display_name": "X"}).status_code == 404
    assert client.delete("/api/users/missing").status_code == 404


def test_deleting_a_user_removes_their_boards_and_sessions(app, client, make_user):
    alex = make_user("alex")
    board = alex.post("/api/boards", json={"name": "Alex board"}).json()
    assert client.delete(f"/api/users/{alex.user['id']}").status_code == 204
    assert alex.get("/api/auth/me").status_code == 401
    assert client.get(f"/api/boards/{board['id']}").status_code == 404
    bad = TestClient(app).post("/api/auth/login", json={"username": "alex", "password": "secret-pass"})
    assert bad.status_code == 401
