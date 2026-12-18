"""Database tables.

users        accounts
tokens       login sessions (only a hash of each token is stored)
blocks       every change ever made (from a phone or the web): the sync history
groups       a user's groups ("No group" is the default one)
field_defs   a user's custom fields (Favorite color, Wishlist, Facts, ...)
persons      a user's people
field_values one value of one custom field for one person
shares       public links to a person's card (web only)

Relationships:
  User 1-N Group, FieldDef, Person, Block, Token, Share
  Group 1-N Person
  Person N-M FieldDef through FieldValue (with the value)
"""
from datetime import datetime, timezone

from . import db

FIELD_TYPES = ("TEXT", "NUMBER", "DATE", "BOOLEAN")


def utcnow():
    return datetime.now(timezone.utc)


class User(db.Model):
    __tablename__ = "users"

    id = db.Column(db.Integer, primary_key=True)
    email = db.Column(db.String(254), unique=True, nullable=False)       # stored lowercase
    display_name = db.Column(db.String(100), nullable=False)
    password_hash = db.Column(db.String(255), nullable=False)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)
    revision = db.Column(db.Integer, nullable=False, default=0)          # +1 per accepted change block
    updated_at = db.Column(db.DateTime(timezone=True))                   # time of the last change

    tokens = db.relationship("Token", back_populates="user", cascade="all, delete-orphan")
    groups = db.relationship("Group", back_populates="user", cascade="all, delete-orphan")
    fields = db.relationship("FieldDef", back_populates="user", cascade="all, delete-orphan")
    persons = db.relationship("Person", back_populates="user", cascade="all, delete-orphan")
    blocks = db.relationship("Block", back_populates="user", cascade="all, delete-orphan")
    shares = db.relationship("Share", back_populates="user", cascade="all, delete-orphan")


class Token(db.Model):
    __tablename__ = "tokens"

    token_hash = db.Column(db.String(64), primary_key=True)              # sha256 of the token
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)
    last_used_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)

    user = db.relationship("User", back_populates="tokens")


class Block(db.Model):
    """One user action (from a phone or the web) with all its changes, applied as a whole."""

    __tablename__ = "blocks"
    __table_args__ = (db.UniqueConstraint("user_id", "block_id"),)

    seq = db.Column(db.Integer, primary_key=True)                        # arrival order
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    block_id = db.Column(db.String(36), nullable=False)                  # UUID
    device_id = db.Column(db.String(64), nullable=False)                 # "web" or the phone's id
    last_change_at = db.Column(db.BigInteger, nullable=False)            # ms since 1970
    received_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)
    ops = db.Column(db.JSON, nullable=False)

    user = db.relationship("User", back_populates="blocks")


class Group(db.Model):
    __tablename__ = "groups"

    id = db.Column(db.String(36), primary_key=True)                      # UUID, same on every device
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    name = db.Column(db.String(100), nullable=False)
    is_default = db.Column(db.Boolean, nullable=False, default=False)    # "No group"

    user = db.relationship("User", back_populates="groups")
    persons = db.relationship("Person", back_populates="group")


class FieldDef(db.Model):
    __tablename__ = "field_defs"

    id = db.Column(db.String(36), primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    name = db.Column(db.String(100), nullable=False)
    type = db.Column(db.String(10), nullable=False, default="TEXT")
    deletable = db.Column(db.Boolean, nullable=False, default=True)      # Facts = False
    position = db.Column(db.Integer, nullable=False, default=0)
    built_in_key = db.Column(db.String(30))                              # favorite_color, wishlist, facts

    user = db.relationship("User", back_populates="fields")
    values = db.relationship("FieldValue", back_populates="field", cascade="all, delete-orphan")


class Person(db.Model):
    __tablename__ = "persons"

    id = db.Column(db.String(36), primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    group_id = db.Column(db.String(36), db.ForeignKey("groups.id", ondelete="SET NULL"), index=True)
    first_name = db.Column(db.String(100), nullable=False)
    surname = db.Column(db.String(100), nullable=False, default="")
    name = db.Column(db.String(100), nullable=False, default="")         # the name the person goes by
    birth_date = db.Column(db.Date, nullable=False)
    met = db.Column(db.Text, nullable=False, default="")
    subtitle = db.Column(db.String(200), nullable=False, default="")
    photo = db.Column(db.String(64))                                     # sha256 of the photo
    phone = db.Column(db.String(50))
    telegram = db.Column(db.String(100))
    instagram = db.Column(db.String(100))
    other_media = db.Column(db.String(300))
    updated_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)

    user = db.relationship("User", back_populates="persons")
    group = db.relationship("Group", back_populates="persons")
    values = db.relationship("FieldValue", back_populates="person", cascade="all, delete-orphan")


class FieldValue(db.Model):
    __tablename__ = "field_values"

    person_id = db.Column(db.String(36), db.ForeignKey("persons.id", ondelete="CASCADE"), primary_key=True)
    field_id = db.Column(db.String(36), db.ForeignKey("field_defs.id", ondelete="CASCADE"), primary_key=True)
    value = db.Column(db.Text, nullable=False)

    person = db.relationship("Person", back_populates="values")
    field = db.relationship("FieldDef", back_populates="values")


class Share(db.Model):
    """Public read-only link to one person's card. Kept by person id (not a foreign key)
    so it survives a sync rebuild; it simply stops working when the person is gone."""

    __tablename__ = "shares"

    token = db.Column(db.String(32), primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    person_id = db.Column(db.String(36), nullable=False, unique=True)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)

    user = db.relationship("User", back_populates="shares")
