# Profiles API

Base URL: `http://localhost:8080` (through nginx) · JSON · every error is `{"error": "..."}`

**Auth:** endpoints marked locked need `Authorization: Bearer <token>`. The token comes from register or login. Users see only their own data; another user's id answers `404`.

## Data types

**User**
- `id`: integer
- `email`: string (unique, lowercase)
- `display_name`: string
- `created_at`: ISO time

**Group**
- `id`: UUID string
- `name`: string (unique per user, max 100)
- `is_default`: boolean (`true` = "No group": can't be renamed or deleted)
- `person_count`: integer (read-only)

**Field** (custom field definition)
- `id`: UUID string
- `name`: string (unique per user, max 100)
- `type`: `TEXT` | `NUMBER` | `DATE` | `BOOLEAN`
- `deletable`: boolean (`false` = "Facts")
- `position`: integer
- `built_in_key`: `favorite_color` | `wishlist` | `facts` | `null`

**Person** (what the web sends)
- `first_name`, `surname`: string (required, max 100)
- `birth_date`: `YYYY-MM-DD` (required, not in the future)
- `name`: string (the name the person goes by)
- `group_id`: UUID (default: "No group")
- `met`, `subtitle`: string
- `phone`, `telegram`, `instagram`, `other_media`: string
- `photo`: sha256 of an uploaded photo, or `null`
- `values`: `{ "<field id>": "value" }`, where the value must match the field type (`"true"`/`"false"`, a number, `YYYY-MM-DD`)

**Person** (what the API returns) also has:
- `id`: UUID
- `group`: `{ id, name, is_default }`
- `age`, `turns`, `days_until_birthday`: integer
- `next_birthday`: date
- `custom_fields`: `[{ field_id, name, type, built_in_key, value }]`
- `share_token`: string | `null`
- `updated_at`: ISO time

**Page**
- `items`: list
- `total`, `page`, `page_size`, `pages`: integer

## Auth
- `POST /api/auth/register`: create an account → `201 { token, user }`
    ```json
    { "display_name": "Anna", "email": "anna@example.com", "password": "secret123" }
    ```
    Errors: `400` invalid email / password under 8 / empty name, `409` email taken
- `POST /api/auth/login`: sign in → `200 { token, user }`. Errors: `401` wrong email or password
    ```json
    { "email": "anna@example.com", "password": "secret123" }
    ```
- locked `POST /api/auth/logout`: end this session → `200`
- locked `GET /api/auth/me`: `{ user, backup: { revision, updated_at, persons, groups, fields } }`
- locked `PATCH /api/auth/me`: change the name → `200 { user }`
    ```json
    { "display_name": "Anna K" }
    ```
- locked `POST /api/auth/change-password`: other sessions are signed out → `200`. Errors: `400` wrong current password
    ```json
    { "old_password": "secret123", "new_password": "newsecret1" }
    ```

## Persons locked
- `GET /api/persons`: a Page of persons
    - `search`: text in first name, surname, nickname or subtitle
    - `group_id`: one group ("No group" also returns people without a group)
    - `sort`: `name` (default), `-name`, `birthday` (next birthday first), `age` (youngest first), `-age`, `recent`
    - `page` (from 1), `page_size` (1–50, default 10)
    - Example: `/api/persons?search=ann&group_id=<id>&sort=birthday&page=1&page_size=10`
    - Errors: `400` unknown sort, bad page, unknown group
- `GET /api/persons/upcoming?days=30`: birthdays in the next `days` days, soonest first
- `GET /api/persons/{id}`: one person. Errors: `404`
- `POST /api/persons`: create → `201`. Errors: `400` validation
    ```json
    {
      "first_name": "Boris", "surname": "Petrov", "name": "Bob", "birth_date": "1999-05-14",
      "group_id": "<group id>", "met": "University", "subtitle": "Classmate",
      "phone": "+7 700 123 45 67", "telegram": "@boris", "instagram": "", "other_media": "",
      "photo": null, "values": { "<wishlist field id>": "Kindle" }
    }
    ```
- `PUT /api/persons/{id}`: replace all fields (same body) → `200`. Errors: `400`, `404`
- `DELETE /api/persons/{id}`: → `204`. Errors: `404`
- `POST /api/persons/{id}/share`: public link → `201 { token }` (or `200` if it already exists)
- `DELETE /api/persons/{id}/share`: stop sharing → `204`

## Groups locked
- `GET /api/groups`: all groups, "No group" last
- `POST /api/groups`: `{ "name": "Friends" }` → `201`. Errors: `400`, `409` name taken
- `PATCH /api/groups/{id}`: `{ "name": "Close friends" }` → `200`. Errors: `400` "No group", `404`, `409`
- `DELETE /api/groups/{id}`: → `204`; its people move to "No group". Errors: `400` "No group", `404`

## Custom fields locked
- `GET /api/fields`: all fields, Facts last
- `POST /api/fields`: `{ "name": "Shoe size", "type": "NUMBER" }` → `201`. Errors: `400` bad type, `409`
- `PATCH /api/fields/{id}`: `{ "name"?, "type"? }` → `200`. Errors: `400`, `404`, `409`
- `DELETE /api/fields/{id}`: → `204`; its values are removed. Errors: `400` Facts, `404`

## History locked
- `GET /api/history?page=1&page_size=20`: changes of the last 30 days from the web and phones, newest first
    - item: `{ id, source: "web" | "phone", time, changes: [{ kind, id, action: "created" | "edited" | "deleted", label }] }`

## Public (guests, no token)
- `GET /api/public/shared/{token}`: a shared card: name, birthday (`MM-DD`), age, days until birthday, subtitle, custom fields, owner. No contacts. Errors: `404`
- `GET /api/public/shared/{token}/photo`: its photo (JPEG). Errors: `404`

## Photos locked (web and phone)
- `PUT /api/photos/{sha256}`: body = JPEG bytes (max 1 MB); the sha256 of the bytes must equal the URL → `201`. Errors: `400`, `413`
- `GET /api/photos/{sha256}`: the JPEG. Errors: `404`
- `POST /api/photos/missing`: `{ "hashes": [...] }` → `{ "missing": [...] }`

## Phone sync locked (Android app)
- `GET /api/health` (public): `{ "status": "ok" }`
- `GET /api/sync/status`: `{ revision, updated_at }`
- `POST /api/sync/push`: send change blocks → `{ revision, updated_at, accepted }`
    ```json
    { "blocks": [ { "id": "<uuid>", "device_id": "pixel-7", "last_change_at": 1765620300000,
        "ops": [ { "op": "upsert", "kind": "person", "id": "<uuid>", "data": { "first_name": "Dana", "...": "..." } },
                 { "op": "delete", "kind": "group", "id": "<uuid>" } ] } ] }
    ```
- `GET /api/sync/pull?since=<revision>`: `{ revision, updated_at, changed, groups, fields, persons }` (only `changed: false` if nothing is new)

## Status codes
- `200` OK · `201` Created · `204` Deleted
- `400` Invalid data, a protected item ("No group", Facts) or a bad query parameter
- `401` Not signed in, session ended, wrong email or password
- `404` Not found (or another user's data)
- `405` Method not allowed
- `409` Name or email already used
- `413` Photo or request too large
- `500` Server error · `503` Database unavailable
