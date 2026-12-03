import logging
import smtplib
from email.message import EmailMessage

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.auth.deps import get_current_user
from app.auth.schemas import (
    ForgotPasswordRequest,
    LoginRequest,
    MessageResponse,
    RegisterRequest,
    ResetPasswordRequest,
    TokenResponse,
    UserResponse,
)
from app.auth.security import (
    create_access_token,
    create_password_reset_token,
    decode_password_reset_token,
    hash_password,
    verify_password,
    verify_password_reset_token,
)
from app.core.config import get_settings
from app.database.models import Role, User
from app.database.session import get_db

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.post("/register", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)) -> User:
    if db.query(User).filter(User.email == payload.email).first():
        raise HTTPException(status.HTTP_409_CONFLICT, "Email already registered")

    is_admin = (db.query(User).count() == 0) or (db.query(User).filter(User.is_superuser.is_(True)).count() == 0)
    user = User(
        email=payload.email,
        hashed_password=hash_password(payload.password),
        full_name=payload.full_name,
        is_superuser=is_admin,
    )
    default_role_name = "admin" if is_admin else "analyst"
    default_role = db.query(Role).filter(Role.name == default_role_name).first()
    if not default_role:
        default_role = Role(name=default_role_name, description=f"Default {default_role_name} role")
        db.add(default_role)
        db.flush()
    user.roles.append(default_role)


    db.add(user)
    db.commit()
    db.refresh(user)
    return _to_response(user)


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> TokenResponse:
    user = db.query(User).filter(User.email == payload.email).first()
    if user is None or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid email or password")
    if not user.is_active:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Account is disabled")
    token = create_access_token(subject=user.id)
    return TokenResponse(access_token=token)


@router.get("/me", response_model=UserResponse)
def me(user: User = Depends(get_current_user)) -> UserResponse:
    return _to_response(user)


def _send_reset_email(to_email: str, reset_url: str) -> None:
    settings = get_settings()
    if not settings.smtp_host:
        logger.warning("SMTP not configured. Password reset link for %s: %s", to_email, reset_url)
        return

    msg = EmailMessage()
    msg["Subject"] = "Reset your Market Intelligence password"
    msg["From"] = settings.smtp_from or settings.smtp_user or "noreply@market-intelligence.local"
    msg["To"] = to_email
    msg.set_content(
        f"You requested a password reset for your Market Intelligence account.\n\n"
        f"Open this link within 15 minutes to set a new password:\n{reset_url}\n\n"
        f"If you did not request this, you can safely ignore this email."
    )

    try:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10) as server:
            if settings.smtp_use_tls:
                server.starttls()
            if settings.smtp_user and settings.smtp_password:
                server.login(settings.smtp_user, settings.smtp_password)
            server.send_message(msg)
    except Exception:
        logger.exception("Failed to send password reset email to %s; reset link: %s", to_email, reset_url)


@router.post("/forgot-password", response_model=MessageResponse)
def forgot_password(
    payload: ForgotPasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> MessageResponse:
    user = db.query(User).filter(User.email == payload.email).first()
    if user and user.is_active:
        settings = get_settings()
        base_url = (
            request.headers.get("origin")
            if settings.frontend_url == "http://localhost:3000" and request.headers.get("origin")
            else settings.frontend_url
        ).rstrip("/")
        token = create_password_reset_token(user.id, user.hashed_password)
        reset_url = f"{base_url}/reset-password?token={token}"
        _send_reset_email(user.email, reset_url)

    return MessageResponse(
        message="If an account with that email exists, a password reset link has been sent."
    )


@router.post("/reset-password", response_model=MessageResponse)
def reset_password(payload: ResetPasswordRequest, db: Session = Depends(get_db)) -> MessageResponse:
    decoded = decode_password_reset_token(payload.token)
    user_id = decoded.get("sub") if decoded else None
    user = db.query(User).filter(User.id == user_id).first() if user_id else None

    if not user or not user.is_active or not verify_password_reset_token(payload.token, user.hashed_password):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid or expired password reset token")

    user.hashed_password = hash_password(payload.new_password)
    db.commit()
    return MessageResponse(message="Password has been reset successfully. You can now sign in.")


def _to_response(user: User) -> UserResponse:
    return UserResponse(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        is_active=user.is_active,
        is_superuser=user.is_superuser,
        roles=[r.name for r in user.roles],
    )


def cleanup_demo_users(db: Session) -> None:
    demo_emails = ["admin@mmjdocs.com", "testuser@mmjdocs.com", "analyst@mmjdocs.com"]
    for email in demo_emails:
        u = db.query(User).filter(User.email == email).first()
        if u:
            db.delete(u)
    db.commit()

