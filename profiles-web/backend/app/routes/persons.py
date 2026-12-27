import secrets
from datetime import date

from flask import Blueprint, g, jsonify, request
from sqlalchemy import or_, select
from werkzeug.exceptions import BadRequest, NotFound

from .. import db
from ..auth_utils import require_auth
from ..models import FieldDef, Group, Person, Share
from ..serializers import days_until_birthday, person_json
from ..sync_service import default_group, ensure_defaults, new_id, record_change
from ..validation import HASH_RE, get, int_arg, iso_date, json_body, text

persons_bp = Blueprint("persons", __name__)

SORTS = {
    "name": lambda: [Person.first_name, Person.surname],
    "-name": lambda: [Person.first_name.desc(), Person.surname.desc()],
    "age": lambda: [Person.birth_date.desc()],          # youngest first
    "-age": lambda: [Person.birth_date],                # oldest first
    "recent": lambda: [Person.updated_at.desc()],
}
SORT_NAMES = list(SORTS) + ["birthday"]                 # birthday = next birthday first


def own_person(person_id):
    """The current user's person or 404 (other users' people are invisible)."""
    p = db.session.get(Person, person_id)
    if p is None or p.user_id != g.user.id:
        raise NotFound("Person not found")
    return p


def share_tokens(person_ids):
    rows = db.session.scalars(select(Share).where(Share.user_id == g.user.id, Share.person_id.in_(person_ids)))
    return {s.person_id: s.token for s in rows}


def to_json(people):
    default = default_group(g.user.id)
    tokens = share_tokens([p.id for p in people])
    return [person_json(p, default, tokens.get(p.id)) for p in people]


def check_value(field, value):
    """A custom field value must match the field type."""
    if value in (None, ""):
        return ""
    if not isinstance(value, (str, int, float)) or isinstance(value, bool):
        raise BadRequest(f"'{field.name}' must be text")
    value = str(value).strip()
    try:
        if field.type == "NUMBER":
            float(value)
        elif field.type == "DATE":
            date.fromisoformat(value)
        elif field.type == "BOOLEAN" and value not in ("true", "false"):
            raise ValueError
    except ValueError:
        raise BadRequest(f"'{field.name}' must be of type {field.type}")
    if len(value) > 2000:
        raise BadRequest(f"'{field.name}' is too long")
    return value


def read_person(data, person_id):
    """Validates the web form and returns the full sync record."""
    birth = iso_date(get(data, "birth_date", str), "birth_date")
    if birth > date.today():
        raise BadRequest("'birth_date' can't be in the future")

    group_id = get(data, "group_id", str, required=False)
    if group_id:
        group = db.session.get(Group, group_id)
        if group is None or group.user_id != g.user.id:
            raise BadRequest("Unknown group")
    else:
        group_id = default_group(g.user.id).id

    photo = get(data, "photo", str, required=False)
    if photo and not HASH_RE.match(photo):
        raise BadRequest("'photo' must be a sha256 id")

    values = {}
    for field_id, value in (get(data, "values", dict, required=False) or {}).items():
        field = db.session.get(FieldDef, field_id)
        if field is None or field.user_id != g.user.id:
            raise BadRequest("Unknown custom field")
        value = check_value(field, value)
        if value:
            values[field_id] = value

    return {
        "id": person_id,
        "first_name": text(data, "first_name", 100),
        "surname": text(data, "surname", 100),
        "name": text(data, "name", 100, required=False),
        "birth_date": birth.isoformat(),
        "group_id": group_id,
        "met": text(data, "met", 2000, required=False),
        "subtitle": text(data, "subtitle", 200, required=False),
        "photo": photo or None,
        "phone": text(data, "phone", 50, required=False) or None,
        "telegram": text(data, "telegram", 100, required=False) or None,
        "instagram": text(data, "instagram", 100, required=False) or None,
        "other_media": text(data, "other_media", 300, required=False) or None,
        "values": values,
    }


