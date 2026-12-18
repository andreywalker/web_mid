"""Change blocks: the one way data is written, for the phone AND the web.

A block = all changes of one user action:
    {"op": "upsert", "kind": "person", "id": "<uuid>", "data": {...whole record...}}
    {"op": "delete", "kind": "group",  "id": "<uuid>"}

Blocks are applied whole, ordered by the time of their last change. If an older block
arrives late (a phone was offline), the user's data is rebuilt by replaying all blocks.
Every accepted block raises the user's revision, so phones know there is something to pull.
"""
import time
import uuid

from sqlalchemy import delete, func, select, update
from werkzeug.exceptions import BadRequest

from . import db
from .models import FIELD_TYPES, Block, FieldDef, FieldValue, Group, Person, utcnow
from .validation import UUID_RE, get, iso_date

KINDS = ("group", "field", "person")
MODELS = {"group": Group, "field": FieldDef, "person": Person}

# Order inside a block: create parents first, delete children first.
APPLY_ORDER = [("upsert", "group"), ("upsert", "field"), ("upsert", "person"),
               ("delete", "person"), ("delete", "field"), ("delete", "group")]


def new_id():
    return str(uuid.uuid4())


# ---------- reading blocks sent by a phone ----------

def parse_block(raw, index):
    where = f"blocks[{index}]"
    block_id = get(raw, "id", str, where)
    if not UUID_RE.match(block_id):
        raise BadRequest(f"{where}: 'id' must be a UUID")
    ops = get(raw, "ops", list, where)
    if not ops:
        raise BadRequest(f"{where}: 'ops' must not be empty")
    return {
        "block_id": block_id,
        "device_id": get(raw, "device_id", str, where)[:64],
        "last_change_at": get(raw, "last_change_at", int, where),
        "ops": [parse_op(op, f"{where}.ops[{j}]") for j, op in enumerate(ops)],
    }


def parse_op(op, where):
    kind = get(op, "kind", str, where)
    if kind not in KINDS:
        raise BadRequest(f"{where}: unknown kind '{kind}'")
    rec_id = get(op, "id", str, where)
    if not UUID_RE.match(rec_id):
        raise BadRequest(f"{where}: 'id' must be a UUID")
    action = get(op, "op", str, where)
    if action == "upsert":
        return {"op": "upsert", "kind": kind, "id": rec_id, "data": get(op, "data", dict, where)}
    if action == "delete":
        return {"op": "delete", "kind": kind, "id": rec_id}
    raise BadRequest(f"{where}: 'op' must be 'upsert' or 'delete'")


# ---------- applying operations to the tables ----------

def _owned(kind, user_id, rec_id):
    obj = db.session.get(MODELS[kind], rec_id)
    if obj is not None and obj.user_id != user_id:
        raise BadRequest("This id belongs to another account")
    return obj


def _str(d, key, max_len, default=""):
    value = d.get(key)
    return str(value).strip()[:max_len] if value is not None else default


def _opt(d, key, max_len):
    value = _str(d, key, max_len, None)
    return value or None


def _upsert_group(user_id, rec_id, d):
    g = _owned("group", user_id, rec_id) or Group(id=rec_id, user_id=user_id)
    g.name = _str(d, "name", 100) or "Group"
    g.is_default = bool(d.get("is_default"))
    db.session.add(g)


def _upsert_field(user_id, rec_id, d):
    f = _owned("field", user_id, rec_id) or FieldDef(id=rec_id, user_id=user_id)
    f.name = _str(d, "name", 100) or "Field"
    f.type = d.get("type") if d.get("type") in FIELD_TYPES else "TEXT"
    f.deletable = d.get("deletable") is not False
    f.position = d.get("position") if isinstance(d.get("position"), int) else 0
    f.built_in_key = _opt(d, "built_in_key", 30)
    db.session.add(f)


def _upsert_person(user_id, rec_id, d):
    p = _owned("person", user_id, rec_id) or Person(id=rec_id, user_id=user_id)
    p.first_name = _str(d, "first_name", 100) or "?"
    p.surname = _str(d, "surname", 100)
    p.name = _str(d, "name", 100)
    p.birth_date = iso_date(d.get("birth_date"), "birth_date")
    p.met = _str(d, "met", 2000)
    p.subtitle = _str(d, "subtitle", 200)
    photo = d.get("photo")
    p.photo = photo if isinstance(photo, str) and len(photo) == 64 else None
    p.phone, p.telegram = _opt(d, "phone", 50), _opt(d, "telegram", 100)
    p.instagram, p.other_media = _opt(d, "instagram", 100), _opt(d, "other_media", 300)

    group = db.session.get(Group, d.get("group_id")) if isinstance(d.get("group_id"), str) else None
    p.group_id = group.id if group is not None and group.user_id == user_id else None
    db.session.add(p)

    # custom values: update in place (re-inserting the same key in one flush would clash)
    wanted = {}
    for field_id, value in (d.get("values") or {}).items():
        field = db.session.get(FieldDef, field_id)
        if field is not None and field.user_id == user_id and value not in (None, ""):
            wanted[field_id] = str(value)[:2000]
    current = {v.field_id: v for v in p.values}
    for field_id, v in current.items():
        if field_id not in wanted:
            p.values.remove(v)
        else:
            v.value = wanted[field_id]
    for field_id, value in wanted.items():
        if field_id not in current:
            p.values.append(FieldValue(field_id=field_id, value=value))


