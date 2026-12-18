# Profiles Web: step-by-step guide

You build the web version of Profiles / Досье with **Flask + PostgreSQL + Angular Material**. The same backend is also the **Android app's sync server**: the phone keeps using `/api/auth/*`, `/api/sync/*` and `/api/photos/*` unchanged, and the web adds REST endpoints on the same data.

All the code is in `profiles-web.zip`. Each step below says what to create, in which order, and why, so you can rebuild it yourself and explain it at the defense.

**Time:** about 6–8 hours to build and understand it, or about 1 hour to run and study the finished project.

---

## How it meets the end-term requirements

| Requirement | Where |
|---|---|
| Frontend, REST API and relational database | Angular · Flask · PostgreSQL |
| 3+ models with relationships and an ORM | `models.py`: User, Group, FieldDef, Person, FieldValue, Block, Token, Share (SQLAlchemy) |
| 12+ meaningful endpoints | 32 endpoints, listed in `docs/API.md` |
| Validation, status codes, error handling | `validation.py`; errors are always `{"error"}` with 400/401/404/409/413 |
| Signup, login, logout, protected routes and endpoints, permissions | `routes/auth.py`, `@require_auth`, `authGuard`, data filtered by owner (another user's id gives 404) |
| Different content for guests and users | Guests: welcome page and shared cards. Users: everything else |
| Filtering, search, sorting, pagination with query parameters | `GET /api/persons?search=&group_id=&sort=&page=&page_size=` |
| Viewing, creating, editing and deleting in the frontend | People list, profile, edit form, settings for groups and fields |
| API services separate from UI components | `frontend/src/app/core/api/*.service.ts` |
| Routes and query parameters survive a reload | `/people?group=&q=&sort=&page=&size=`, `/history?page=` |
| API docs and Postman | `docs/API.md` and `postman/Profiles-Web.postman_collection.json` (43 requests with tests) |
| Docker | `compose.yaml` with `frontend`, `api` and `db` |
| No credentials in the repo or frontend | `.env` is git-ignored, and there are no demo users |

What I checked before sending:
- The backend tests (18) pass on SQLite and PostgreSQL.
- The Postman collection (43 requests, 50 assertions) passes on Gunicorn with PostgreSQL.
- The Angular production build succeeds.
- A browser test passed for sign-up, create, edit, delete, filters surviving a reload, sharing to a guest, photo upload and both themes.
- Docker itself couldn't run here, so run `docker compose up --build` once early.

---

## Step 0: Tools (10 min)

- Docker Desktop, Node.js 22, Python 3.13, VS Code, Postman.
- Create a public GitHub repository, `profiles-web`.

## Step 1: Repository layout (5 min)

```
profiles-web/
├── backend/        Flask API (its own Dockerfile)
├── frontend/       Angular app + nginx (its own Dockerfile)
├── docs/API.md
├── postman/
├── compose.yaml
├── .env.example    (.env itself is never committed)
├── .gitignore
└── README.md
```

One folder per service. Compose builds each folder into its own container.

---

## Step 2: Backend (Flask)

### 2.1 Dependencies: `backend/requirements.txt`
- **Flask** for the web framework.
- **Flask-SQLAlchemy** for the ORM.
- **psycopg** for the PostgreSQL driver.
- **gunicorn** for the production server.

### 2.2 Settings: `app/config.py`
All configuration comes from environment variables:
- `DATABASE_URL` points at PostgreSQL in Docker. Without it, the app falls back to a SQLite file for local development.
- `PHOTO_DIR` is where photos are saved.
- There are size limits for requests and photos.

### 2.3 Tables: `app/models.py`, the most important file to explain

| Model | Meaning | Relationships |
|---|---|---|
| `User` | account: email, name, password **hash**, `revision` | 1-N with everything below |
| `Token` | login session; only the **sha256 of the token** is stored | N-1 User |
| `Group` | "No group" (`is_default`) and the user's groups | N-1 User, **1-N Person** |
| `FieldDef` | custom field: name, type, deletable, position, built-in key | N-1 User |
| `Person` | general fields of a person | N-1 User, N-1 Group |
| `FieldValue` | value of one field for one person | **Person N-M FieldDef** (an association table with data) |
| `Block` | one user action with all its changes (from web or phone) | N-1 User |
| `Share` | public link to a person's card | N-1 User |

Things to explain at the defense:
- **Ids are UUID strings**, so a record has the same id on the phone and on the server.
- **`FieldValue` is how custom fields work.** A new field is a new row, not a new column, so users add fields without any change to the database schema.
- **Deleting a group** sets its people's `group_id` to `NULL` (`ondelete="SET NULL"`). The app shows them in "No group".

### 2.4 Request checks: `app/validation.py`
Small helpers such as `json_body()`, `text()`, `iso_date()` and `int_arg()`. Each one either returns a clean value or raises **400** with a clear message.

### 2.5 Sessions: `app/auth_utils.py`
- `create_token()` makes a random token. The client keeps the token, and the database stores only its hash.
- `@require_auth` reads `Authorization: Bearer <token>`, finds the user, and answers **401** otherwise. It sets `g.user`.
- These are **opaque tokens, not JWT**, because the Android app already uses them. They are also easy to revoke: logout deletes the row.

### 2.6 One write path for web and phone: `app/sync_service.py`
This is the core idea of the project:
- A **block** is one user action, for example `{"op": "upsert", "kind": "person", "id": ..., "data": {...}}`, or `"delete"`.
- **The phone** sends blocks (`POST /api/sync/push`).
- **The web** also writes through blocks: `record_change(user, ops)` builds a block with `device_id = "web"`.
- `apply_ops()` writes a block into the tables:
    - Inside a block, it creates groups and fields before people, and deletes people before fields and groups, so foreign keys are always valid.
    - Missing references are tolerated: an unknown group means "No group", and an unknown field's value is skipped.
- If a phone sends an **older** block late (it was offline), `rebuild()` deletes the user's data and **replays all blocks in time order**.
- Each block raises `user.revision`. A phone compares that number with what it last pulled, so web edits reach the phone on its next sync.
- `ensure_defaults()` gives a new web account "No group" plus Favorite color, Wishlist and Facts, with the same `built_in_key` values as the phone.

### 2.7 JSON: `app/serializers.py`
- `group_record`, `field_record` and `person_record` produce exactly the format the phone expects.
- `person_json` is the web's richer version: age, next birthday, days until it, group name, ordered custom fields, share token.
- The birthday math is the same as the phone's: a Feb 29 birthday counts as Feb 28 in non-leap years.

### 2.8 Endpoints: `app/routes/`

| File | Endpoints |
|---|---|
| `auth.py` | register, login, logout, me, PATCH me, change-password (signs out other devices) |
| `persons.py` | list (search, group, sort, page), upcoming, get, create, update, delete, share, unshare |
| `groups.py` | list (with counts), create, rename, delete (people move to "No group") |
| `fields.py` | list (Facts last), create, update, delete (Facts is protected) |
| `history.py` | last 30 days of blocks as "created / edited / deleted …", paginated |
| `public.py` | the shared card and its photo, **without sign-in** (guest functionality) |
| `sync.py`, `photos.py`, `system.py` | the phone's protocol, unchanged, plus health |

Patterns to point out:
- **Permissions:** every lookup checks `user_id == g.user.id`. Another user's record answers **404**, so its existence isn't revealed.
- **Sorting** `name`, `age` and `recent` run in SQL with `db.paginate()`. `birthday` (next birthday first) needs date math, so it's sorted in Python.
- **Protected items:** "No group" can't be renamed or deleted, and Facts can't be deleted (**400**).
- **Duplicates:** a group or field name that already exists, case-insensitive, answers **409**.

### 2.9 Factory: `app/__init__.py`
- Creates the app and sets `strict_slashes = False`, so `/api/persons` and `/api/persons/` both work.
- Registers the 9 blueprints.
- Turns every error into JSON with a single `HTTPException` handler.
- Calls `create_all()` to create the tables.

### 2.10 Run and test
```bash
cd backend
pip install -r requirements.txt pytest
pytest                 # 18 tests: phone sync + web API
python wsgi.py         # http://localhost:8000/api/health
```

---

## Step 3: Frontend (Angular + Material)

### 3.1 Create the project
```bash
npx @angular/cli@latest new frontend --style=scss --ssr=false --skip-tests
cd frontend
npx ng add @angular/material
npx ng generate @angular/material:theme-color --primary-color="#4C7A3F" --tertiary-color="#386A5E" --neutral-color="#5D6057" --is-scss --directory=src/
```
The last command generates `src/_theme-colors.scss`, a Material 3 palette made from the phone app's warm green.

Delete the generated `app.html` and `app.scss`, then add the files below.

In `angular.json`, production → `"optimization": {"fonts": {"inline": false}}` keeps Google Fonts as a link, and the build budget is raised to 900 kB. Both are already set in the zip.

### 3.2 Theme: `src/styles.scss` and `core/theme.service.ts`
- `mat.theme(... theme-type: color-scheme)` makes the Material colours follow the CSS `color-scheme`.
- `ThemeService` stores System, Light or Dark (dark by default, like the phone) and sets `document.documentElement.style.colorScheme`. One property switches the whole theme.
- The global classes (`.page`, `.person-row`, `.form-grid`, …) keep the components free of styles.

### 3.3 Types: `core/models.ts`
TypeScript interfaces for every JSON shape: User, Group, FieldDef, Person, PersonInput, Page, HistoryEntry, SharedPerson.

### 3.4 API services (separate from the UI): `core/api/`
There's one service per resource, and **components never call `HttpClient` directly**:
- `AuthService` holds the token in `localStorage` and the user in a **signal**. It has `init()` (restores the session at startup), `login`, `register`, `logout` (always clears the session locally, even offline), `updateName` and `changePassword`.
- `PersonsService` has `list(query)`, which builds `HttpParams` from search, group, sort and page. It also has `upcoming`, `get`, `create`, `update`, `delete`, `share` and `unshare`.
- `GroupsService`, `FieldsService`, `HistoryService` and `PublicService` cover the other resources.
- `PhotosService` works like the phone:
    - It compresses a photo to 512 px JPEG with a canvas, takes its sha256 (`crypto.subtle`), and uploads it with `PUT /api/photos/<sha256>`.
    - Photos need the token, so they're downloaded with `HttpClient` as a blob and shown through `URL.createObjectURL`. The result is cached.

### 3.5 Auth plumbing: `core/auth.interceptor.ts`, `core/auth.guards.ts`
- The **interceptor** adds `Authorization: Bearer …` to every `/api/` request. On a **401** it clears the session and opens Sign in with `returnUrl`. It also turns API errors into readable messages.
- **`authGuard`** protects every user page. **`guestGuard`** keeps signed-in users away from the welcome, sign-in and sign-up pages.

### 3.6 App setup: `app.config.ts`, `app.routes.ts`, `app.ts`
- `provideAppInitializer` sets the Material Symbols icon font and restores the session **before** the first page opens, so a reload of `/people` doesn't bounce you to Sign in.
- `withComponentInputBinding()` delivers route params such as `/people/:id` straight into component `input()`s.
- Every page uses `loadComponent` (lazy loading).
- `app.ts` is the top bar: guests see Sign in and Sign up, users see People, Birthdays, History, Settings and the account menu.

### 3.7 Shared pieces: `shared/`
- `Avatar` shows the photo, or the initials when there's none.
- `ConfirmDialog` asks before every delete.
- `NameDialog` asks for a name, plus a type for new fields.
- `CustomValuePipe` shows Yes/No, a readable date, or the text.

### 3.8 Pages: `pages/`

| Page | Route | Notes |
|---|---|---|
| Welcome | `/` (guests) | what the app does, plus sign-up and sign-in buttons |
| Sign in / Sign up | `/login`, `/register` | reactive forms, validation, loading and error states |
| People | `/people` | search, group tabs, sort, paginator, FAB. **The state lives in the URL**: the page reads `queryParamMap` and changes it with `router.navigate([], {queryParams, queryParamsHandling: 'merge'})`, so a reload or a copied link shows the same list |
| Profile | `/people/:id` | main info, how you met, contacts with quick links (tel:, t.me, instagram, link), custom fields, share link, delete |
| Edit / New | `/people/:id/edit`, `/people/new` | one form for both; date picker; photo; "New group…" inside the group list; "Add field" inside the form (both as in the phone app) |
| Birthdays | `/upcoming` | next 30 days, the web version of the phone's reminders |
| History | `/history?page=` | changes from web and phone, with an icon for the source |
| Settings | `/settings` | theme; create, rename and delete groups and fields |
| Account | `/account` | user info, last sync change, change name and password, sign out |
| Shared card | `/shared/:token` | **public**: guests open a friend's wishlist |

Every page has a progress bar while loading, an error message, an empty state, and a snackbar message after each action (like the phone's toasts).

### 3.9 Run
```bash
npm install
npx ng serve     # http://localhost:4200, /api is forwarded to :8000 (proxy.conf.json)
```

---

## Step 4: Docker (15 min)

- **`backend/Dockerfile`:**
    - Python slim; requirements are installed before the code is copied, so that layer stays cached.
    - Runs as a non-root user.
    - Gunicorn with 1 worker and 4 threads.
- **`frontend/Dockerfile`:**
    - A **multi-stage** build: Node builds the app, then only `dist/frontend/browser` goes into a small nginx image.
- **`frontend/nginx.conf`:**
    - Serves the Angular files, with `try_files … /index.html` so a reload on `/people` works.
    - Forwards `/api/` to `http://api:8000`, the service name on the Compose network.
    - The browser sees a single origin, so no CORS setup is needed.
    - `client_max_body_size 6m` allows photo uploads and phone pushes.
- **`compose.yaml`:**
    - `db` is Postgres 18 with a healthcheck and the named volume `postgres_data`.
    - `api` gets `DATABASE_URL` and the `photos` volume, and waits for `db` to be **healthy**.
    - `frontend` publishes `${WEB_PORT}` (8080).
    - The API isn't published itself; everything goes through nginx.

```bash
cp .env.example .env      # set POSTGRES_PASSWORD
docker compose up --build # http://localhost:8080
```

---

## Step 5: Test (30 min)

1. **Postman:** import the collection and run it top to bottom with `baseUrl = http://localhost:8080`. Everything should pass. Register makes a new email on each run.
2. **Browser checklist:**
    - [ ] Guest: the welcome page shows; `/people` redirects to Sign in
    - [ ] Sign up, then People is empty, with the "No people yet" state
    - [ ] Create a person with a photo, a group created from the form, and a field added from the form
    - [ ] Search, change the tab, sort and page, then **reload**: the same list and the same URL
    - [ ] Edit, share (open the link in a private window as a guest), stop sharing, delete
    - [ ] Settings: rename and delete a group (its people move to "No group"); Facts has no delete button
    - [ ] History shows the changes
    - [ ] Account: change the name, then change the password with a wrong current password (an error) and a right one
    - [ ] Sign out
    - [ ] Stop the API (`docker compose stop api`): pages show "Server is unreachable"

## Step 6: Connect the Android app (optional, 15 min)

1. Run `ipconfig` (Windows) or `ip a` (Linux and macOS) to find your computer's LAN IP, for example `192.168.1.20`.
2. In the phone app: **Settings → Server address** → `http://192.168.1.20:8080`.
3. Android blocks plain `http` unless cleartext is allowed:
    - add `android:usesCleartextTraffic="true"` to `<application>` in `AndroidManifest.xml` while testing, **or**
    - deploy the server with HTTPS.
4. Sign up in the phone app with sync on, or sign in with a web account. Then edit on the web, pull on the phone, and the change appears. The reverse direction works too.

Note: accounts on your old PythonAnywhere server don't exist on this new server. Create a new account here.

## Step 7: Submit (15 min)

- [ ] `git status`: `.env`, `node_modules`, `dist` and `backend/instance` are **not** listed
- [ ] Push to GitHub; the repo is public
- [ ] The README has run steps; there are no demo credentials anywhere
- [ ] `docs/API.md` and the Postman collection are in the repo
- [ ] Optional: add screenshots to `docs/screenshots/` and link them in the README
- [ ] Press **Turn in**

---

## Defense: likely questions

- **Why one write path (blocks) for web and phone?**
    - Every change, from any device, goes through the same code, so the data stays consistent.
    - Phones learn about web edits from `revision`.
    - The history page reads the same blocks.
- **What happens when a phone was offline and sends old changes?**
    - The blocks are stored, and if one is older than the newest stored block, the data is rebuilt by replaying all blocks in time order.
    - Web blocks always get a time at least as new as the newest block, so a web edit isn't silently overwritten.
- **How are passwords and sessions stored?**
    - Passwords are stored as Werkzeug hashes (salted).
    - Tokens are random, and only their sha256 is stored.
    - Logout deletes the token. Changing the password deletes the other sessions.
- **How do permissions work?**
    - Every query filters by `g.user.id`, and another user's record answers 404.
    - On the frontend, `authGuard` protects the pages and the interceptor handles a 401.
    - Public data (shared cards) has its own endpoints with fewer fields.
- **Where are the relationships?**
    - User 1-N Group, FieldDef, Person, Block, Token, Share.
    - Group 1-N Person.
    - Person N-M FieldDef through FieldValue.
- **How does pagination work?**
    - `db.paginate(query, page, per_page)` runs LIMIT and OFFSET in SQL. The response has `total` and `pages`.
    - The frontend keeps `page` and `size` in the URL.
- **Why does nginx proxy `/api`?**
    - The browser sees one origin, so there's no CORS.
    - The API container isn't exposed directly.
    - Phones use the same address.
- **Why signals?** They're Angular's reactive state: the template updates when `loading`, `result` and so on change. There's no zone.js; the app is zoneless.

## Possible live tasks

| Task | What to change |
|---|---|
| Add a person field (e.g. `email`) | `models.Person` column → `person_record` → `read_person` → `PersonInput` → the edit form and the profile page. With a fresh database: `docker compose down -v` |
| Add a sort option | `SORTS` in `routes/persons.py` and `SORTS` in `people.page.ts` |
| Change the page size | `PAGE_SIZES` in `people.page.ts`, and the `page_size` limit in `list_persons` |
| Change the theme colour | run the `theme-color` schematic again with a new `--primary-color` |
| Show who owns a shared card differently | `routes/public.py` and `shared-person.page.ts` |
