import re

# Common spellings found on CVs -> catalogue skill name
ALIASES = {
    "reactjs": "React", "react.js": "React", "nodejs": "Node.js", "node": "Node.js",
    "expressjs": "Express.js", "express": "Express.js", "vue": "Vue.js", "vuejs": "Vue.js",
    "nextjs": "Next.js", "postgres": "PostgreSQL", "mongo": "MongoDB", "js": "JavaScript",
    "ts": "TypeScript", "tailwind": "Tailwind CSS", "sklearn": "Scikit-learn",
    "scikit learn": "Scikit-learn", "rest api": "REST APIs", "restful": "REST APIs",
    "golang": "Go", "html5": "HTML", "css3": "CSS", "ml": "Machine Learning",
}


def _mentions(text: str, term: str) -> bool:
    # One/two letter names (C, Go) are matched case-sensitively to avoid false hits.
    flags = 0 if len(term) <= 2 else re.IGNORECASE
    pattern = (
        r"(?<![A-Za-z0-9+#])"
        + re.escape(term)
        + r"(?![A-Za-z0-9+#])"
    )
    return re.search(pattern, text, flags) is not None


def extract_skills(text: str, known_skills: list[str]):
    found_skills = []
    known_lower = {s.casefold(): s for s in known_skills}

    for skill in known_skills:
        if _mentions(text, skill):
            found_skills.append(skill)

    for alias, canonical in ALIASES.items():
        target = known_lower.get(canonical.casefold())
        if target and target not in found_skills and _mentions(text, alias):
            found_skills.append(target)

    return found_skills
