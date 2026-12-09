import os
import sqlite3
from datetime import date
from pathlib import Path
from typing import Annotated, Literal

from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field, StringConstraints

from app import db

FRONTEND_URL = os.environ.get("KANBAN_FRONTEND_URL", "http://127.0.0.1:3000")
COOKIE = "kanban_session"

Text = Annotated[str, StringConstraints(strip_whitespace=True)]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)]
Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
Details = Annotated[str, StringConstraints(strip_whitespace=True, max_length=2000)]
Username = Annotated[
    str, StringConstraints(strip_whitespace=True, pattern=r"^[A-Za-z0-9_.-]{3,32}$")
]
Password = Annotated[str, StringConstraints(min_length=8, max_length=128)]
Priority = Literal["low", "medium", "high", "urgent"]


class LoginBody(BaseModel):
    username: Text
    password: str


class PasswordBody(BaseModel):
    current_password: str
    new_password: Password


class ProfileBody(BaseModel):
    display_name: Name


class NewUserBody(BaseModel):
    username: Username
    display_name: Name
    password: Password
    is_admin: bool = False


class UserChanges(BaseModel):
    display_name: Name | None = None
    is_admin: bool | None = None
    password: Password | None = None


class BoardBody(BaseModel):
    name: Name
    description: Details = ""


class BoardChanges(BaseModel):
    name: Name | None = None
    description: Details | None = None


class MemberBody(BaseModel):
    username: Text


class ColumnBody(BaseModel):
    name: Name


class ColumnMove(BaseModel):
    index: int = Field(ge=0)


class CardBody(BaseModel):
    title: Title
    details: Details = ""
    priority: Priority = "medium"
    due_date: date | None = None
    assignee_id: str | None = None


class CardChanges(BaseModel):
    title: Title | None = None
    details: Details | None = None
    priority: Priority | None = None
    due_date: date | None = None
    assignee_id: str | None = None


class MoveBody(BaseModel):
    column_id: str
    index: int = Field(ge=0)


class CommentBody(BaseModel):
    body: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]


def not_found(what: str) -> HTTPException:
    return HTTPException(status_code=404, detail=f"{what} not found")


def changes_of(body: BaseModel, required: tuple[str, ...] = ()) -> dict:
    """Fields the client sent. Nullable fields keep an explicit null; required ones may not be null."""
    changes = body.model_dump(exclude_unset=True, mode="json")
    for field in required:
        if field in changes and changes[field] is None:
            raise HTTPException(status_code=422, detail=f"{field} cannot be empty")
    return changes


