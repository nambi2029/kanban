from fastapi.testclient import TestClient

from conftest import login


def test_default_user_can_sign_in(app):
    client = TestClient(app)
    response = client.post("/api/auth/login", json={"username": "userid", "password": "password"})
    assert response.status_code == 200
    assert response.json() == {
        "id": "user-default",
        "username": "userid",
        "display_name": "Default Admin",
        "is_admin": True,
    }
    cookie = response.headers["set-cookie"]
    assert "kanban_session=" in cookie
    assert "HttpOnly" in cookie
    assert "SameSite=lax" in cookie
    assert client.get("/api/auth/me").json()["username"] == "userid"


def test_username_is_case_insensitive(app):
    login(app, "UserID", "password")


def test_wrong_password_is_rejected(app):
    client = TestClient(app)
    response = client.post("/api/auth/login", json={"username": "userid", "password": "nope"})
    assert response.status_code == 401
    assert response.json()["detail"] == "Incorrect username or password"
    assert "set-cookie" not in response.headers


def test_unknown_user_is_rejected(app):
    response = TestClient(app).post("/api/auth/login", json={"username": "ghost", "password": "password"})
    assert response.status_code == 401


def test_protected_endpoints_need_a_session(app):
    anonymous = TestClient(app)
    for method, url in [
        ("get", "/api/auth/me"),
        ("get", "/api/boards"),
        ("get", "/api/boards/board-launch"),
        ("post", "/api/boards"),
        ("get", "/api/users"),
        ("patch", "/api/columns/col-ready"),
        ("delete", "/api/cards/card-brief"),
    ]:
        assert getattr(anonymous, method)(url).status_code == 401, url


def test_forged_cookie_is_rejected(app):
    anonymous = TestClient(app, cookies={"kanban_session": "forged"})
    assert anonymous.get("/api/auth/me").status_code == 401


def test_expired_session_is_rejected(app, client, db_path):
    from app.db import session

    with session(db_path) as connection:
        connection.execute("UPDATE sessions SET expires_at = '2000-01-01T00:00:00+00:00'")
    assert client.get("/api/auth/me").status_code == 401


def test_logout_ends_the_session(app, client):
    token = client.cookies.get("kanban_session")
    assert client.post("/api/auth/logout").status_code == 204
    # The old token no longer works even if replayed.
    replay = TestClient(app, cookies={"kanban_session": token})
    assert replay.get("/api/auth/me").status_code == 401


def test_logout_without_session_is_harmless(app):
    assert TestClient(app).post("/api/auth/logout").status_code == 204


def test_change_password(app, client):
    response = client.post(
        "/api/auth/password", json={"current_password": "password", "new_password": "better-pass"}
    )
    assert response.status_code == 204
    login(app, "userid", "better-pass")
    bad = TestClient(app).post("/api/auth/login", json={"username": "userid", "password": "password"})
    assert bad.status_code == 401


def test_change_password_checks_the_current_one(client):
    response = client.post(
        "/api/auth/password", json={"current_password": "wrong", "new_password": "better-pass"}
    )
    assert response.status_code == 400


def test_new_password_must_be_long_enough(client):
    response = client.post("/api/auth/password", json={"current_password": "password", "new_password": "short"})
    assert response.status_code == 422


def test_update_display_name(client):
    response = client.patch("/api/auth/me", json={"display_name": "  Pat Lee  "})
    assert response.status_code == 200
    assert response.json()["display_name"] == "Pat Lee"
    assert client.patch("/api/auth/me", json={"display_name": "   "}).status_code == 422
