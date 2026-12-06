"""Password-reset email delivery.

If SMTP_HOST is configured the message is sent through SMTP. Otherwise the reset
link is written to the server log (development mode), so the flow works without
an email provider.
"""
import logging
import os
import smtplib
from email.message import EmailMessage

logger = logging.getLogger("skillora.email")


def frontend_url() -> str:
    return os.getenv("FRONTEND_URL", "http://localhost:5173").rstrip("/")


def send_password_reset_email(to_email: str, token: str) -> None:
    link = f"{frontend_url()}/reset-password?token={token}"
    host = os.getenv("SMTP_HOST")

    if not host:
        logger.warning("SMTP not configured. Password reset link for %s: %s", to_email, link)
        print(f"[DEV] Password reset link for {to_email}: {link}", flush=True)
        return

    message = EmailMessage()
    message["Subject"] = "Reset your Skillora password"
    message["From"] = os.getenv("SMTP_FROM", os.getenv("SMTP_USER", "no-reply@skillora.local"))
    message["To"] = to_email
    message.set_content(
        "We received a request to reset your Skillora password.\n\n"
        f"Open this link within 30 minutes to choose a new password:\n{link}\n\n"
        "If you did not request this, you can ignore this email."
    )

    try:
        with smtplib.SMTP(host, int(os.getenv("SMTP_PORT", "587")), timeout=15) as server:
            server.starttls()
            if os.getenv("SMTP_USER"):
                server.login(os.getenv("SMTP_USER"), os.getenv("SMTP_PASSWORD", ""))
            server.send_message(message)
    except Exception:
        logger.exception("Could not send password reset email to %s", to_email)