def _delete(kind, user_id, rec_id):
    obj = _owned(kind, user_id, rec_id)
    if obj is None:
        return
    if kind == "group":   # its people stay, without a group (shown as "No group")
        db.session.execute(update(Person).where(Person.group_id == rec_id).values(group_id=None))
    db.session.delete(obj)


UPSERTS = {"group": _upsert_group, "field": _upsert_field, "person": _upsert_person}


def apply_ops(user_id, ops):
    # if one block touches the same record twice, its last operation wins
    final = {}
    for op in ops:
        final[(op["kind"], op["id"])] = op
    for action, kind in APPLY_ORDER:
        for op in final.values():
            if op["op"] == action and op["kind"] == kind:
                if action == "upsert":
                    UPSERTS[kind](user_id, op["id"], op["data"])
                else:
                    _delete(kind, user_id, op["id"])
        db.session.flush()


def rebuild(user_id):
    """Throw away the current data and replay every block in order."""
    person_ids = select(Person.id).where(Person.user_id == user_id)
    db.session.execute(delete(FieldValue).where(FieldValue.person_id.in_(person_ids)))
    db.session.execute(delete(Person).where(Person.user_id == user_id))
    db.session.execute(delete(FieldDef).where(FieldDef.user_id == user_id))
    db.session.execute(delete(Group).where(Group.user_id == user_id))
    db.session.flush()
    db.session.expire_all()
    blocks = db.session.scalars(
        select(Block).where(Block.user_id == user_id).order_by(Block.last_change_at, Block.seq)
    ).all()
    for block in blocks:
        apply_ops(user_id, block.ops)


def store_blocks(user, parsed):
    """Save new blocks and update the data. Returns how many were new (repeats are skipped)."""
    ids = [p["block_id"] for p in parsed]
    known = set(db.session.scalars(
        select(Block.block_id).where(Block.user_id == user.id, Block.block_id.in_(ids))))
    new, seen = [], set()
    for p in parsed:
        if p["block_id"] not in known and p["block_id"] not in seen:
            seen.add(p["block_id"])
            new.append(p)
    if not new:
        return 0

    latest = latest_change(user.id)
    stored = [Block(user_id=user.id, **p) for p in new]
    db.session.add_all(stored)
    db.session.flush()

    if latest is not None and any(b.last_change_at < latest for b in stored):
        rebuild(user.id)                       # an older block arrived late
    else:
        for block in sorted(stored, key=lambda b: (b.last_change_at, b.seq)):
            apply_ops(user.id, block.ops)

    user.revision += len(stored)
    user.updated_at = utcnow()
    return len(stored)


def latest_change(user_id):
    return db.session.scalar(select(func.max(Block.last_change_at)).where(Block.user_id == user_id))


def record_change(user, ops):
    """A change made on the web: saved as one block like a phone's, so phones receive it.
    Its time is never older than the newest block, so the web edit lands on top."""
    latest = latest_change(user.id) or 0
    now_ms = max(int(time.time() * 1000), latest + 1)
    store_blocks(user, [{"block_id": new_id(), "device_id": "web", "last_change_at": now_ms, "ops": ops}])


# ---------- defaults for a new account ----------

def default_group(user_id):
    return db.session.scalar(
        select(Group).where(Group.user_id == user_id, Group.is_default.is_(True)).order_by(Group.id))


def ensure_defaults(user):
    """A new web account gets "No group" and the built-in fields, the same as the phone app.
    (An account made on the phone already has them from its first sync.)"""
    ops = []
    if default_group(user.id) is None:
        ops.append({"op": "upsert", "kind": "group", "id": new_id(),
                    "data": {"name": "No group", "is_default": True}})
    has_facts = db.session.scalar(
        select(FieldDef.id).where(FieldDef.user_id == user.id, FieldDef.built_in_key == "facts"))
    if has_facts is None:
        for name, deletable, position, key in [("Favorite color", True, 0, "favorite_color"),
                                               ("Wishlist", True, 1, "wishlist"),
                                               ("Facts", False, 0, "facts")]:
            ops.append({"op": "upsert", "kind": "field", "id": new_id(),
                        "data": {"name": name, "type": "TEXT", "deletable": deletable,
                                 "position": position, "built_in_key": key}})
    if ops:
        record_change(user, ops)
