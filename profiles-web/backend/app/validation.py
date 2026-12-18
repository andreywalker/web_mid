"""Small helpers that read and check request data. They raise 400 with a clear message."""
import re
from datetime import date

from flask import request
from werkzeug.exceptions import BadRequest

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
UUID_RE = re.compile(r"^[0-9a-fA-F-]{32,36}$")
HASH_RE = re.compile(r"^[0-9a-f]{64}$")


def json_body():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        raise BadRequest("Body must be a JSON object")
    return data


def get(obj, key, kind, where="body", required=True):
    """obj[key] with a type check (bool is not accepted where int is expected)."""
    if not isinstance(obj, dict):
        raise BadRequest(f"{where} must be an object")
    if key not in obj or obj[key] is None:
        if required:
            raise BadRequest(f"{where}: '{key}' is required")
        return None
    value = obj[key]
    if not isinstance(value, kind) or (kind is int and isinstance(value, bool)):
        raise BadRequest(f"{where}: '{key}' has a wrong type")
    return value


def text(obj, key, max_len=200, required=True, where="body"):
    """A trimmed string. Optional empty strings become ''."""
    value = get(obj, key, str, where, required)
    if value is None:
        return ""
    value = value.strip()
    if required and not value:
        raise BadRequest(f"'{key}' must not be empty")
    if len(value) > max_len:
        raise BadRequest(f"'{key}' is too long (max {max_len})")
    return value


def iso_date(value, key="date"):
    try:
        return date.fromisoformat(value)
    except (TypeError, ValueError):
        raise BadRequest(f"'{key}' must be a date YYYY-MM-DD")


def int_arg(name, default, low, high):
    """Integer query parameter in [low, high], or 400."""
    raw = request.args.get(name)
    if raw is None or raw == "":
        return default
    try:
        value = int(raw)
    except ValueError:
        raise BadRequest(f"'{name}' must be an integer")
    if not low <= value <= high:
        raise BadRequest(f"'{name}' must be between {low} and {high}")
    return value