def create_app(db_path: str, testing: bool = False) -> FastAPI:
    db.init_db(db_path)
    app = FastAPI()

    def connection():
        with db.session(db_path) as conn:
            yield conn

    Conn = Annotated[sqlite3.Connection, Depends(connection)]

    def current_user(request: Request, conn: Conn) -> dict:
        token = request.cookies.get(COOKIE)
        user = db.session_user(conn, token) if token else None
        if user is None:
            raise HTTPException(status_code=401, detail="Not signed in")
        return user

    User = Annotated[dict, Depends(current_user)]

    def admin_user(user: User) -> dict:
        if not user["is_admin"]:
            raise HTTPException(status_code=403, detail="Admins only")
        return user

    Admin = Annotated[dict, Depends(admin_user)]

    def require_board(conn: sqlite3.Connection, board_id: str | None, user: dict, owner: bool = False) -> str:
        role = db.board_role(conn, board_id, user["id"]) if board_id else None
        if role is None:
            raise not_found("Board")
        if owner and role != "owner":
            raise HTTPException(status_code=403, detail="Only the board owner can do that")
        return board_id

    def check_assignee(conn: sqlite3.Connection, board_id: str, assignee_id: str | None) -> None:
        if assignee_id and assignee_id not in {person["id"] for person in db.board_people(conn, board_id)}:
            raise HTTPException(status_code=422, detail="Assignee must be on the board")

    @app.get("/", include_in_schema=False)
    def home() -> RedirectResponse:
        return RedirectResponse(url=FRONTEND_URL)

    # Auth

    @app.post("/api/auth/login")
    def login(body: LoginBody, response: Response, conn: Conn) -> dict:
        user = db.authenticate(conn, body.username, body.password)
        if user is None:
            raise HTTPException(status_code=401, detail="Incorrect username or password")
        token = db.create_session(conn, user["id"])
        response.set_cookie(
            COOKIE, token, httponly=True, samesite="lax", max_age=db.SESSION_DAYS * 86400
        )
        return user

    @app.post("/api/auth/logout", status_code=204)
    def logout(request: Request, response: Response, conn: Conn) -> None:
        token = request.cookies.get(COOKIE)
        if token:
            db.delete_session(conn, token)
        response.delete_cookie(COOKIE)

    @app.get("/api/auth/me")
    def me(user: User) -> dict:
        return user

    @app.patch("/api/auth/me")
    def update_profile(body: ProfileBody, user: User, conn: Conn) -> dict:
        return db.update_user(conn, user["id"], {"display_name": body.display_name})

    @app.post("/api/auth/password", status_code=204)
    def change_password(body: PasswordBody, user: User, conn: Conn) -> None:
        if not db.check_password(conn, user["id"], body.current_password):
            raise HTTPException(status_code=400, detail="Current password is incorrect")
        db.set_password(conn, user["id"], body.new_password)

    # Users

    @app.get("/api/users")
    def users(_: Admin, conn: Conn) -> list[dict]:
        return db.list_users(conn)

    @app.get("/api/users/directory")
    def directory(_: User, conn: Conn) -> list[dict]:
        return db.user_directory(conn)

    @app.post("/api/users", status_code=201)
    def new_user(body: NewUserBody, _: Admin, conn: Conn) -> dict:
        user = db.create_user(conn, body.username, body.display_name, body.password, body.is_admin)
        if user is None:
            raise HTTPException(status_code=409, detail="That username is taken")
        return user

    @app.patch("/api/users/{user_id}")
    def edit_user(user_id: str, body: UserChanges, admin: Admin, conn: Conn) -> dict:
        changes = changes_of(body, ("display_name", "is_admin", "password"))
        if user_id == admin["id"] and changes.get("is_admin") is False:
            raise HTTPException(status_code=400, detail="You cannot remove your own admin role")
        user = db.update_user(conn, user_id, changes)
        if user is None:
            raise not_found("User")
        return user

    @app.delete("/api/users/{user_id}", status_code=204)
    def remove_user(user_id: str, admin: Admin, conn: Conn) -> None:
        if user_id == admin["id"]:
            raise HTTPException(status_code=400, detail="You cannot delete your own account")
        if not db.delete_user(conn, user_id):
            raise not_found("User")

    # Boards

    @app.get("/api/boards")
    def boards(user: User, conn: Conn) -> list[dict]:
        return db.list_boards(conn, user["id"])

    @app.post("/api/boards", status_code=201)
    def new_board(body: BoardBody, user: User, conn: Conn) -> dict:
        board_id = db.create_board(conn, user["id"], body.name, body.description)
        return db.get_board(conn, board_id, user["id"])

    @app.get("/api/boards/{board_id}")
    def board(board_id: str, user: User, conn: Conn) -> dict:
        require_board(conn, board_id, user)
        return db.get_board(conn, board_id, user["id"])

    @app.patch("/api/boards/{board_id}")
    def edit_board(board_id: str, body: BoardChanges, user: User, conn: Conn) -> dict:
        require_board(conn, board_id, user, owner=True)
        db.update_board(conn, board_id, changes_of(body, ("name", "description")))
        return db.get_board(conn, board_id, user["id"])

    @app.delete("/api/boards/{board_id}", status_code=204)
    def remove_board(board_id: str, user: User, conn: Conn) -> None:
        require_board(conn, board_id, user, owner=True)
        db.delete_board(conn, board_id)

    @app.post("/api/boards/{board_id}/members")
    def add_member(board_id: str, body: MemberBody, user: User, conn: Conn) -> dict:
        require_board(conn, board_id, user, owner=True)
        row = conn.execute("SELECT id FROM users WHERE username = ?", (body.username,)).fetchone()
        if row is None:
            raise not_found("User")
        if row["id"] != user["id"]:
            db.add_member(conn, board_id, row["id"])
        return db.get_board(conn, board_id, user["id"])

    @app.delete("/api/boards/{board_id}/members/{user_id}")
    def remove_member(board_id: str, user_id: str, user: User, conn: Conn) -> dict:
        # Owners remove anyone; members may only leave.
        require_board(conn, board_id, user, owner=user_id != user["id"])
        if not db.remove_member(conn, board_id, user_id):
            raise not_found("Member")
        if user_id == user["id"]:
            return {"left": True}
        return db.get_board(conn, board_id, user["id"])

    # Columns

    @app.post("/api/boards/{board_id}/columns", status_code=201)
    def new_column(board_id: str, body: ColumnBody, user: User, conn: Conn) -> dict:
        require_board(conn, board_id, user)
        db.add_column(conn, board_id, body.name)
        return db.get_board(conn, board_id, user["id"])

    @app.patch("/api/columns/{column_id}")
    def rename(column_id: str, body: ColumnBody, user: User, conn: Conn) -> dict:
        board_id = require_board(conn, db.column_board(conn, column_id), user)
        db.rename_column(conn, column_id, body.name)
        return db.get_board(conn, board_id, user["id"])

    @app.post("/api/columns/{column_id}/move")
    def move_column(column_id: str, body: ColumnMove, user: User, conn: Conn) -> dict:
        board_id = require_board(conn, db.column_board(conn, column_id), user)
        db.move_column(conn, column_id, body.index)
        return db.get_board(conn, board_id, user["id"])

    @app.delete("/api/columns/{column_id}")
    def remove_column(column_id: str, user: User, conn: Conn) -> dict:
        board_id = require_board(conn, db.column_board(conn, column_id), user)
        if db.column_count(conn, board_id) == 1:
            raise HTTPException(status_code=400, detail="A board needs at least one column")
        db.delete_column(conn, column_id)
        return db.get_board(conn, board_id, user["id"])

    # Cards

    @app.post("/api/columns/{column_id}/cards", status_code=201)
    def create_card(column_id: str, body: CardBody, user: User, conn: Conn) -> dict:
        board_id = require_board(conn, db.column_board(conn, column_id), user)
        check_assignee(conn, board_id, body.assignee_id)
        db.add_card(conn, column_id, body.model_dump(mode="json"))
        return db.get_board(conn, board_id, user["id"])

    @app.patch("/api/cards/{card_id}")
    def edit_card(card_id: str, body: CardChanges, user: User, conn: Conn) -> dict:
        board_id = require_board(conn, db.card_board(conn, card_id), user)
        changes = changes_of(body, ("title", "details", "priority"))
        check_assignee(conn, board_id, changes.get("assignee_id"))
        db.update_card(conn, card_id, changes)
        return db.get_board(conn, board_id, user["id"])

    @app.delete("/api/cards/{card_id}")
    def remove_card(card_id: str, user: User, conn: Conn) -> dict:
        board_id = require_board(conn, db.card_board(conn, card_id), user)
        db.delete_card(conn, card_id)
        return db.get_board(conn, board_id, user["id"])

    @app.post("/api/cards/{card_id}/move")
    def place_card(card_id: str, body: MoveBody, user: User, conn: Conn) -> dict:
        board_id = require_board(conn, db.card_board(conn, card_id), user)
        if db.column_board(conn, body.column_id) != board_id:
            raise not_found("Column")
        db.move_card(conn, card_id, body.column_id, body.index)
        return db.get_board(conn, board_id, user["id"])

    # Comments

    @app.get("/api/cards/{card_id}/comments")
    def comments(card_id: str, user: User, conn: Conn) -> list[dict]:
        require_board(conn, db.card_board(conn, card_id), user)
        return db.list_comments(conn, card_id)

    @app.post("/api/cards/{card_id}/comments", status_code=201)
    def new_comment(card_id: str, body: CommentBody, user: User, conn: Conn) -> list[dict]:
        require_board(conn, db.card_board(conn, card_id), user)
        db.add_comment(conn, card_id, user["id"], body.body)
        return db.list_comments(conn, card_id)

    @app.delete("/api/comments/{comment_id}")
    def remove_comment(comment_id: str, user: User, conn: Conn) -> list[dict]:
        comment = db.get_comment(conn, comment_id)
        if comment is None:
            raise not_found("Comment")
        require_board(conn, db.card_board(conn, comment["card_id"]), user)
        if comment["user_id"] != user["id"]:
            raise HTTPException(status_code=403, detail="You can only delete your own comments")
        db.delete_comment(conn, comment_id)
        return db.list_comments(conn, comment["card_id"])

    if testing:

        @app.post("/api/reset", status_code=204)
        def reset(conn: Conn) -> None:
            db.reset_db(conn)

    return app


def default_db_path() -> str:
    configured = os.environ.get("KANBAN_DB")
    if configured:
        return configured
    return str(Path(__file__).resolve().parent.parent / "kanban.db")


app = create_app(default_db_path(), testing=os.environ.get("KANBAN_TESTING") == "1")
