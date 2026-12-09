"""Permanently deletes user accounts (and everything that belongs to them).

Usage:
    python delete_user.py --list                       show all accounts
    python delete_user.py a@x.com b@y.com              delete these accounts
    python delete_user.py --all-except-admin           delete every non-admin account

The script always shows what it is going to delete and asks you to type DELETE
before anything is removed. Admin accounts are never deleted. This cannot be undone.
"""
import sys

from sqlalchemy import delete, select

from database import SessionLocal
from models import (
    Company,
    Job,
    PasswordResetToken,
    Profile,
    ProfilePicture,
    ProfileSkill,
    RecruiterProfile,
    User,
)


def delete_users(db, users):
    """Delete the given users and the rows that depend on them, in one transaction."""
    ids = [u.id for u in users]
    if not ids:
        return

    profile_ids = select(Profile.id).where(Profile.user_id.in_(ids))

    db.execute(delete(ProfileSkill).where(ProfileSkill.profile_id.in_(profile_ids)))
    db.execute(delete(Profile).where(Profile.user_id.in_(ids)))
    db.execute(delete(Job).where(Job.recruiter_id.in_(ids)))
    db.execute(delete(Company).where(Company.recruiter_id.in_(ids)))
    db.execute(delete(RecruiterProfile).where(RecruiterProfile.user_id.in_(ids)))
    db.execute(delete(ProfilePicture).where(ProfilePicture.user_id.in_(ids)))
    db.execute(delete(PasswordResetToken).where(PasswordResetToken.user_id.in_(ids)))
    db.execute(delete(User).where(User.id.in_(ids)))
    db.commit()


def show(users):
    print(f"\n{'ID':<5} {'ROLE':<10} {'ACTIVE':<7} EMAIL")
    for u in users:
        print(f"{u.id:<5} {u.role:<10} {str(u.is_active):<7} {u.email}")
    print()


def main(argv):
    if not argv:
        print(__doc__)
        return

    db = SessionLocal()
    try:
        everyone = db.scalars(select(User).order_by(User.id)).all()

        if argv == ["--list"]:
            show(everyone)
            return

        if argv == ["--all-except-admin"]:
            targets = [u for u in everyone if u.role != "admin"]
        else:
            wanted = {a.strip().lower() for a in argv}
            by_email = {u.email.lower(): u for u in everyone}
            missing = sorted(wanted - set(by_email))
            if missing:
                print("Not found in the database (ignored):", ", ".join(missing))
            found = [by_email[e] for e in wanted if e in by_email]
            admins = [u for u in found if u.role == "admin"]
            if admins:
                print("Admin accounts are never deleted (skipped):",
                      ", ".join(u.email for u in admins))
            targets = [u for u in found if u.role != "admin"]

        if not targets:
            print("Nothing to delete.")
            return

        print("These accounts will be PERMANENTLY deleted with their profile, skills,")
        print("company details, jobs, profile picture and reset tokens:")
        show(targets)

        if input(f"Type DELETE to remove {len(targets)} account(s): ").strip() != "DELETE":
            print("Cancelled. Nothing was deleted.")
            return

        delete_users(db, targets)
        print(f"Deleted {len(targets)} account(s).")
    finally:
        db.close()


if __name__ == "__main__":
    main(sys.argv[1:])
