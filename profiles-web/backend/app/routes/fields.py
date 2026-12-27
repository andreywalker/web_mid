from flask import Blueprint, g, jsonify
from sqlalchemy import func, select
from werkzeug.exceptions import BadRequest, Conflict, NotFound

from .. import db
from ..auth_utils import require_auth
from ..models import FIELD_TYPES, FieldDef
from ..serializers import field_order, field_record
from ..sync_service import ensure_defaults, new_id, record_change
from ..validation import get, json_body, text

fields_bp = Blueprint("fields", __name__)


def own_field(field_id):
    field = db.session.get(FieldDef, field_id)
    if field is None or field.user_id != g.user.id:
        raise NotFound("Field not found")
    return field


def check_unique(name, except_id=None):
    query = select(FieldDef.id).where(FieldDef.user_id == g.user.id, func.lower(FieldDef.name) == name.lower())
    if except_id:
        query = query.where(FieldDef.id != except_id)
    if db.session.scalar(query):
        raise Conflict("A field with this name already exists")


def read_type(data, default=None):
    value = get(data, "type", str, required=default is None) or default
    if value not in FIELD_TYPES:
        raise BadRequest(f"'type' must be one of: {', '.join(FIELD_TYPES)}")
    return value


@fields_bp.get("/")
@require_auth
def list_fields():
    """All custom fields, Facts last."""
    ensure_defaults(g.user)
    db.session.commit()
    fields = db.session.scalars(select(FieldDef).where(FieldDef.user_id == g.user.id)).all()
    return jsonify([field_record(f) for f in sorted(fields, key=field_order)]), 200


@fields_bp.post("/")
@require_auth
def create_field():
    data = json_body()
    name = text(data, "name", 100)
    check_unique(name)
    last = db.session.scalar(select(func.max(FieldDef.position)).where(
        FieldDef.user_id == g.user.id, FieldDef.deletable.is_(True)))
    field_id = new_id()
    record_change(g.user, [{"op": "upsert", "kind": "field", "id": field_id, "data": {
        "name": name, "type": read_type(data, "TEXT"), "deletable": True,
        "position": (last if last is not None else -1) + 1, "built_in_key": None}}])
    db.session.commit()
    return jsonify(field_record(own_field(field_id))), 201


@fields_bp.patch("/<field_id>")
@require_auth
def update_field(field_id):
    field = own_field(field_id)
    data = json_body()
    record = field_record(field)
    if "name" in data:
        record["name"] = text(data, "name", 100)
        check_unique(record["name"], field_id)
        record["built_in_key"] = None if record["name"] != field.name else field.built_in_key
        if not field.deletable:
            record["built_in_key"] = field.built_in_key     # Facts keeps its key
    if "type" in data:
        record["type"] = read_type(data)
    record_change(g.user, [{"op": "upsert", "kind": "field", "id": field_id, "data": record}])
    db.session.commit()
    return jsonify(field_record(own_field(field_id))), 200


@fields_bp.delete("/<field_id>")
@require_auth
def delete_field(field_id):
    """Removes the field and its values from every person. Facts can't be deleted."""
    if not own_field(field_id).deletable:
        raise BadRequest("This field can't be deleted")
    record_change(g.user, [{"op": "delete", "kind": "field", "id": field_id}])
    db.session.commit()
    return "", 204
