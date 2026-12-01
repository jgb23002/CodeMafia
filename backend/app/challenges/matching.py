"""How a submitted answer is compared with a challenge's accepted answers.

Players shouldn't lose a try over formatting, so both sides are reduced to a
canonical form before comparing:

- Outer spaces are trimmed and repeated inner spaces collapse to one.
- Capital letters are ignored: ``hello`` matches ``HELLO``.
- Numbers compare by value: ``12``, ``12.0``, ``+12`` and ``012`` all match ``12``.
- Comma-separated lists compare item by item, ignoring spaces around commas:
  ``1, 2, 4`` matches ``1,2,4``. Order still matters.

Submitted code is never executed; this is text comparison only.
"""

import re
from decimal import Decimal

_NUMBER = re.compile(r"[+-]?(?:\d+(?:\.\d*)?|\.\d+)")


def _canonical_number(text: str) -> str | None:
    if not _NUMBER.fullmatch(text):
        return None
    value = Decimal(text)
    if value == value.to_integral_value():
        return str(int(value))  # 12.0 -> "12", -0 -> "0", 012 -> "12"
    return format(value.normalize(), "f")  # 2.50 -> "2.5"


def _canonical_item(text: str) -> str:
    text = " ".join(text.split())
    number = _canonical_number(text)
    return number if number is not None else text.casefold()


def canonical_answer(text: str) -> str:
    """The form both the submitted and the accepted answers are reduced to."""
    return ",".join(_canonical_item(part) for part in text.strip().split(","))


def answer_matches(answer_key: dict, submitted: str) -> bool:
    submitted_form = canonical_answer(submitted)
    return any(
        submitted_form == canonical_answer(accepted)
        for accepted in answer_key["accepted"]
    )
