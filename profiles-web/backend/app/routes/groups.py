from flask import Blueprint, g, jsonify
from sqlalchemy import func, or_, select
from werkzeug.exceptions import BadRequest, Conflict, NotFound

from .. import db
from ..auth_utils import require_auth
from ..models import Group, Person
from ..serializers import group_record, person_record
from ..sync_service import default_group, ensure_defaults, new_id, record_change
from ..validation import json_body, text

groups_bp = Blueprint("groups", __name__)


def own_group(group_id):
    group = db.session.get(Group, group_id)
    if group is None or group.user_id != g.user.id:
        raise NotFound("Group not found")
    return group


def check_unique(name, except_id=None):
    query = select(Group.id).where(Group.user_id == g.user.id, func.lower(Group.name) == name.lower())
    if except_id:
        query = query.where(Group.id != except_id)
    if db.session.scalar(query):
        raise Conflict("A group with this name already exists")


def with_count(group):
    query = select(func.count()).select_from(Person).where(Person.user_id == g.user.id)
    query = query.where(or_(Person.group_id == group.id, Person.group_id.is_(None))
                        if group.is_default else Person.group_id == group.id)
    return {**group_record(group), "person_count": db.session.scalar(query)}


@groups_bp.get("/")
@require_auth
def list_groups():
    """All groups, "No group" last, each with its number of people."""
    ensure_defaults(g.user)
    db.session.commit()
    groups = db.session.scalars(
        select(Group).where(Group.user_id == g.user.id).order_by(Group.is_default, func.lower(Group.name))).all()
    return jsonify([with_count(x) for x in groups]), 200


@groups_bp.post("/")
@require_auth
def create_group():
    name = text(json_body(), "name", 100)
    check_unique(name)
    group_id = new_id()
    record_change(g.user, [{"op": "upsert", "kind": "group", "id": group_id,
                            "data": {"name": name, "is_default": False}}])
    db.session.commit()
    return jsonify(with_count(own_group(group_id))), 201


@groups_bp.patch("/<group_id>")
@require_auth
def rename_group(group_id):
    group = own_group(group_id)
    if group.is_default:
        raise BadRequest("'No group' can't be renamed")
    name = text(json_body(), "name", 100)
    check_unique(name, group_id)
    record_change(g.user, [{"op": "upsert", "kind": "group", "id": group_id,
                            "data": {"name": name, "is_default": False}}])
    db.session.commit()
    return jsonify(with_count(own_group(group_id))), 200


@groups_bp.delete("/<group_id>")
@require_auth
def delete_group(group_id):
    """Its people move to "No group" (the same change the phone app makes)."""
    group = own_group(group_id)
    if group.is_default:
        raise BadRequest("'No group' can't be deleted")
    default_id = default_group(g.user.id).id
    ops = []
    for p in group.persons:
        record = person_record(p)
        record["group_id"] = default_id
        ops.append({"op": "upsert", "kind": "person", "id": p.id, "data": record})
    ops.append({"op": "delete", "kind": "group", "id": group_id})
    record_change(g.user, ops)
    db.session.commit()
    return "", 204
