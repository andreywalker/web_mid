from flask import Blueprint, jsonify
from sqlalchemy import text

from .. import db
from ..models import utcnow
from ..serializers import iso

system_bp = Blueprint("system", __name__)


@system_bp.get("/health")
def health():
    """Public: is the server (and its database) reachable? Used by the phone app."""
    try:
        db.session.execute(text("SELECT 1"))
    except Exception:
        db.session.rollback()
        return jsonify({"status": "error", "error": "Database unavailable"}), 503
    return jsonify({"status": "ok", "time": iso(utcnow())}), 200
