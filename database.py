
import os

from dotenv import load_dotenv
from sqlalchemy import URL, create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

load_dotenv()

DATABASE_URL = URL.create(
    drivername="postgresql+psycopg2",
    username=os.getenv("DB_USER"),
    password=os.getenv("DB_PASSWORD"),
    host=os.getenv("DB_HOST", "localhost"),
    port=int(os.getenv("DB_PORT", "5432")),
    database=os.getenv("DB_NAME", "skillora_db"),
)

if not os.getenv("DB_PASSWORD"):
    raise ValueError("DB_PASSWORD is missing from .env")

engine = create_engine(
    DATABASE_URL,
    pool_pre_ping=True
)

SessionLocal = sessionmaker(
    bind=engine,
    autoflush=False,
    autocommit=False
)


class Base(DeclarativeBase):
    pass


def get_db():
    db = SessionLocal()

    try:
        yield db
    finally:
        db.close()


# Columns added after the first release. create_all() never alters existing
# tables, so these idempotent statements bring an existing database up to date.
_SCHEMA_UPGRADES = [
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE",
    "ALTER TABLE profiles ADD COLUMN IF NOT EXISTS cv_filename VARCHAR(255)",
    "ALTER TABLE profiles ADD COLUMN IF NOT EXISTS cv_uploaded_at TIMESTAMP",
    "ALTER TABLE profiles ADD COLUMN IF NOT EXISTS cv_text TEXT",
]


def ensure_schema():
    from sqlalchemy import text

    Base.metadata.create_all(bind=engine)
    with engine.begin() as conn:
        for statement in _SCHEMA_UPGRADES:
            conn.execute(text(statement))
