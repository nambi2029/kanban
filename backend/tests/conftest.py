import pytest
from fastapi.testclient import TestClient

from app.main import create_app


@pytest.fixture
def db_path(tmp_path):
    return str(tmp_path / "kanban.db")


@pytest.fixture
def app(db_path):
    return create_app(db_path, testing=True)


def login(app, username="userid", password="password") -> TestClient:
    client = TestClient(app)
    response = client.post("/api/auth/login", json={"username": username, "password": password})
    assert response.status_code == 200, response.text
    return client


@pytest.fixture
def client(app):
    """Signed in as the seeded admin."""
    return login(app)


@pytest.fixture
def make_user(app, client):
    """Creates a user through the admin API and returns a client signed in as them."""

    def make(username="alex", password="secret-pass", is_admin=False):
        response = client.post(
            "/api/users",
            json={"username": username, "display_name": username.title(), "password": password, "is_admin": is_admin},
        )
        assert response.status_code == 201, response.text
        other = login(app, username, password)
        other.user = response.json()
        return other

    return make
