import os

import pytest

from app import create_app, db


@pytest.fixture
def app(tmp_path):
    # SQLite by default; set TEST_DATABASE_URL to run the same tests on PostgreSQL
    url = os.getenv("TEST_DATABASE_URL", f"sqlite:///{tmp_path / 'test.db'}")
    app = create_app({"TESTING": True, "SQLALCHEMY_DATABASE_URI": url, "PHOTO_DIR": str(tmp_path / "photos")})
    yield app
    with app.app_context():
        db.session.remove()
        db.drop_all()


@pytest.fixture
def client(app):
    return app.test_client()


@pytest.fixture
def register(client):
    def _register(email="anna@example.com", name="Anna", password="secret123"):
        r = client.post("/api/auth/register", json={"email": email, "display_name": name, "password": password})
        assert r.status_code == 201, r.get_json()
        return {"Authorization": f"Bearer {r.get_json()['token']}"}
    return _register
