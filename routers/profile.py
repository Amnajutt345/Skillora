import os
import uuid
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Query
from sqlalchemy.orm import Session, joinedload

from database import get_db
from models import Profile, ProfileSkill, Skill
from schemas import (
    CVConfirmRequest,
    SkillSetRequest,
    CatalogueSkillOut,
    ProfileIn,
    ProfileUpdate,
    ProfileOut,
    SkillOut,
    SkillAdd,
    SkillAddResponse,
    CVUploadResponse,
    MessageBase
)
from dependencies import require_role, get_current_user
from services.cv_parser import extract_text_from_pdf
from services.cv_info import extract_profile_info
from services.matcher import extract_skills

router = APIRouter(prefix="/profile", tags=["Profile"])


def get_or_create_skill(db: Session, raw_name: str):
    name = " ".join(raw_name.strip().split())

    standard_names = {
        "python": "Python",
        "java": "Java",
        "javascript": "JavaScript",
        "typescript": "TypeScript",
        "c++": "C++",
        "c#": "C#",
        "sql": "SQL",
        "html": "HTML",
        "css": "CSS",
        "react": "React",
        "node.js": "Node.js",
        "firebase": "Firebase",
        "kotlin": "Kotlin",
        "figma": "Figma",
        "ui/ux": "UI/UX"
    }

    name = standard_names.get(name.casefold(), name)

    skill = db.query(Skill).filter(
        Skill.name.ilike(name)
    ).first()

    if skill:
        if skill.merged_into_id is not None:
            skill = db.query(Skill).filter_by(
                id=skill.merged_into_id
            ).first()
        if skill.status == "rejected":
            raise HTTPException(
                status_code=400,
                detail=f"The skill '{skill.name}' has been rejected by admin"
            )
        return skill

    skill = Skill(name=name, status="pending")
    db.add(skill)
    db.flush()

    return skill


@router.post("", response_model=ProfileOut, status_code=201)
def create_profile(
    data: ProfileIn,
    user=Depends(require_role("developer")),
    db: Session = Depends(get_db)
):
    existing_profile = db.query(Profile).filter_by(user_id=user.id).first()

    if existing_profile:
        raise HTTPException(
            status_code=400,
            detail="Profile already exists"
        )

    profile = Profile(
        user_id=user.id,
        **data.model_dump()
    )

    db.add(profile)
    db.commit()
    db.refresh(profile)

    return profile


@router.get("", response_model=ProfileOut)
def get_profile(
    user=Depends(require_role("developer")),
    db: Session = Depends(get_db)
):
    profile = db.query(Profile).filter_by(user_id=user.id).first()

    if not profile:
        raise HTTPException(
            status_code=404,
            detail="Create your profile first"
        )

    return profile


@router.put("", response_model=ProfileOut)
def update_profile(
    data: ProfileUpdate,
    user=Depends(require_role("developer")),
    db: Session = Depends(get_db)
):
    profile = db.query(Profile).filter_by(user_id=user.id).first()

    if not profile:
        raise HTTPException(
            status_code=404,
            detail="Create your profile first"
        )

    update_data = data.model_dump(exclude_unset=True)

    for key, value in update_data.items():
        if key == "name" and value is None:
            raise HTTPException(
                status_code=422,
                detail="Name cannot be empty"
            )
        setattr(profile, key, value)

    db.commit()
    db.refresh(profile)

    return profile


@router.get("/skills", response_model=list[SkillOut])
def get_skills(
    user=Depends(require_role("developer")),
    db: Session = Depends(get_db)
):
    profile = db.query(Profile).filter_by(user_id=user.id).first()

    if not profile:
        raise HTTPException(
            status_code=404,
            detail="Create your profile first"
        )

    profile_skills = db.query(ProfileSkill).options(
        joinedload(ProfileSkill.skill)
    ).filter_by(profile_id=profile.id).all()

    return [
        SkillOut(
            name=ps.skill.name,
            source=ps.source,
            verified=ps.verified
        )
        for ps in profile_skills
    ]