@persons_bp.get("/")
@require_auth
def list_persons():
    """?search= &group_id= &sort=name|-name|birthday|age|-age|recent &page= &page_size="""
    search = request.args.get("search", "").strip()
    group_id = request.args.get("group_id", "").strip()
    sort = request.args.get("sort", "name")
    if sort not in SORT_NAMES:
        raise BadRequest(f"'sort' must be one of: {', '.join(SORT_NAMES)}")
    page = int_arg("page", 1, 1, 100000)
    page_size = int_arg("page_size", 10, 1, 50)

    query = select(Person).where(Person.user_id == g.user.id)
    if search:
        like = f"%{search}%"
        query = query.where(or_(Person.first_name.ilike(like), Person.surname.ilike(like),
                                Person.name.ilike(like), Person.subtitle.ilike(like)))
    if group_id:
        group = db.session.get(Group, group_id)
        if group is None or group.user_id != g.user.id:
            raise BadRequest("Unknown group")
        # "No group" also holds people whose group was deleted
        query = query.where(or_(Person.group_id == group_id, Person.group_id.is_(None))
                            if group.is_default else Person.group_id == group_id)

    if sort == "birthday":                       # computed in Python: next birthday first
        people = sorted(db.session.scalars(query).all(),
                        key=lambda p: (days_until_birthday(p.birth_date), p.first_name))
        total = len(people)
        items = people[(page - 1) * page_size: page * page_size]
    else:
        result = db.paginate(query.order_by(*SORTS[sort](), Person.id),
                             page=page, per_page=page_size, error_out=False)
        total, items = result.total, result.items

    return jsonify({"items": to_json(items), "total": total, "page": page, "page_size": page_size,
                    "pages": max(1, -(-total // page_size))}), 200


@persons_bp.get("/upcoming")
@require_auth
def upcoming():
    """Birthdays in the next ?days= days (default 30), soonest first."""
    days = int_arg("days", 30, 1, 366)
    people = db.session.scalars(select(Person).where(Person.user_id == g.user.id)).all()
    soon = sorted((p for p in people if days_until_birthday(p.birth_date) <= days),
                  key=lambda p: days_until_birthday(p.birth_date))
    return jsonify(to_json(soon)), 200


@persons_bp.get("/<person_id>")
@require_auth
def get_person(person_id):
    return jsonify(to_json([own_person(person_id)])[0]), 200


@persons_bp.post("/")
@require_auth
def create_person():
    ensure_defaults(g.user)
    record = read_person(json_body(), new_id())
    record_change(g.user, [{"op": "upsert", "kind": "person", "id": record["id"], "data": record}])
    db.session.commit()
    return jsonify(to_json([own_person(record["id"])])[0]), 201


@persons_bp.put("/<person_id>")
@require_auth
def update_person(person_id):
    own_person(person_id)
    ensure_defaults(g.user)
    record = read_person(json_body(), person_id)
    record_change(g.user, [{"op": "upsert", "kind": "person", "id": person_id, "data": record}])
    db.session.commit()
    return jsonify(to_json([own_person(person_id)])[0]), 200


@persons_bp.delete("/<person_id>")
@require_auth
def delete_person(person_id):
    own_person(person_id)
    record_change(g.user, [{"op": "delete", "kind": "person", "id": person_id}])
    db.session.execute(Share.__table__.delete().where(Share.person_id == person_id))
    db.session.commit()
    return "", 204


@persons_bp.post("/<person_id>/share")
@require_auth
def share(person_id):
    """Creates (or returns) a public read-only link to the person's card."""
    own_person(person_id)
    existing = db.session.scalar(select(Share).where(Share.person_id == person_id))
    if existing:
        return jsonify({"token": existing.token}), 200
    s = Share(token=secrets.token_urlsafe(16), user_id=g.user.id, person_id=person_id)
    db.session.add(s)
    db.session.commit()
    return jsonify({"token": s.token}), 201


@persons_bp.delete("/<person_id>/share")
@require_auth
def unshare(person_id):
    own_person(person_id)
    db.session.execute(Share.__table__.delete().where(Share.person_id == person_id))
    db.session.commit()
    return "", 204

