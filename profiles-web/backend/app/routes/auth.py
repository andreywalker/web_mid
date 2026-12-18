from flask import Blueprint, g, jsonify
from sqlalchemy import delete, func, select
from werkzeug.exceptions import BadRequest, Conflict, Unauthorized
from werkzeug.security import check_password_hash, generate_password_hash

from .. import db
from ..auth_utils import create_token, require_auth
from ..models import FieldDef, Group, Person, Token, User
from ..serializers import iso
from ..validation import EMAIL_RE, json_body, text

auth_bp = Blueprint("auth", __name__)

MIN_PASSWORD = 8


def user_json(user):
    return {"id": user.id, "email": user.email, "display_name": user.display_name,
            "created_at": iso(user.created_at)}


def check_password(value, key="password"):
    if not isinstance(value, str) or len(value) < MIN_PASSWORD:
        raise BadRequest(f"'{key}' must be at least {MIN_PASSWORD} characters")
    if len(value) > 128:
        raise BadRequest(f"'{key}' is too long")
    return value


@auth_bp.post("/register")
def register():
    data = json_body()
    email = text(data, "email", 254).lower()
    if not EMAIL_RE.match(email):
        raise BadRequest("Invalid email")
    name = text(data, "display_name", 100)
    password = check_password(data.get("password"))
    if db.session.scalar(select(User).where(User.email == email)):
        raise Conflict("An account with this email already exists")

    user = User(email=email, display_name=name, password_hash=generate_password_hash(password))
    db.session.add(user)
    db.session.flush()
    token = create_token(user)
    db.session.commit()
    return jsonify({"token": token, "user": user_json(user)}), 201


@auth_bp.post("/login")
def login():
    data = json_body()
    email = text(data, "email", 254).lower()
    password = data.get("password")
    user = db.session.scalar(select(User).where(User.email == email))
    # the same answer for "no such user" and "wrong password"
    if user is None or not isinstance(password, str) or not check_password_hash(user.password_hash, password):
        raise Unauthorized("Wrong email or password")
    token = create_token(user)
    db.session.commit()
    return jsonify({"token": token, "user": user_json(user)}), 200


@auth_bp.post("/logout")
@require_auth
def logout():
    db.session.delete(g.token)                   # ends this session only
    db.session.commit()
    return jsonify({"message": "Signed out"}), 200


def count(model):
    return db.session.scalar(select(func.count()).select_from(model).where(model.user_id == g.user.id))


@auth_bp.get("/me")
@require_auth
def me():
    """Profile and backup summary (same format as the phone app expects)."""
    result = {
        "user": user_json(g.user),
        "backup": {"revision": g.user.revision, "updated_at": iso(g.user.updated_at),
                   "persons": count(Person), "groups": count(Group), "fields": count(FieldDef)},
    }
    db.session.commit()                          # saves token.last_used_at
    return jsonify(result), 200


@auth_bp.patch("/me")
@require_auth
def update_me():
    g.user.display_name = text(json_body(), "display_name", 100)
    db.session.commit()
    return jsonify({"user": user_json(g.user)}), 200


@auth_bp.post("/change-password")
@require_auth
def change_password():
    data = json_body()
    old = data.get("old_password")
    if not isinstance(old, str) or not check_password_hash(g.user.password_hash, old):
        raise BadRequest("Current password is wrong")
    g.user.password_hash = generate_password_hash(check_password(data.get("new_password"), "new_password"))
    # sign out every other device; this session stays
    db.session.execute(delete(Token).where(Token.user_id == g.user.id, Token.token_hash != g.token.token_hash))
    db.session.commit()
    return jsonify({"message": "Password changed"}), 200
