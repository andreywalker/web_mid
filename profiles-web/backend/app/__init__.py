import os

from flask import Flask, jsonify
from flask_sqlalchemy import SQLAlchemy
from werkzeug.exceptions import HTTPException

from .config import Config

db = SQLAlchemy()


def create_app(test_config=None):
    app = Flask(__name__)
    app.config.from_object(Config)
    if test_config:
        app.config.update(test_config)
    app.url_map.strict_slashes = False          # /api/persons and /api/persons/ both work

    os.makedirs(app.instance_path, exist_ok=True)
    if not app.config["SQLALCHEMY_DATABASE_URI"]:
        app.config["SQLALCHEMY_DATABASE_URI"] = f"sqlite:///{os.path.join(app.instance_path, 'profiles.db')}"
    if not app.config["PHOTO_DIR"]:
        app.config["PHOTO_DIR"] = os.path.join(app.instance_path, "photos")

    db.init_app(app)

    from .routes.auth import auth_bp
    from .routes.fields import fields_bp
    from .routes.groups import groups_bp
    from .routes.history import history_bp
    from .routes.persons import persons_bp
    from .routes.photos import photos_bp
    from .routes.public import public_bp
    from .routes.sync import sync_bp
    from .routes.system import system_bp

    app.register_blueprint(system_bp, url_prefix="/api")
    app.register_blueprint(auth_bp, url_prefix="/api/auth")
    app.register_blueprint(persons_bp, url_prefix="/api/persons")
    app.register_blueprint(groups_bp, url_prefix="/api/groups")
    app.register_blueprint(fields_bp, url_prefix="/api/fields")
    app.register_blueprint(history_bp, url_prefix="/api/history")
    app.register_blueprint(public_bp, url_prefix="/api/public")
    app.register_blueprint(sync_bp, url_prefix="/api/sync")
    app.register_blueprint(photos_bp, url_prefix="/api/photos")

    # Every error is JSON: {"error": "..."}
    @app.errorhandler(HTTPException)
    def http_error(e):
        return jsonify({"error": e.description or e.name}), e.code

    @app.errorhandler(Exception)
    def unexpected_error(e):
        app.logger.exception("Unexpected error")
        db.session.rollback()
        return jsonify({"error": "Internal server error"}), 500

    with app.app_context():
        from . import models  # noqa: F401  (registers the tables)
        db.create_all()

    return app
