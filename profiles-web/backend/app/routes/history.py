import time
from datetime import datetime, timezone

from flask import Blueprint, current_app, g, jsonify
from sqlalchemy import select

from .. import db
from ..auth_utils import require_auth
from ..models import Block
from ..serializers import iso
from ..validation import int_arg

history_bp = Blueprint("history", __name__)


def label(kind, data):
    if kind == "person":
        return f"{data.get('first_name', '')} {data.get('surname', '')}".strip()
    return data.get("name", "")


@history_bp.get("/")
@require_auth
def history():
    """Changes of the last 30 days from every device, newest first. ?page= &page_size="""
    page = int_arg("page", 1, 1, 100000)
    page_size = int_arg("page_size", 20, 1, 50)
    since_ms = int((time.time() - current_app.config["HISTORY_DAYS"] * 86400) * 1000)

    blocks = db.session.scalars(
        select(Block).where(Block.user_id == g.user.id).order_by(Block.last_change_at, Block.seq)).all()

    names, entries = {}, []
    for b in blocks:                          # replay to know created / edited / deleted and the names
        changes = []
        for op in b.ops:
            key = (op["kind"], op["id"])
            if op["op"] == "upsert":
                action = "edited" if key in names else "created"
                names[key] = label(op["kind"], op["data"])
            else:
                action = "deleted"
            changes.append({"kind": op["kind"], "id": op["id"], "action": action,
                            "label": names.get(key) or op["kind"]})
            if op["op"] == "delete":
                names.pop(key, None)
        if b.last_change_at >= since_ms:
            entries.append({
                "id": b.block_id,
                "source": "web" if b.device_id == "web" else "phone",
                "time": iso(datetime.fromtimestamp(b.last_change_at / 1000, tz=timezone.utc)),
                "changes": changes,
            })

    entries.reverse()
    total = len(entries)
    return jsonify({"items": entries[(page - 1) * page_size: page * page_size], "total": total,
                    "page": page, "page_size": page_size, "pages": max(1, -(-total // page_size))}), 200
