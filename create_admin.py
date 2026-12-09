from getpass import getpass
from sqlalchemy import select

from database import SessionLocal
from models import User
from schemas import validate_password_strength
from security import hash_password


def ask_password():
    """Ask for a new password. Returns it, or None if it is not acceptable."""
    password = getpass("Enter new password: ")
    confirm_password = getpass("Confirm new password: ")

    try:
        validate_password_strength(password)
    except ValueError as exc:
        print(exc)
        return None

    if password != confirm_password:
        print("Passwords do not match.")
        return None

    return password


db = SessionLocal()

try:
    email = input("Enter admin email: ").strip().lower()

    admin = db.scalar(
        select(User).where(User.email == email)
    )

    if admin is None:
        password = ask_password()

        if password:
            new_admin = User(
                name="Admin",
                email=email,
                hashed_password=hash_password(password),
                role="admin"
            )
            db.add(new_admin)
            db.commit()
            print("Admin account created successfully!")

    elif admin.role != "admin":
        print("This email does not belong to an admin account.")

    else:
        password = ask_password()

        if password:
            admin.hashed_password = hash_password(password)
            admin.token_version += 1
            db.commit()
            print("Admin password updated successfully!")

finally:
    db.close()
