from datetime import datetime
from pydantic import (
    BaseModel,
    EmailStr,
    Field,
    ConfigDict,
    field_validator,
    model_validator,
)
from typing import Literal


def validate_password_strength(value: str) -> str:
    """Passwords: 8-128 characters with an uppercase letter, a lowercase letter,
    a number and a special character."""
    if len(value) < 8:
        raise ValueError("Password must be at least 8 characters")
    if len(value) > 128:
        raise ValueError("Password must be at most 128 characters")
    if not any(c.isupper() for c in value):
        raise ValueError("Password must contain at least one uppercase letter")
    if not any(c.islower() for c in value):
        raise ValueError("Password must contain at least one lowercase letter")
    if not any(c.isdigit() for c in value):
        raise ValueError("Password must contain at least one number")
    if not any(not c.isalnum() and not c.isspace() for c in value):
        raise ValueError("Password must contain at least one special character")
    return value


# REUSABLE BASE MODELS

class ORMBase(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class MessageBase(BaseModel):
    message: str


class CredentialsBase(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8)


class UserIdentityBase(BaseModel):
    user_id: int
    name: str
    role: str


class ProfileFieldsBase(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    description: str | None = None
    qualification: str | None = Field(default=None, max_length=150)
    location: str | None = Field(default=None, max_length=100)
    title: str | None = Field(default=None, max_length=150)
    contact: str | None = Field(default=None, max_length=150)
    education: str | None = None
    experience: str | None = None
    bio: str | None = None

    @field_validator("*", mode="before")
    @classmethod
    def strip_text(cls, value):
        return value.strip() if isinstance(value, str) else value


class SkillNameBase(BaseModel):
    name: str = Field(min_length=1, max_length=100)


# AUTHENTICATION REQUEST MODELS

class RegisterRequest(CredentialsBase):
    name: str = Field(min_length=2, max_length=100)
    role: Literal["developer", "recruiter"]
    company_name: str | None = Field(default=None, max_length=150)

    @field_validator("name", "company_name", mode="before")
    @classmethod
    def strip_text(cls, value):
        return value.strip() if isinstance(value, str) else value

    @field_validator("password")
    @classmethod
    def password_strength(cls, value):
        return validate_password_strength(value)

    @model_validator(mode="after")
    def recruiter_needs_company(self):
        if self.role == "recruiter" and (not self.company_name or len(self.company_name) < 2):
            raise ValueError("Company name is required for recruiters")
        return self


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


# AUTHENTICATION RESPONSE MODELS

class RegisterResponse(MessageBase):
    user_id: int
    role: str


class LoginResponse(MessageBase, UserIdentityBase):
    access_token: str
    token_type: str


class UserResponse(UserIdentityBase):
    email: EmailStr


class LogoutResponse(MessageBase):
    pass


# PROFILE MODELS

class ProfileIn(ProfileFieldsBase):
    pass


class ProfileUpdate(ProfileFieldsBase):
    name: str | None = Field(default=None, min_length=1, max_length=100)


class ProfileOut(ORMBase):
    id: int
    name: str
    description: str | None = None
    qualification: str | None = None
    location: str | None = None
    github_username: str | None = None
    title: str | None = None
    contact: str | None = None
    education: str | None = None
    experience: str | None = None
    bio: str | None = None
    cv_filename: str | None = None
    cv_uploaded_at: datetime | None = None


# RECRUITER PROFILE MODELS

class RecruiterProfileFieldsBase(BaseModel):
    company_name: str = Field(min_length=2, max_length=150)
    company_website: str | None = Field(default=None, max_length=255)
    company_description: str | None = None
    company_location: str | None = Field(default=None, max_length=150)


class RecruiterProfileIn(RecruiterProfileFieldsBase):
    pass


class RecruiterProfileUpdate(BaseModel):
    company_name: str | None = Field(default=None, min_length=2, max_length=150)
    company_website: str | None = Field(default=None, max_length=255)
    company_description: str | None = None
    company_location: str | None = Field(default=None, max_length=150)


class RecruiterProfileOut(ORMBase):
    id: int
    company_name: str
    company_website: str | None = None
    company_description: str | None = None
    company_location: str | None = None
    company_logo: str | None = None


# COMPANY MODELS

class CompanyFieldsBase(BaseModel):
    name: str = Field(min_length=2, max_length=150)
    website: str | None = Field(default=None, max_length=255)
    description: str | None = None
    location: str | None = Field(default=None, max_length=150)


class CompanyIn(CompanyFieldsBase):
    pass


class CompanyUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=150)
    website: str | None = Field(default=None, max_length=255)
    description: str | None = None
    location: str | None = Field(default=None, max_length=150)


class CompanyOut(ORMBase):
    id: int
    name: str
    website: str | None = None
    description: str | None = None
    location: str | None = None
    logo: str | None = None


# SKILL MODELS

class SkillOut(BaseModel):
    name: str
    source: str
    verified: bool


class SkillCreate(SkillNameBase):
    name: str = Field(min_length=2, max_length=100)


class SkillAdd(SkillNameBase):
    name: str = Field(min_length=1, max_length=50)


class SkillMasterOut(ORMBase):
    id: int
    name: str
    status: str
    merged_into_id: int | None = None


class SkillPaginationOut(BaseModel):
    items: list[SkillMasterOut]
    total: int
    page: int
    limit: int
    total_pages: int


class BulkSkillStatusUpdate(BaseModel):
    skill_ids: list[int] = Field(min_length=1)
    status: Literal["approved", "rejected"]


class MergeSkillRequest(BaseModel):
    source_skill_id: int = Field(gt=0)
    target_skill_id: int = Field(gt=0)


# SKILL RESPONSE MODELS

class SkillAddResponse(MessageBase):
    skill: str
    source: str
    verified: bool


class SkillStatusResponse(MessageBase):
    skill: str
    status: Literal["approved", "rejected"]


class BulkSkillStatusResponse(MessageBase):
    updated_count: int
    status: Literal["approved", "rejected"]


class MergeSkillResponse(MessageBase):
    source_skill: str
    target_skill: str
    merged_into_id: int


# CV RESPONSE MODEL

class CVUploadResponse(MessageBase):
    extracted_skills: list[str]
    added_skills: list[str]
    cv_path: str
    filename: str | None = None
    extracted_profile: dict[str, str] = {}
    applied: bool = True


class CVConfirmRequest(BaseModel):
    skills: list[str] = Field(default_factory=list, max_length=200)
    profile: dict[str, str] = Field(default_factory=dict)


class SkillSetRequest(BaseModel):
    skills: list[str] = Field(max_length=200)
    # Optional origin for newly added skills, keyed by skill name
    sources: dict[str, Literal["cv", "github", "manual"]] = Field(default_factory=dict)


class CatalogueSkillOut(ORMBase):
    id: int
    name: str


class PictureOut(BaseModel):
    # data: URL of the stored 256x256 picture, or null when none is uploaded
    picture: str | None = None


class ProfileSkillsOut(BaseModel):
    skills: list[SkillOut]


# PASSWORD RESET REQUEST MODELS

class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=32)
    new_password: str

    @field_validator("new_password")
    @classmethod
    def password_strength(cls, value):
        return validate_password_strength(value)


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1)
    new_password: str

    @field_validator("new_password")
    @classmethod
    def password_strength(cls, value):
        return validate_password_strength(value)

    @model_validator(mode="after")
    def must_differ(self):
        if self.current_password == self.new_password:
            raise ValueError("New password must be different from the current password")
        return self


# JOB MODELS

class JobCreate(BaseModel):
    title: str = Field(min_length=2, max_length=150)
    description: str = Field(min_length=10)
    location: str | None = Field(default=None, max_length=150)
    job_type: Literal["full-time", "part-time", "internship", "contract"]
    salary: str | None = Field(default=None, max_length=100)


class JobOut(ORMBase):
    id: int
    recruiter_id: int
    company_id: int
    title: str
    description: str
    location: str | None = None
    job_type: str
    salary: str | None = None
    status: str