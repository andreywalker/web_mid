# Profiles / Досье · Web

The web version of the Profiles Android app: profiles of the people you know, with birthdays, contacts, wishlists and other details that are easy to forget. The same server also syncs the Android app, so the phone and the browser show the same data.

## Features

* Profiles: photo, birthday and age, how you met, contacts with quick actions, custom fields
* Groups, with "No group" for everyone else
* Custom fields: Favorite color, Wishlist, Facts, and your own (text, number, date, yes/no)
* Search, group tabs, sorting and pages. All of it is kept in the URL, so a reload shows the same list
* Upcoming birthdays (next 30 days)
* Change history from the web and phones (last 30 days)
* Shared cards: a public link to a person's card (for example a wishlist) that guests can open
* Account: change name, change password, sign out
* Light, dark and system themes (dark by default), Material 3 in the app's green

**Guests** see the welcome page and shared cards. **Signed-in users** get their own people, groups, fields, history and account.

## Stack

* **Frontend:** Angular 22 + Angular Material (Material 3), served by nginx
* **Backend:** Flask, Flask-SQLAlchemy, Gunicorn
* **Database:** PostgreSQL 18
* **Docker Compose:** 3 services: `frontend`, `api`, `db`

## Architecture

```
Browser / Android app ──HTTP :8080──▶ frontend (nginx)
                                        ├── /        Angular app
                                        └── /api/ ─▶ api (Flask) ──▶ db (PostgreSQL)
                                                        └── photos volume
```

* Every change, from the web or a phone, is saved as a **change block** and applied to the tables. Each user's **revision** goes up by one per block, so phones know when to pull.
* The web uses REST endpoints (`/api/persons`, `/api/groups`, ...). The phone uses the sync endpoints (`/api/sync/...`). Both read and write the same tables.

## Run

```bash
cp .env.example .env        # then set your own POSTGRES_PASSWORD
docker compose up --build
```

Open **http://localhost:8080** and create an account. The repository contains no demo users or credentials.

### Use it as the phone app's server

1. Find your computer's address in the local network, for example `192.168.1.20`.
2. In the Android app: **Settings → Server address** → `http://192.168.1.20:8080`.
3. Sign up in the app with sync on, or sign in with an account made on the web.

Plain `http` needs cleartext traffic allowed in the Android app. With an HTTPS deployment it isn't needed.

## Development without Docker

```bash
# backend (SQLite in backend/instance/)
cd backend && pip install -r requirements.txt && python wsgi.py           # http://localhost:8000
# tests
pip install pytest && pytest
# frontend (forwards /api to :8000)
cd frontend && npm install && npx ng serve                                 # http://localhost:4200
```

## Documentation

* API reference: [docs/API.md](docs/API.md)
* Postman collection: `postman/Profiles-Web.postman_collection.json` (run top to bottom; `baseUrl` = `http://localhost:8080`)

## Project structure

```
backend/
  app/
    models.py          tables and relationships
    sync_service.py    change blocks: the one write path for web and phone
    serializers.py     JSON for the phone and the web, birthday math
    validation.py      request checks (400 errors)
    auth_utils.py      tokens, @require_auth
    routes/            auth, persons, groups, fields, history, public, sync, photos, system
  tests/               pytest: phone sync + web API
frontend/src/app/
  core/api/            services: one per API resource (no HTTP code in components)
  core/                interceptor, guards, theme, notifications
  shared/              avatar, dialogs, pipe
  pages/               one component per screen
docs/API.md
postman/
compose.yaml
```
