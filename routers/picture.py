import base64
from datetime import datetime

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy.orm import Session

from database import get_db
from dependencies import require_role
from models import ProfilePicture
from schemas import PictureOut
from services.images import MAX_UPLOAD_BYTES, PictureError, process_picture

# Profile pictures exist for developers and recruiters only; admins get a 403.
router = APIRouter(prefix="/profile/picture", tags=["Profile Picture"])


def _data_url(picture: ProfilePicture | None) -> str | None:
    if picture is None:
        return None
    encoded = base64.b64encode(picture.data).decode("ascii")
    return f"data:{picture.content_type};base64,{encoded}"


@router.get("", response_model=PictureOut)
def get_picture(
    user=Depends(require_role("developer", "recruiter")),
    db: Session = Depends(get_db),
):
    return {"picture": _data_url(db.get(ProfilePicture, user.id))}


@router.put("", response_model=PictureOut)
async def upload_picture(
    file: UploadFile = File(...),
    user=Depends(require_role("developer", "recruiter")),
    db: Session = Depends(get_db),
):
    # Read one byte past the limit so an oversized upload is rejected without loading it all.
    raw = await file.read(MAX_UPLOAD_BYTES + 1)
    try:
        data, content_type = process_picture(raw)
    except PictureError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    picture = db.get(ProfilePicture, user.id)
    if picture is None:
        picture = ProfilePicture(user_id=user.id, content_type=content_type, data=data)
        db.add(picture)
    else:
        picture.content_type = content_type
        picture.data = data
        picture.updated_at = datetime.utcnow()
    db.commit()
    return {"picture": _data_url(picture)}


@router.delete("", response_model=PictureOut)
def remove_picture(
    user=Depends(require_role("developer", "recruiter")),
    db: Session = Depends(get_db),
):
    picture = db.get(ProfilePicture, user.id)
    if picture is not None:
        db.delete(picture)
        db.commit()
    return {"picture": None}
