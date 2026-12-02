from sqlalchemy import select, func

from database import SessionLocal
from models import Skill

SKILLS = [
    "Python", "JavaScript", "TypeScript", "React", "FastAPI",
    "Django", "Flask", "Node.js", "Express", "HTML",
    "CSS", "SQL", "PostgreSQL", "MySQL", "MongoDB",
    "Git", "GitHub", "Docker", "Linux", "Java",
    "C++", "C#", "PHP", "Laravel", "Vue.js",
    "Angular", "Tailwind CSS", "REST API", "GraphQL", "Pandas",
    "NumPy", "Machine Learning", "Data Analysis", "Figma", "Agile",
    "Testing", "CI/CD", "AWS", "Firebase",
]

db = SessionLocal()

try:
    added = 0
    for name in SKILLS:
        existing = db.scalar(select(Skill).where(Skill.name == name))
        if existing is None:
            db.add(Skill(name=name, status="approved"))
            added += 1
    db.commit()
    total = db.scalar(select(func.count()).select_from(Skill))
    print(f"Added {added} new skills. Total skills in table: {total}")
finally:
    db.close()