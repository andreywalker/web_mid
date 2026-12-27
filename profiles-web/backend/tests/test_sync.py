"""The Android app's sync protocol must keep working."""
import hashlib
import uuid

P1 = str(uuid.uuid4())
G1 = str(uuid.uuid4())


def block(last_change_at, ops, device="phone-a"):
    return {"id": str(uuid.uuid4()), "device_id": device, "last_change_at": last_change_at, "ops": ops}


def person(name, group=G1):
    return {"op": "upsert", "kind": "person", "id": P1,
            "data": {"first_name": name, "surname": "Ivanova", "name": "", "birth_date": "2003-05-14",
                     "group_id": group, "met": "", "subtitle": "", "values": {}}}


def test_health(client):
    assert client.get("/api/health").get_json()["status"] == "ok"


def test_register_login_me_logout(client, register):
    h = register()
    me = client.get("/api/auth/me", headers=h).get_json()
    assert me["user"]["email"] == "anna@example.com" and me["backup"]["persons"] == 0
    assert client.post("/api/auth/login", json={"email": "ANNA@example.com", "password": "secret123"}).status_code == 200
    assert client.post("/api/auth/logout", headers=h).status_code == 200
    assert client.get("/api/auth/me", headers=h).status_code == 401


def test_register_errors(client, register):
    register()
    body = {"email": "anna@example.com", "display_name": "A", "password": "secret123"}
    assert client.post("/api/auth/register", json=body).status_code == 409
    assert client.post("/api/auth/register", json={**body, "email": "bad"}).status_code == 400
    assert client.post("/api/auth/register", json={**body, "email": "b@b.com", "password": "short"}).status_code == 400
    assert client.post("/api/auth/register", data="nope").status_code == 400
    r = client.post("/api/auth/login", json={"email": "anna@example.com", "password": "wrongpass"})
    assert r.status_code == 401 and "error" in r.get_json()


def test_push_and_pull(client, register):
    h = register()
    ops = [{"op": "upsert", "kind": "group", "id": G1, "data": {"name": "Friends", "is_default": False}}, person("Anna")]
    r = client.post("/api/sync/push", headers=h, json={"blocks": [block(1000, ops)]})
    assert r.get_json()["accepted"] == 1 and r.get_json()["revision"] == 1
    data = client.get("/api/sync/pull", headers=h).get_json()
    assert data["persons"][0]["first_name"] == "Anna" and data["persons"][0]["group_id"] == G1
    assert client.get("/api/sync/pull?since=1", headers=h).get_json()["changed"] is False


def test_push_is_idempotent(client, register):
    h = register()
    b = block(1000, [person("Anna")])
    client.post("/api/sync/push", headers=h, json={"blocks": [b]})
    r = client.post("/api/sync/push", headers=h, json={"blocks": [b, b]})
    assert r.get_json()["accepted"] == 0 and r.get_json()["revision"] == 1


def test_late_older_block_is_ordered_by_time(client, register):
    h = register()
    for t, name in [(1000, "Anna"), (3000, "Anya"), (2000, "Annie")]:
        client.post("/api/sync/push", headers=h, json={"blocks": [block(t, [person(name)])]})
    assert client.get("/api/sync/pull", headers=h).get_json()["persons"][0]["first_name"] == "Anya"


def test_users_are_separated(client, register):
    h1, h2 = register("a@a.com"), register("b@b.com")
    client.post("/api/sync/push", headers=h1, json={"blocks": [block(1000, [person("Anna")])]})
    assert client.get("/api/sync/pull", headers=h2).get_json()["persons"] == []
    assert client.post("/api/sync/push", headers=h2, json={"blocks": [block(1000, [person("X")])]}).status_code == 400


def test_bad_block(client, register):
    h = register()
    assert client.post("/api/sync/push", headers=h, json={"blocks": [{"id": "x"}]}).status_code == 400


def test_photos(client, register):
    h = register()
    jpeg = b"\xff\xd8" + b"fake-jpeg-bytes"
    pid = hashlib.sha256(jpeg).hexdigest()
    assert client.post("/api/photos/missing", headers=h, json={"hashes": [pid]}).get_json()["missing"] == [pid]
    assert client.put(f"/api/photos/{pid}", headers=h, data=jpeg).status_code == 201
    assert client.get(f"/api/photos/{pid}", headers=h).data == jpeg
    assert client.get(f"/api/photos/{pid}", headers=register("b@b.com")).status_code == 404
