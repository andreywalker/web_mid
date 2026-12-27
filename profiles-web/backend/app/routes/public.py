"""Guest endpoints: a shared person card, read-only, without contacts."""
import os

from flask import Blueprint, current_app, jsonify, send_file
from werkzeug.exceptions import NotFound

from .. import db
from ..models import Person, Share
from ..serializers import person_json

public_bp = Blueprint("public", __name__)


def shared_person(token):
    share = db.session.get(Share, token)
    person = db.session.get(Person, share.person_id) if share else None
    if person is None or person.user_id != share.user_id:
        raise NotFound("This link doesn't work anymore")
    return person, share


@public_bp.get("/shared/<token>")
def shared(token):
    person, share = shared_person(token)
    full = person_json(person)
    keep = ["first_name", "surname", "name", "subtitle", "age", "next_birthday",
            "days_until_birthday", "turns", "custom_fields"]
    result = {k: full[k] for k in keep}
    result["birthday"] = person.birth_date.strftime("%m-%d")      # day and month only
    result["has_photo"] = person.photo is not None
    result["owner"] = share.user.display_name
    return jsonify(result), 200


@public_bp.get("/shared/<token>/photo")
def shared_photo(token):
    person, share = shared_person(token)
    path = os.path.join(current_app.config["PHOTO_DIR"], str(share.user_id), f"{person.photo}.jpg")
    if not person.photo or not os.path.exists(path):
        raise NotFound("No photo")
    return send_file(path, mimetype="image/jpeg")
