"""Profile picture validation and processing (JPG/JPEG/PNG only)."""
import io

from PIL import Image, ImageOps, UnidentifiedImageError

MAX_UPLOAD_BYTES = 5 * 1024 * 1024      # raw upload size
MAX_SOURCE_PIXELS = 40_000_000          # refuse decompression bombs
AVATAR_SIZE = 256                       # stored picture is a 256x256 square

_FORMAT_TYPES = {"JPEG": "image/jpeg", "PNG": "image/png"}


class PictureError(ValueError):
    """The uploaded file cannot be used as a profile picture."""


def process_picture(raw: bytes) -> tuple[bytes, str]:
    """Validate an uploaded image, crop it to a centred square, resize it and
    re-encode it. Returns (bytes, content_type). Re-encoding drops EXIF data and
    anything that is not pixels."""
    if not raw:
        raise PictureError("The file is empty.")
    if len(raw) > MAX_UPLOAD_BYTES:
        raise PictureError("The picture is too large. Choose an image up to 5 MB.")

    # Check the real content, not the file name or the declared type.
    if not (raw.startswith(b"\xff\xd8\xff") or raw.startswith(b"\x89PNG\r\n\x1a\n")):
        raise PictureError("Only JPG, JPEG and PNG pictures are supported.")

    try:
        image = Image.open(io.BytesIO(raw))
        fmt = image.format
        if fmt not in _FORMAT_TYPES:
            raise PictureError("Only JPG, JPEG and PNG pictures are supported.")
        if image.width * image.height > MAX_SOURCE_PIXELS:
            raise PictureError("The picture dimensions are too large.")
        image.load()
    except PictureError:
        raise
    except (UnidentifiedImageError, OSError, SyntaxError, Image.DecompressionBombError):
        raise PictureError("The file is not a valid image.")

    image = ImageOps.exif_transpose(image)  # respect phone-camera rotation

    # Centred square crop, then resize (never enlarge a small picture).
    side = min(image.width, image.height)
    left, top = (image.width - side) // 2, (image.height - side) // 2
    image = image.crop((left, top, left + side, top + side))
    if side > AVATAR_SIZE:
        image = image.resize((AVATAR_SIZE, AVATAR_SIZE), Image.LANCZOS)

    out = io.BytesIO()
    if fmt == "PNG":
        image = image.convert("RGBA") if image.mode in ("RGBA", "LA", "P") else image.convert("RGB")
        image.save(out, format="PNG", optimize=True)
    else:
        image.convert("RGB").save(out, format="JPEG", quality=88, optimize=True)
    return out.getvalue(), _FORMAT_TYPES[fmt]
