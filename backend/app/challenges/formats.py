"""Challenge answer formats and the public parts of a challenge (Gabriella, challenge section).

A challenge's private ``answer_key`` holds its accepted answers and, optionally, how it is
presented: an answer type and display fields. Keeping them in ``answer_key`` means no schema
change: existing challenges (CM01–CM10 and the private release set) keep working as plain
text questions, and nothing here is ever sent wholesale. Only the allow-listed fields below
reach players, and the explanation and correct answer only once nobody can answer anymore.

Answer types:
- ``TEXT`` (default): the team's rule in matching.py (capitals and spaces ignored, numbers by value).
- ``NUMBER``: the answer must be a number; compared by value (``6.0`` = ``6``).
- ``CHOICE``: the answer is one of the option letters (``b`` = ``B``).
A wrong-format answer (``six`` for a number, ``E`` for A–D) is refused before it counts as a try.
"""

from .matching import _NUMBER  # same number shape the team's matcher uses

ANSWER_TYPES = ("TEXT", "NUMBER", "CHOICE")
# Optional presentation keys allowed next to "accepted" inside answer_key.
PUBLIC_TEXT_FIELDS = ("title", "background", "code", "hint", "category", "difficulty")
PRIVATE_TEXT_FIELDS = ("explanation",)
FORMAT_KEYS = {"answer_type", "options", *PUBLIC_TEXT_FIELDS, *PRIVATE_TEXT_FIELDS}

NUMBER_FORMAT_MESSAGE = "Enter a number, for example 6 or 6.5."
CHOICE_FORMAT_MESSAGE = "Pick one of the options."


def answer_type(answer_key: dict) -> str:
    return answer_key.get("answer_type", "TEXT")


def option_ids(answer_key: dict) -> list[str]:
    return [option["id"] for option in answer_key.get("options") or []]


def format_problem(answer_key: dict, submitted: str) -> str | None:
    """A player-facing message when ``submitted`` has the wrong format, else None."""
    kind = answer_type(answer_key)
    text = submitted.strip()
    if kind == "NUMBER" and not _NUMBER.fullmatch(text):
        return NUMBER_FORMAT_MESSAGE
    if kind == "CHOICE" and text.upper() not in option_ids(answer_key):
        return CHOICE_FORMAT_MESSAGE
    return None


def public_details(
    answer_key: dict, *, reveal: bool, clue_hidden: bool = False
) -> dict:
    """Allow-listed display fields. ``reveal`` adds the explanation and the correct answer."""
    details: dict = {"answer_type": answer_type(answer_key)}
    for field in PUBLIC_TEXT_FIELDS:
        details[field] = answer_key.get(field)
    options = answer_key.get("options")
    details["options"] = (
        [{"id": option["id"], "text": option["text"]} for option in options]
        if options
        else None
    )
    if clue_hidden:
        # HIDE_CLUE sabotage: the escape prompt is masked by the service; hide the clues too.
        details["background"] = details["hint"] = details["code"] = None
    details["explanation"] = answer_key.get("explanation") if reveal else None
    details["correct_answer"] = answer_key["accepted"][0] if reveal else None
    return details


def validate_format(answer_key: dict) -> None:
    """Raise ValueError when a seed row's optional format fields are inconsistent."""
    extra = set(answer_key) - {"accepted"} - FORMAT_KEYS
    if extra:
        raise ValueError("Unexpected answer_key fields.")
    kind = answer_type(answer_key)
    if kind not in ANSWER_TYPES:
        raise ValueError("Unknown answer type.")
    for field in (*PUBLIC_TEXT_FIELDS, *PRIVATE_TEXT_FIELDS):
        value = answer_key.get(field)
        if value is not None and not isinstance(value, str):
            raise ValueError("Display fields must be text.")
    options = answer_key.get("options")
    accepted = answer_key["accepted"]
    if kind == "CHOICE":
        ids = option_ids(answer_key)
        if (
            not options
            or len(ids) != len(set(ids))
            or any(set(option) != {"id", "text"} for option in options)
            or any(not (len(i) == 1 and i.isalpha() and i.isupper()) for i in ids)
            or any(answer not in ids for answer in accepted)
        ):
            raise ValueError(
                "Multiple-choice answers must be one of the option letters."
            )
    elif options is not None:
        raise ValueError("Only multiple-choice challenges have options.")
    if kind == "NUMBER" and any(not _NUMBER.fullmatch(answer) for answer in accepted):
        raise ValueError("Number challenges need number answers.")
