import os
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from database import ensure_schema
import models  # noqa: F401  (registers tables)
from routers import auth, profile, picture, admin, recruiter, jobs

app = FastAPI(title="Skillora API")

# CORS Middleware
allowed_origins = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]
allowed_origins += [
    o.strip() for o in os.getenv("CORS_ORIGINS", "").split(",") if o.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(RequestValidationError)
async def validation_error_handler(request: Request, exc: RequestValidationError):
    """Return validation problems as one readable message in `detail`."""
    messages = []
    for error in exc.errors():
        field = " ".join(
            str(part) for part in error["loc"] if part not in ("body", "query")
        )
        message = error["msg"].removeprefix("Value error, ")
        messages.append(f"{field}: {message}" if field else message)

    return JSONResponse(
        status_code=422,
        content={"detail": "; ".join(messages) or "Invalid request"},
    )


ensure_schema()

app.include_router(auth.router)
app.include_router(profile.router)
app.include_router(picture.router)
app.include_router(admin.router)
app.include_router(recruiter.router)
app.include_router(jobs.router)


@app.get("/")
def home():
    return {
        "message": "Welcome to Skillora Backend!"
    }


@app.get("/health")
def health_check():
    return {
        "status": "API is running"
    }
