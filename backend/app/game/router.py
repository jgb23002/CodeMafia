"""Round-engine routes. Reuses the session error envelope and no-store caching."""

from collections.abc import Callable
from typing import Annotated

from fastapi import APIRouter, Depends, Header, Query, Response

from backend.app.sessions.router import SessionRoute

from .schemas import (
    AbilityReceipt,
    ChatHistory,
    ChatInput,
    ChatMessage,
    GameSnapshot,
    ReadyAccepted,
    ReadyInput,
    RoleAbilityInput,
    SabotageAccepted,
    SabotageInput,
    VoteAccepted,
    VoteInput,
)
from .service import GameService


def create_game_router(service_dependency: Callable[..., GameService]) -> APIRouter:
    router = APIRouter(prefix="/api/sessions", tags=["game"], route_class=SessionRoute)

    @router.get("/{code}/game", response_model=GameSnapshot)
    def get_game(
        code: str,
        response: Response,
        service: Annotated[GameService, Depends(service_dependency)],
        authorization: Annotated[str | None, Header()] = None,
    ):
        response.headers["Vary"] = "Authorization"
        response.headers["Pragma"] = "no-cache"
        return service.snapshot(code, authorization)

    @router.post("/{code}/votes", response_model=VoteAccepted)
    def cast_vote(
        code: str,
        body: VoteInput,
        service: Annotated[GameService, Depends(service_dependency)],
        authorization: Annotated[str | None, Header()] = None,
    ):
        return service.vote(code, authorization, body.round, body.candidate_player_id)

    @router.post("/{code}/sabotage", response_model=SabotageAccepted)
    def sabotage(
        code: str,
        body: SabotageInput,
        service: Annotated[GameService, Depends(service_dependency)],
        authorization: Annotated[str | None, Header()] = None,
    ):
        return service.sabotage(code, authorization, body.round, body.action)

    @router.post("/{code}/role-abilities", response_model=AbilityReceipt)
    def use_role_ability(
        code: str,
        body: RoleAbilityInput,
        response: Response,
        service: Annotated[GameService, Depends(service_dependency)],
        authorization: Annotated[str | None, Header()] = None,
    ):
        response.headers["Vary"] = "Authorization"
        return service.use_role_ability(
            code,
            authorization,
            body.round,
            body.action,
            str(body.request_id),
            str(body.target_player_id) if body.target_player_id else None,
        )

    @router.post("/{code}/discussion/ready", response_model=ReadyAccepted)
    def discussion_ready(
        code: str,
        body: ReadyInput,
        service: Annotated[GameService, Depends(service_dependency)],
        authorization: Annotated[str | None, Header()] = None,
    ):
        return service.discussion_ready(code, authorization, body.round, body.ready)

    @router.get("/{code}/chat", response_model=ChatHistory)
    def get_chat(
        code: str,
        response: Response,
        service: Annotated[GameService, Depends(service_dependency)],
        after: Annotated[int, Query(ge=0, le=2**63 - 1)] = 0,
        authorization: Annotated[str | None, Header()] = None,
    ):
        response.headers["Vary"] = "Authorization"
        return service.chat_messages(code, authorization, after)

    @router.post("/{code}/chat", response_model=ChatMessage, status_code=201)
    def send_chat(
        code: str,
        body: ChatInput,
        service: Annotated[GameService, Depends(service_dependency)],
        authorization: Annotated[str | None, Header()] = None,
    ):
        return service.send_chat(code, authorization, str(body.client_id), body.text)

    return router
