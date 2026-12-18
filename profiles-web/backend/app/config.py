import os


class Config:
    # PostgreSQL in Docker (DATABASE_URL from .env). Without it: SQLite file in instance/.
    SQLALCHEMY_DATABASE_URI = os.getenv("DATABASE_URL")
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    SQLALCHEMY_ENGINE_OPTIONS = {"pool_pre_ping": True}

    PHOTO_DIR = os.getenv("PHOTO_DIR")          # default: instance/photos
    MAX_CONTENT_LENGTH = 5 * 1024 * 1024        # biggest request: 5 MB
    MAX_PHOTO_BYTES = 1 * 1024 * 1024           # one compressed photo: 1 MB
    MAX_BLOCKS_PER_PUSH = 500
    HISTORY_DAYS = 30
