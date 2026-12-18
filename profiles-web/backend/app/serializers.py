"""Model -> JSON.

*_record(): the exact record format the Android app sends and receives in sync.
person_json(): the richer format the web app uses (age, next birthday, group name, ...).
"""
from datetime import date, timezone


def iso(dt):
    """ISO time with a UTC offset (SQLite drops the zone when reading back)."""
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.isoformat()


def group_record(g):
    return {"id": g.id, "name": g.name, "is_default": g.is_default}


def field_record(f):
    return {"id": f.id, "name": f.name, "type": f.type, "deletable": f.deletable,
            "position": f.position, "built_in_key": f.built_in_key}


def person_record(p, default_group_id=None):
    return {
        "id": p.id,
        "first_name": p.first_name,
        "surname": p.surname,
        "name": p.name,
        "birth_date": p.birth_date.isoformat(),
        "group_id": p.group_id or default_group_id or "",
        "met": p.met,
        "subtitle": p.subtitle,
        "photo": p.photo,
        "phone": p.phone,
        "telegram": p.telegram,
        "instagram": p.instagram,
        "other_media": p.other_media,
        "values": {v.field_id: v.value for v in p.values},
    }


# ---------- birthdays ----------

def _on_year(birth, year):
    """Birthday in a given year. Feb 29 becomes Feb 28 in non-leap years."""
    try:
        return birth.replace(year=year)
    except ValueError:
        return date(year, 2, 28)


def next_birthday(birth, today=None):
    today = today or date.today()
    nb = _on_year(birth, today.year)
    return nb if nb >= today else _on_year(birth, today.year + 1)


def age(birth, today=None):
    today = today or date.today()
    return today.year - birth.year - ((today.month, today.day) < (birth.month, birth.day))


def days_until_birthday(birth, today=None):
    today = today or date.today()
    return (next_birthday(birth, today) - today).days


def field_order(f):
    """Fields that can be deleted first (by position), Facts last."""
    return (not f.deletable, f.position, f.name.lower())


def person_json(p, default_group=None, share_token=None):
    today = date.today()
    group = p.group or default_group
    nb = next_birthday(p.birth_date, today)
    values = sorted(p.values, key=lambda v: field_order(v.field))
    return {
        **person_record(p, default_group.id if default_group else None),
        "group": group_record(group) if group else None,
        "age": age(p.birth_date, today),
        "next_birthday": nb.isoformat(),
        "days_until_birthday": (nb - today).days,
        "turns": nb.year - p.birth_date.year,
        "custom_fields": [
            {"field_id": v.field_id, "name": v.field.name, "type": v.field.type,
             "built_in_key": v.field.built_in_key, "value": v.value}
            for v in values
        ],
        "share_token": share_token,
        "updated_at": iso(p.updated_at),
    }
