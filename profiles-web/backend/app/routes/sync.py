"""Sync endpoints for the Android app (unchanged protocol)."""
from flask import Blueprint, current_app, g, jsonify, request
from sqlalchemy import select
from werkzeug.exceptions import BadRequest

from .. import db
from ..auth_utils import require_auth
from ..models import FieldDef, Group, Person
from ..serializers import field_record, group_record, iso, person_record
from ..sync_service import default_group, parse_block, store_blocks
from ..validation import get, json_body

sync_bp = Blueprint("sync", __name__)


def status_json(user):
    return {"revision": user.revision, "updated_at": iso(user.updated_at)}


@sync_bp.get("/status")
@require_auth
def status():
    """Cheap check: has the data changed since the phone's last pull?"""
    db.session.commit()
    return jsonify(status_json(g.user)), 200


@sync_bp.post("/push")
@require_auth
def push():
    blocks = get(json_body(), "blocks", list)
    if len(blocks) > current_app.config["MAX_BLOCKS_PER_PUSH"]:
        raise BadRequest("Too many blocks in one request")
    accepted = store_blocks(g.user, [parse_block(b, i) for i, b in enumerate(blocks)])
    db.session.commit()
    return jsonify({**status_json(g.user), "accepted": accepted}), 200


@sync_bp.get("/pull")
@require_auth
def pull():
    """All current data. ?since=<revision>: nothing is sent if it hasn't changed."""
    since = request.args.get("since", type=int)
    db.session.commit()
    if since is not None and since == g.user.revision:
        return jsonify({**status_json(g.user), "changed": False}), 200
    uid = g.user.id
    default = default_group(uid)
    return jsonify({
        **status_json(g.user), "changed": True,
        "groups": [group_record(x) for x in db.session.scalars(select(Group).where(Group.user_id == uid))],
        "fields": [field_record(x) for x in db.session.scalars(select(FieldDef).where(FieldDef.user_id == uid))],
        "persons": [person_record(x, default.id if default else None)
                    for x in db.session.scalars(select(Person).where(Person.user_id == uid))],
    }), 200