@router.post("/skills", status_code=201, response_model=SkillAddResponse)
def add_skill(
    data: SkillAdd,
    user=Depends(require_role("developer")),
    db: Session = Depends(get_db)
):
    profile = db.query(Profile).filter_by(user_id=user.id).first()
    if not profile:
        raise HTTPException(status_code=404, detail="Create your profile first")

    if not data.name.strip():
        raise HTTPException(status_code=400, detail="Skill name cannot be empty")

    skill = get_or_create_skill(db, data.name)

    existing = db.query(ProfileSkill).filter_by(
        profile_id=profile.id,
        skill_id=skill.id
    ).first()

    if existing:
        raise HTTPException(status_code=400, detail="This skill already exists in your profile")

    new_profile_skill = ProfileSkill(
        profile_id=profile.id,
        skill_id=skill.id,
        source="manual",
        verified=False
    )
    db.add(new_profile_skill)
    db.commit()

    return {
        "message": "Skill added successfully",
        "skill": skill.name,
        "source": "manual",
        "verified": False
    }


@router.delete("/skills/{skill_name}", response_model=MessageBase)
def remove_skill(
    skill_name: str,
    user=Depends(require_role("developer")),
    db: Session = Depends(get_db)
):
    profile = db.query(Profile).filter_by(user_id=user.id).first()

    if not profile:
        raise HTTPException(status_code=404, detail="Profile not found")

    skill = db.query(Skill).filter(
        Skill.name.ilike(skill_name)
    ).first()

    if not skill:
        raise HTTPException(status_code=404, detail="Skill not found")

    profile_skill = db.query(ProfileSkill).filter_by(
        profile_id=profile.id,
        skill_id=skill.id
    ).first()

    if not profile_skill:
        raise HTTPException(status_code=404, detail="Skill not found in your profile")

    db.delete(profile_skill)
    db.commit()

    return {"message": "Skill removed successfully"}


# Profile fields a CV may fill in (never the name).
CV_PROFILE_FIELDS = {
    "contact": 150,
    "title": 150,
    "qualification": 150,
    "education": None,
    "experience": None,
    "bio": None,
    "location": 100,
}

MAX_CV_BYTES = 5 * 1024 * 1024


def _resolve_skill(db: Session, name: str):
    """Return the live (non-merged, non-rejected) catalogue skill for a name, or None."""
    skill = db.query(Skill).filter(Skill.name.ilike(name)).first()

    if skill and skill.merged_into_id is not None:
        skill = db.query(Skill).filter_by(id=skill.merged_into_id).first()

    if skill is None or skill.status == "rejected":
        return None

    return skill


def _apply_cv_skills(db: Session, profile: Profile, names: list[str]):
    added = []
    for name in names:
        skill = _resolve_skill(db, name)
        if not skill:
            continue
        existing = db.query(ProfileSkill).filter_by(
            profile_id=profile.id, skill_id=skill.id
        ).first()
        if not existing:
            db.add(ProfileSkill(
                profile_id=profile.id, skill_id=skill.id, source="cv", verified=False
            ))
            added.append(skill.name)
    return added


def _apply_profile_info(profile: Profile, info: dict[str, str], only_empty: bool):
    for key, value in info.items():
        if key not in CV_PROFILE_FIELDS:
            continue
        value = (value or "").strip()
        if not value:
            continue
        limit = CV_PROFILE_FIELDS[key]
        if limit:
            value = value[:limit]
        if only_empty and getattr(profile, key):
            continue
        setattr(profile, key, value)


