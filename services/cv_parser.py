import os
import pymupdf
import pytesseract
from PIL import Image
from pypdf import PdfReader
from dotenv import load_dotenv

load_dotenv()

# Tesseract ka path .env se (TESSERACT_CMD), warna system PATH se
pytesseract.pytesseract.tesseract_cmd = os.getenv("TESSERACT_CMD", "tesseract")


def extract_text_from_pdf(file_path: str):
    try:
        reader = PdfReader(file_path)
        pages = list(reader.pages)
    except Exception:
        # Encrypted/damaged structure: let OCR try to render it.
        return _ocr_pdf(file_path)

    extracted_text = ""

    for page in pages:
        page_text = page.extract_text()

        if page_text:
            extracted_text += page_text + "\n"

    # Refined check: Agar PDF mein readable text hai aur CV ke keywords bhi maujood hain
    if (
        len(extracted_text.strip()) > 30
        and any(
            word in extracted_text.lower()
            for word in ["skills", "experience", "education", "summary", "email"]
        )
    ):
        return extracted_text.strip()

    # Otherwise, use PyMuPDF and OCR for scanned PDFs
    try:
        return _ocr_pdf(file_path)
    except pytesseract.TesseractNotFoundError:
        # OCR engine missing: fall back to whatever plain text the PDF had.
        if extracted_text.strip():
            return extracted_text.strip()
        raise


MAX_OCR_PAGES = 15


def _ocr_pdf(file_path: str) -> str:
    document = pymupdf.open(file_path)
    ocr_text = ""

    try:
        for index, page in enumerate(document):
            if index >= MAX_OCR_PAGES:
                break

            pix = page.get_pixmap(
                dpi=300,
                colorspace=pymupdf.csRGB,
                alpha=False
            )

            image = Image.frombytes(
                "RGB",
                [pix.width, pix.height],
                pix.samples
            )

            ocr_text += pytesseract.image_to_string(image) + "\n"
    finally:
        document.close()

    return ocr_text.strip()
