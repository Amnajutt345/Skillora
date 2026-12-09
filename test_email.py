"""Sends a test email to check the SMTP settings in .env.

Usage:  python test_email.py [recipient@example.com]
Without a recipient the email is sent to SMTP_USER itself.
"""
import os
import sys

from services.email_service import send_email, smtp_configured

if not smtp_configured():
    sys.exit("SMTP_HOST is empty in .env. Fill in the SMTP_* values first.")

to = sys.argv[1] if len(sys.argv) > 1 else os.getenv("SMTP_USER", "")
if not to:
    sys.exit("Give a recipient: python test_email.py someone@example.com")

try:
    send_email(to, "Skillora test email", "SMTP is working. Password reset emails will arrive like this.")
    print(f"Test email sent to {to}. Check the inbox (and Spam).")
except Exception as exc:
    print(f"Failed: {exc}")
    print("For Gmail: SMTP_HOST=smtp.gmail.com, SMTP_PORT=587, SMTP_USER=your gmail, "
          "SMTP_PASSWORD=a 16-character App Password (not your normal Gmail password).")
