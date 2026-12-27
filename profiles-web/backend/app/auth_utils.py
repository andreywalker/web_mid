import hashlib
import secrets
from functools import wraps

from flask import g, request
from werkzeug.exceptions import Unauthorized

from . import db
from .models import Token, User, utcnow


def hash_token(token):
    return hashlib.sha256(token.encode()).hexdigest()


def create_token(user):
    """New login session. The client gets the token, the database keeps only its hash."""
    token = secrets.token_urlsafe(32)
    db.session.add(Token(token_hash=hash_token(token), user_id=user.id))
    return token


def require_auth(view):
    """Only with 'Authorization: Bearer <token>'. Sets g.user and g.token, otherwise 401."""

    @wraps(view)
    def wrapper(*args, **kwargs):
        header = request.headers.get("Authorization", "")
        if not header.startswith("Bearer "):
            raise Unauthorized("Sign in required")
        token = db.session.get(Token, hash_token(header[len("Bearer "):].strip()))
        user = db.session.get(User, token.user_id) if token else None
        if user is None:
            raise Unauthorized("Session expired. Sign in again")
        token.last_used_at = utcnow()
        g.user, g.token = user, token
        return view(*args, **kwargs)

    return wrapper
