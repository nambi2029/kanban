import os
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field

FRONTEND_URL = os.environ.get("KANBAN_FRONTEND_URL", "http://127.0.0.1:3000")

from app.db import (
    add_card,
    delete_card,
    get_board,
    init_db,
    move_card,
    rename_column,
    reset_db,
    session,
)


class RenameBody(BaseModel):
    name: str = Field(max_length=60)


class CardBody(BaseModel):
    title: str = Field(max_length=200)
    details: str = Field(default="", max_length=2000)


class MoveBody(BaseModel):
    column_id: str
    index: int = Field(ge=0)


def create_app(db_path: str, testing: bool = False) -> FastAPI:
    init_db(db_path)
    app = FastAPI()

    def read_board() -> dict:
        with session(db_path) as connection:
            return get_board(connection)

    @app.get("/", include_in_schema=False)
    def home() -> RedirectResponse:
        return RedirectResponse(url=FRONTEND_URL)

    @app.get("/api/board")
    def board() -> dict:
        return read_board()

    @app.patch("/api/columns/{column_id}")
    def rename(column_id: str, body: RenameBody) -> dict:
        name = body.name.strip()
        if not name:
            raise HTTPException(status_code=422, detail="Name is required")
        with session(db_path) as connection:
            if not rename_column(connection, column_id, name):
                raise HTTPException(status_code=404, detail="Column not found")
            return get_board(connection)

    @app.post("/api/columns/{column_id}/cards", status_code=201)
    def create_card(column_id: str, body: CardBody) -> dict:
        title = body.title.strip()
        if not title:
            raise HTTPException(status_code=422, detail="Title is required")
        with session(db_path) as connection:
            if add_card(connection, column_id, title, body.details.strip()) is None:
                raise HTTPException(status_code=404, detail="Column not found")
            return get_board(connection)

    @app.delete("/api/cards/{card_id}")
    def remove_card(card_id: str) -> dict:
        with session(db_path) as connection:
            if not delete_card(connection, card_id):
                raise HTTPException(status_code=404, detail="Card not found")
            return get_board(connection)

    @app.post("/api/cards/{card_id}/move")
    def place_card(card_id: str, body: MoveBody) -> dict:
        with session(db_path) as connection:
            if not move_card(connection, card_id, body.column_id, body.index):
                raise HTTPException(status_code=404, detail="Card or column not found")
            return get_board(connection)

    if testing:

        @app.post("/api/board/reset")
        def reset() -> dict:
            with session(db_path) as connection:
                reset_db(connection)
                return get_board(connection)

    return app


def default_db_path() -> str:
    configured = os.environ.get("KANBAN_DB")
    if configured:
        return configured
    return str(Path(__file__).resolve().parent.parent / "kanban.db")


app = create_app(default_db_path(), testing=os.environ.get("KANBAN_TESTING") == "1")
