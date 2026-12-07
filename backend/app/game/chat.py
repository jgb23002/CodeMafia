"""Room chat rules: what a message may contain and how often a player may send."""

import unicodedata
from dataclasses import dataclass
from datetime import datetime, timedelta

MAX_MESSAGE_LENGTH = 300
MESSAGE_LIMIT = 5
MESSAGE_WINDOW = timedelta(seconds=10)
HISTORY_PAGE = 200

# Embedding/override/isolate controls can reorder the text and names around a message.
_BIDI_CONTROLS = {*range(0x202A, 0x202F), *range(0x2066, 0x206A)}


@dataclass(frozen=True)
class ChatRecord:
    message_id: int
    player_id: str | None
    display_name: str | None
    avatar_id: str | None
    is_bot: bool
    text: str
    sent_at: datetime


def clean_message(text: str) -> str | None:
    """One plain-text line, or None when it is empty, too long or not storable.

    Joiners used inside emoji and several scripts are kept. Text is never
    interpreted as markup; the browser renders it as plain text.
    """
    collapsed = " ".join(text.split())
    kept = "".join(
        char
        for char in collapsed
        if unicodedata.category(char) != "Cc" and ord(char) not in _BIDI_CONTROLS
    ).strip()
    if any(unicodedata.category(char) == "Cs" for char in kept):
        return None
    if not any(unicodedata.category(char)[0] not in "CZ" for char in kept):
        return None
    return kept if len(kept) <= MAX_MESSAGE_LENGTH else None
