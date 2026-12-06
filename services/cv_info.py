"""Heuristic extraction of profile information from CV text.

Returns only fields it is reasonably confident about, using the same keys as the
developer profile: contact, title, qualification, education, experience, bio.
"""
import re

EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
PHONE_RE = re.compile(r"(?<![\d])(\+?\d[\d\s().-]{8,16}\d)(?![\d])")

SECTION_ALIASES = {
    "education": {"education", "academic background", "academic qualifications", "qualifications", "academics"},
    "experience": {"experience", "work experience", "professional experience", "employment history",
                   "employment", "work history", "internships", "internship experience"},
    "bio": {"summary", "professional summary", "profile", "objective", "career objective",
            "about me", "about", "personal statement"},
}
OTHER_HEADINGS = {
    "skills", "technical skills", "projects", "personal projects", "certifications", "certificates",
    "languages", "references", "interests", "hobbies", "achievements", "awards", "publications",
    "volunteering", "courses", "tools", "technologies", "contact", "links",
}
ALL_HEADINGS = {h for names in SECTION_ALIASES.values() for h in names} | OTHER_HEADINGS

TITLE_WORDS = re.compile(
    r"\b(developer|engineer|designer|analyst|scientist|programmer|architect|intern|student|"
    r"consultant|administrator|tester|qa|devops|full[- ]?stack|front[- ]?end|back[- ]?end)\b",
    re.I,
)
DEGREE_RE = re.compile(
    r"\b(bachelor[^\n,;]*|master[^\n,;]*|ph\.?d[^\n,;]*|b\.?\s?sc\.?[^\n,;]*|m\.?\s?sc\.?[^\n,;]*|"
    r"bs\s?\(?[a-z ]+\)?|ms\s?\(?[a-z ]+\)?|bscs|mscs|bse|b\.?e\.?|b\.?tech|m\.?tech|"
    r"associate degree|diploma[^\n,;]*)",
    re.I,
)

MAX_SECTION_CHARS = 1500


def _heading_of(line: str) -> str | None:
    key = re.sub(r"[^a-z ]", "", line.lower()).strip()
    if not key or len(line) > 40:
        return None
    return key if key in ALL_HEADINGS else None


def _sections(lines: list[str]) -> dict[str, str]:
    result: dict[str, list[str]] = {}
    current = None
    for line in lines:
        heading = _heading_of(line)
        if heading:
            current = next(
                (name for name, aliases in SECTION_ALIASES.items() if heading in aliases), None
            )
            if current:
                result.setdefault(current, [])
            continue
        if current:
            result[current].append(line)

    cleaned = {}
    for name, body in result.items():
        text = "\n".join(body).strip()
        if text:
            cleaned[name] = text[:MAX_SECTION_CHARS]
    return cleaned


def extract_profile_info(text: str) -> dict[str, str]:
    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    info: dict[str, str] = {}

    # Contact: email and phone
    contact_parts = []
    email = EMAIL_RE.search(text)
    if email:
        contact_parts.append(email.group(0))
    for match in PHONE_RE.finditer(text):
        digits = re.sub(r"\D", "", match.group(1))
        if 9 <= len(digits) <= 15:
            contact_parts.append(match.group(1).strip())
            break
    if contact_parts:
        info["contact"] = " | ".join(contact_parts)[:150]

    # Title: a short role-like line near the top (line 2-4, after the name)
    for line in lines[1:5]:
        if (
            len(line) <= 60
            and len(line.split()) <= 7
            and not re.search(r"[@\d]", line)
            and TITLE_WORDS.search(line)
        ):
            info["title"] = line[:150]
            break

    sections = _sections(lines)
    for key in ("education", "experience", "bio"):
        if key in sections:
            info[key] = sections[key]

    # Qualification: first degree mentioned in the education section (or anywhere)
    degree = DEGREE_RE.search(sections.get("education", "")) or DEGREE_RE.search(text)
    if degree:
        info["qualification"] = " ".join(degree.group(0).split())[:150]

    return info
