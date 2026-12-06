from datetime import datetime, timedelta
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from fastapi.security import HTTPAuthorizationCredentials

from database import get_db
from models import User, RevokedToken, PasswordResetToken, RecruiterProfile
from schemas import (
    RegisterRequest,
    RegisterResponse,
    LoginRequest,
    LoginResponse,
    UserResponse,
    LogoutResponse,
    ForgotPasswordRequest,
    ResetPasswordRequest,
    ChangePasswordRequest
)
from security import (
    hash_password,
    verify_password,
    create_access_token,
    generate_reset_token,
    hash_reset_token
)
from dependencies import get_current_user, bearer_scheme, require_role
from services.email_service import send_password_reset_email


router = APIRouter(
    prefix="/auth",
    tags=["Authentication"]
)


@router.post(
    "/register",
    status_code=201,
    response_model=RegisterResponse
)
def register(data: RegisterRequest, db: Session = Depends(get_db)):

    email = str(data.email).lower()

    existing_user = db.scalar(
        select(User).where(User.email == email)
    )

    if existing_user:
        raise HTTPException(
            status_code=400,
            detail="Email already registered"
        )

    new_user = User(
        name=data.name,
        email=email,
        hashed_password=hash_password(data.password),
        role=data.role
    )

    db.add(new_user)

    if data.role == "recruiter":
        db.flush()
        db.add(RecruiterProfile(
            user_id=new_user.id,
            company_name=data.company_name
        ))

    try:
        db.commit()
        db.refresh(new_user)

    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=400,
            detail="Email already registered"
        )

    return {
        "message": "Account created successfully",
        "user_id": new_user.id,
        "role": new_user.role
    }


@router.post("/forgot-password")
def forgot_password(
    data: ForgotPasswordRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db)
):
    email = str(data.email).lower()

    user = db.scalar(
        select(User).where(User.email == email)
    )

    if user and user.is_active:
        reset_token = generate_reset_token()

        db.add(PasswordResetToken(
            user_id=user.id,
            token_hash=hash_reset_token(reset_token),
            expires_at=datetime.utcnow() + timedelta(minutes=30),
            used=False
        ))
        db.commit()

        background_tasks.add_task(
            send_password_reset_email, user.email, reset_token
        )

    # Same response whether or not the account exists (no email enumeration).
    return {
        "message": "If an account with that email exists, a password reset link has been sent."
    }


@router.post("/reset-password")
def reset_password(
    data: ResetPasswordRequest,
    db: Session = Depends(get_db)
):
    token_hash = hash_reset_token(data.token)

    reset_record = db.scalar(
        select(PasswordResetToken).where(
            PasswordResetToken.token_hash == token_hash,
            PasswordResetToken.used == False
        )
    )

    if not reset_record:
        raise HTTPException(
            status_code=400,
            detail="Invalid or expired reset token"
        )

    if reset_record.expires_at < datetime.utcnow():
        raise HTTPException(
            status_code=400,
            detail="Invalid or expired reset token"
        )

    user = db.get(User, reset_record.user_id)

    if not user:
        raise HTTPException(
            status_code=404,
            detail="User not found"
        )

    user.hashed_password = hash_password(data.new_password)
    reset_record.used = True
    user.token_version += 1

    db.commit()

    return {
        "message": "Password reset successfully"
    }


@router.post("/change-password")
def change_password(
    data: ChangePasswordRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    if not verify_password(
        data.current_password,
        current_user.hashed_password
    ):
        raise HTTPException(
            status_code=400,
            detail="Current password is incorrect"
        )

    current_user.hashed_password = hash_password(data.new_password)
    current_user.token_version += 1
    db.commit()

    return {
        "message": "Password changed successfully"
    }


def _authenticate(data: LoginRequest, db: Session, admin: bool):
    email = str(data.email).lower()

    user = db.scalar(
        select(User).where(User.email == email)
    )

    if not user or not verify_password(data.password, user.hashed_password):
        raise HTTPException(
            status_code=401,
            detail="Invalid email or password"
        )

    # Role verification: admins use their own login, everyone else the public one.
    if admin and user.role != "admin":
        raise HTTPException(
            status_code=403,
            detail="This account is not an administrator."
        )

    if not admin and user.role == "admin":
        raise HTTPException(
            status_code=403,
            detail="Administrators sign in through the admin login."
        )

    if not user.is_active:
        raise HTTPException(
            status_code=403,
            detail="This account has been deactivated. Contact an administrator."
        )

    access_token = create_access_token({
        "sub": str(user.id),
        "role": user.role,
        "token_version": user.token_version
    })

    return {
        "message": "Login successful",
        "user_id": user.id,
        "name": user.name,
        "role": user.role,
        "access_token": access_token,
        "token_type": "bearer"
    }


@router.post("/login", response_model=LoginResponse)
def login(data: LoginRequest, db: Session = Depends(get_db)):
    return _authenticate(data, db, admin=False)


@router.post("/admin/login", response_model=LoginResponse)
def admin_login(data: LoginRequest, db: Session = Depends(get_db)):
    return _authenticate(data, db, admin=True)


@router.get("/me", response_model=UserResponse)
def get_my_profile(
    current_user: User = Depends(get_current_user)
):
    return {
        "user_id": current_user.id,
        "name": current_user.name,
        "email": current_user.email,
        "role": current_user.role
    }


@router.post("/logout", response_model=LogoutResponse)
def logout(
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    token = credentials.credentials

    revoked_token = RevokedToken(token=token)

    db.add(revoked_token)
    db.commit()

    return {
        "message": "Logout successful"
    }


# Temporary Role Testing Endpoints
@router.get("/developer-test")
def developer_test(
    current_user: User = Depends(require_role("developer"))
):
    return {"message": "Developer access granted"}


@router.get("/recruiter-test")
def recruiter_test(
    current_user: User = Depends(require_role("recruiter"))
):
    return {"message": "Recruiter access granted"}


@router.get("/admin-test")
def admin_test(
    current_user: User = Depends(require_role("admin"))
):
    return {"message": "Admin access granted"}