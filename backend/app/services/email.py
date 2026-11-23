import smtplib
from email.message import EmailMessage
from app.core.config import settings

def send_action_email(to_email: str, subject: str, action_url: str) -> bool:
    if not all([settings.smtp_host, settings.smtp_from_email]): return False
    message = EmailMessage()
    message["Subject"] = subject
    message["From"] = settings.smtp_from_email
    message["To"] = to_email
    message.set_content("Use this secure SabiBudget link to continue. The link expires soon:\n" + action_url + "\n\nIf you did not request this, ignore this email.")
    try:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10) as server:
            if settings.smtp_use_tls: server.starttls()
            if settings.smtp_username: server.login(settings.smtp_username, settings.smtp_password or "")
            server.send_message(message)
        return True
    except Exception:
        return False
