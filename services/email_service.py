"""Password-reset email delivery.

If SMTP_HOST is configured (for example Gmail) the message is sent by email and
the link is NOT printed anywhere. Without SMTP_HOST the reset link is written to
the server console (development mode), so the flow still works without an
email provider.
"""
import logging
import os
import smtplib
import ssl
from email.message import EmailMessage
from html import escape

from dotenv import load_dotenv

load_dotenv()

logger = logging.getLogger("skillora.email")


def frontend_url() -> str:
    return os.getenv("FRONTEND_URL", "http://localhost:5173").rstrip("/")


def smtp_configured() -> bool:
    return bool(os.getenv("SMTP_HOST", "").strip())


def _smtp_password() -> str:
    # Google shows app passwords as "abcd efgh ijkl mnop"; the spaces are not part of it.
    return os.getenv("SMTP_PASSWORD", "").replace(" ", "")


def send_email(to_email: str, subject: str, text: str, html: str | None = None) -> None:
    """Send one email through the configured SMTP server. Raises on failure."""
    host = os.getenv("SMTP_HOST", "").strip()
    port = int(os.getenv("SMTP_PORT", "587") or 587)
    user = os.getenv("SMTP_USER", "").strip()

    message = EmailMessage()
    message["Subject"] = subject
    message["From"] = os.getenv("SMTP_FROM", "").strip() or user or "no-reply@skillora.local"
    message["To"] = to_email
    message.set_content(text)
    if html:
        message.add_alternative(html, subtype="html")

    context = ssl.create_default_context()
    if port == 465:
        server = smtplib.SMTP_SSL(host, port, timeout=20, context=context)
    else:
        server = smtplib.SMTP(host, port, timeout=20)
    with server:
        if port != 465:
            server.starttls(context=context)
        if user:
            server.login(user, _smtp_password())
        server.send_message(message)


def send_password_reset_email(to_email: str, token: str) -> None:
    link = f"{frontend_url()}/reset-password?token={token}"

    if not smtp_configured():
        logger.warning("SMTP not configured. Password reset link for %s: %s", to_email, link)
        print(f"[DEV] Password reset link for {to_email}: {link}", flush=True)
        return

    text = (
        "We received a request to reset your Skillora password.\n\n"
        f"Open this link within 30 minutes to choose a new password:\n{link}\n\n"
        "If you did not request this, you can ignore this email."
    )
    html = (
        "<div style=\"font-family:Arial,sans-serif;max-width:520px\">"
        "<h2 style=\"color:#2f3fc0\">Skillora</h2>"
        "<p>We received a request to reset your Skillora password.</p>"
        f"<p><a href=\"{escape(link)}\" style=\"background:#2f3fc0;color:#fff;padding:12px 20px;"
        "border-radius:6px;text-decoration:none;display:inline-block\">Reset password</a></p>"
        "<p>This link works for 30 minutes and can be used once.</p>"
        f"<p style=\"color:#666;font-size:13px\">If the button does not work, copy this link into your browser:<br>{escape(link)}</p>"
        "<p style=\"color:#666;font-size:13px\">If you did not request this, you can ignore this email.</p>"
        "</div>"
    )

    try:
        send_email(to_email, "Reset your Skillora password", text, html)
        logger.info("Password reset email sent to %s", to_email)
    except smtplib.SMTPAuthenticationError:
        logger.error("Could not send reset email to %s: SMTP login was rejected. "
                     "For Gmail use an App Password in SMTP_PASSWORD.", to_email)
        print("[EMAIL ERROR] SMTP login rejected. For Gmail use an App Password in SMTP_PASSWORD.", flush=True)
    except Exception as exc:
        logger.exception("Could not send password reset email to %s", to_email)
        print(f"[EMAIL ERROR] Could not send reset email: {exc}", flush=True)
