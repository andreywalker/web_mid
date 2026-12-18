"""Web API: the same data, seen and changed through REST endpoints."""
import uuid


def new_person(client, h, **extra):
    body = {"first_name": "Anna", "surname": "Ivanova", "birth_date": "2003-05-14", **extra}
    r = client.post("/api/persons", headers=h, json=body)
    assert r.status_code == 201, r.get_json()
    return r.get_json()


def test_defaults_and_crud(client, register):
    h = register()
    groups = client.get("/api/groups", headers=h).get_json()
    assert [g["name"] for g in groups] == ["No group"]
    fields = client.get("/api/fields", headers=h).get_json()
    assert [f["name"] for f in fields][-1] == "Facts"

    wishlist = next(f for f in fields if f["built_in_key"] == "wishlist")
    p = new_person(client, h, values={wishlist["id"]: "Kindle"})
    assert p["group"]["name"] == "No group" and p["custom_fields"][0]["value"] == "Kindle"

    body = {**{k: p[k] for k in ("first_name", "surname", "birth_date")}, "subtitle": "Best friend"}
    r = client.put(f"/api/persons/{p['id']}", headers=h, json=body)
    assert r.status_code == 200 and r.get_json()["subtitle"] == "Best friend" and r.get_json()["custom_fields"] == []

    assert client.delete(f"/api/persons/{p['id']}", headers=h).status_code == 204
    assert client.get(f"/api/persons/{p['id']}", headers=h).status_code == 404


def test_web_changes_reach_the_phone(client, register):
    h = register()
    rev = client.get("/api/sync/status", headers=h).get_json()["revision"]
    new_person(client, h)
    status = client.get("/api/sync/status", headers=h).get_json()
    assert status["revision"] > rev
    pulled = client.get("/api/sync/pull", headers=h).get_json()
    assert pulled["persons"][0]["first_name"] == "Anna" and pulled["persons"][0]["group_id"]


def test_validation_and_permissions(client, register):
    h = register()
    assert client.get("/api/persons", headers={}).status_code == 401
    r = client.post("/api/persons", headers=h, json={"first_name": "A", "surname": "B", "birth_date": "14.05.2003"})
    assert r.status_code == 400
    r = client.post("/api/persons", headers=h, json={"first_name": "", "surname": "B", "birth_date": "2003-05-14"})
    assert r.status_code == 400
    p = new_person(client, h)
    other = register("b@b.com")
    assert client.get(f"/api/persons/{p['id']}", headers=other).status_code == 404
    assert client.delete(f"/api/persons/{p['id']}", headers=other).status_code == 404
    assert client.get("/api/persons?sort=bad", headers=h).status_code == 400
    assert client.get("/api/persons?page=0", headers=h).status_code == 400


def test_list_search_filter_sort_paginate(client, register):
    h = register()
    friends = client.post("/api/groups", headers=h, json={"name": "Friends"}).get_json()
    assert client.post("/api/groups", headers=h, json={"name": "friends"}).status_code == 409
    for i, name in enumerate(["Boris", "Anna", "Chingiz"]):
        new_person(client, h, first_name=name, birth_date=f"200{i}-01-01",
                   group_id=friends["id"] if name != "Chingiz" else None)

    page = client.get("/api/persons?sort=name&page=1&page_size=2", headers=h).get_json()
    assert [p["first_name"] for p in page["items"]] == ["Anna", "Boris"] and page["total"] == 3 and page["pages"] == 2
    assert client.get("/api/persons?search=bor", headers=h).get_json()["total"] == 1
    assert client.get(f"/api/persons?group_id={friends['id']}", headers=h).get_json()["total"] == 2
    assert client.get("/api/persons?sort=-age", headers=h).get_json()["items"][0]["first_name"] == "Boris"
    assert client.get("/api/persons?sort=birthday", headers=h).status_code == 200


def test_group_delete_moves_people(client, register):
    h = register()
    friends = client.post("/api/groups", headers=h, json={"name": "Friends"}).get_json()
    p = new_person(client, h, group_id=friends["id"])
    assert client.delete(f"/api/groups/{friends['id']}", headers=h).status_code == 204
    assert client.get(f"/api/persons/{p['id']}", headers=h).get_json()["group"]["name"] == "No group"
    default = client.get("/api/groups", headers=h).get_json()[0]
    assert client.delete(f"/api/groups/{default['id']}", headers=h).status_code == 400


def test_fields(client, register):
    h = register()
    f = client.post("/api/fields", headers=h, json={"name": "Shoe size", "type": "NUMBER"}).get_json()
    assert f["type"] == "NUMBER"
    r = client.post("/api/persons", headers=h, json={"first_name": "A", "surname": "B", "birth_date": "2000-01-01",
                                                      "values": {f["id"]: "big"}})
    assert r.status_code == 400
    facts = next(x for x in client.get("/api/fields", headers=h).get_json() if x["built_in_key"] == "facts")
    assert client.delete(f"/api/fields/{facts['id']}", headers=h).status_code == 400
    assert client.delete(f"/api/fields/{f['id']}", headers=h).status_code == 204


def test_share_is_public(client, register):
    h = register()
    p = new_person(client, h, phone="+7700")
    token = client.post(f"/api/persons/{p['id']}/share", headers=h).get_json()["token"]
    shared = client.get(f"/api/public/shared/{token}").get_json()
    assert shared["first_name"] == "Anna" and "phone" not in shared
    client.delete(f"/api/persons/{p['id']}/share", headers=h)
    assert client.get(f"/api/public/shared/{token}").status_code == 404


def test_history_and_account(client, register):
    h = register()
    p = new_person(client, h)
    client.put(f"/api/persons/{p['id']}", headers=h,
               json={"first_name": "Anya", "surname": "Ivanova", "birth_date": "2003-05-14"})
    items = client.get("/api/history", headers=h).get_json()["items"]
    assert items[0]["changes"][0]["action"] == "edited" and items[0]["source"] == "web"

    assert client.patch("/api/auth/me", headers=h, json={"display_name": "Annie"}).get_json()["user"]["display_name"] == "Annie"
    other_session = {"Authorization": "Bearer " + client.post(
        "/api/auth/login", json={"email": "anna@example.com", "password": "secret123"}).get_json()["token"]}
    assert client.post("/api/auth/change-password", headers=h,
                       json={"old_password": "wrong", "new_password": "newsecret1"}).status_code == 400
    assert client.post("/api/auth/change-password", headers=h,
                       json={"old_password": "secret123", "new_password": "newsecret1"}).status_code == 200
    assert client.get("/api/auth/me", headers=other_session).status_code == 401
    assert client.get("/api/auth/me", headers=h).status_code == 200


def test_phone_and_web_edits_mix(client, register):
    """A phone edit with an older timestamp arriving after a web edit triggers a rebuild,
    and the web edit (newer) still wins."""
    h = register()
    p = new_person(client, h)
    client.put(f"/api/persons/{p['id']}", headers=h,
               json={"first_name": "Web", "surname": "Ivanova", "birth_date": "2003-05-14"})
    old = {"id": str(uuid.uuid4()), "device_id": "phone", "last_change_at": 5, "ops": [
        {"op": "upsert", "kind": "person", "id": p["id"],
         "data": {"first_name": "Phone", "surname": "X", "birth_date": "2003-05-14", "group_id": p["group_id"]}}]}
    assert client.post("/api/sync/push", headers=h, json={"blocks": [old]}).status_code == 200
    assert client.get(f"/api/persons/{p['id']}", headers=h).get_json()["first_name"] == "Web"