@router.get("/catalogue", response_model=list[CatalogueSkillOut])
def skill_catalogue(
    user=Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Approved skills that can be put on a profile or a job."""
    return db.query(Skill).filter(
        Skill.status == "approved",
        Skill.merged_into_id.is_(None)
    ).order_by(Skill.name).all()


@router.put("/skills", response_model=list[SkillOut])
def set_skills(
    data: SkillSetRequest,
    user=Depends(require_role("developer")),
    db: Session = Depends(get_db)
):
    """Replace the profile skill list. Existing skills keep their source."""
    profile = db.query(Profile).filter_by(user_id=user.id).first()
    if not profile:
        raise HTTPException(status_code=404, detail="Create your profile first")

    sources = {k.casefold(): v for k, v in data.sources.items()}
    wanted: dict[int, Skill] = {}
    new_sources: dict[int, str] = {}
    for raw in data.skills:
        if not raw or not raw.strip():
            continue
        if len(raw.strip()) > 50:
            raise HTTPException(status_code=400, detail="Skill names must be 50 characters or fewer")
        skill = get_or_create_skill(db, raw)
        wanted[skill.id] = skill
        new_sources[skill.id] = sources.get(raw.strip().casefold(), "manual")

    current = db.query(ProfileSkill).filter_by(profile_id=profile.id).all()
    current_ids = {ps.skill_id for ps in current}

    for ps in current:
        if ps.skill_id not in wanted:
            db.delete(ps)

    for skill_id in wanted:
        if skill_id not in current_ids:
            db.add(ProfileSkill(
                profile_id=profile.id, skill_id=skill_id,
                source=new_sources[skill_id], verified=False
            ))

    db.commit()

    return [
        SkillOut(name=ps.skill.name, source=ps.source, verified=ps.verified)
        for ps in db.query(ProfileSkill).options(
            joinedload(ProfileSkill.skill)
        ).filter_by(profile_id=profile.id).all()
    ]


@router.post("/cv", status_code=200, response_model=CVUploadResponse)
def upload_cv(
    file: UploadFile = File(...),
    apply: bool = Query(True, description="Add the extracted skills/info to the profile immediately"),
    user=Depends(require_role("developer")),
    db: Session = Depends(get_db)
):
    """Upload a CV (PDF, scanned PDFs are OCR'd) and extract skills and profile info.

    With apply=false nothing is added to the profile yet: the client reviews the
    result and calls POST /profile/cv/confirm.
    """
    profile = db.query(Profile).filter_by(user_id=user.id).first()
    if not profile:
        raise HTTPException(status_code=404, detail="Create your profile first")

    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files are allowed")

    content = file.file.read(MAX_CV_BYTES + 1)
    if len(content) > MAX_CV_BYTES:
        raise HTTPException(status_code=400, detail="The file is larger than 5 MB")
    if not content.startswith(b"%PDF"):
        raise HTTPException(status_code=400, detail="This file is not a valid PDF")

    os.makedirs("uploads", exist_ok=True)
    file_path = os.path.join("uploads", f"{uuid.uuid4()}.pdf")
    previous_path = profile.cv_path

    try:
        with open(file_path, "wb") as buffer:
            buffer.write(content)

        try:
            text = extract_text_from_pdf(file_path)
        except HTTPException:
            raise
        except Exception:
            raise HTTPException(
                status_code=400,
                detail="This PDF could not be read. Try another file."
            )

        if not text or len(text.strip()) < 20:
            raise HTTPException(
                status_code=400,
                detail="Could not extract text from CV"
            )

        known_skills = [
            skill.name
            for skill in db.query(Skill).filter(
                Skill.status == "approved",
                Skill.merged_into_id.is_(None)
            ).all()
        ]

        found_skills = extract_skills(text, known_skills)
        info = extract_profile_info(text)

        profile.cv_path = file_path
        profile.cv_filename = os.path.basename(file.filename)[:255]
        profile.cv_uploaded_at = datetime.utcnow()
        profile.cv_text = text[:20000]

        added_skills = []
        if apply:
            added_skills = _apply_cv_skills(db, profile, found_skills)
            _apply_profile_info(profile, info, only_empty=True)

        db.commit()

        if previous_path and previous_path != file_path and os.path.exists(previous_path):
            try:
                os.remove(previous_path)
            except OSError:
                pass

        return {
            "message": "CV uploaded successfully",
            "extracted_skills": found_skills,
            "added_skills": added_skills,
            "cv_path": file_path,
            "filename": profile.cv_filename,
            "extracted_profile": info,
            "applied": apply,
        }

    except HTTPException:
        db.rollback()
        if os.path.exists(file_path):
            os.remove(file_path)
        raise
    except Exception as e:
        db.rollback()
        if os.path.exists(file_path):
            os.remove(file_path)
        detail = "CV processing failed"
        if e.__class__.__name__ == "TesseractNotFoundError":
            detail = "OCR engine (Tesseract) is not installed on the server"
        raise HTTPException(status_code=500, detail=detail)


@router.post("/cv/confirm", response_model=CVUploadResponse)
def confirm_cv(
    data: CVConfirmRequest,
    user=Depends(require_role("developer")),
    db: Session = Depends(get_db)
):
    """Apply the reviewed CV skills and profile info to the developer profile."""
    profile = db.query(Profile).filter_by(user_id=user.id).first()
    if not profile:
        raise HTTPException(status_code=404, detail="Create your profile first")

    if not profile.cv_path:
        raise HTTPException(status_code=400, detail="Upload a CV first")

    added = _apply_cv_skills(db, profile, data.skills)
    _apply_profile_info(profile, data.profile, only_empty=False)
    db.commit()

    return {
        "message": "Profile updated from your CV",
        "extracted_skills": data.skills,
        "added_skills": added,
        "cv_path": profile.cv_path,
        "filename": profile.cv_filename,
        "extracted_profile": data.profile,
        "applied": True,
    }
