
import hashlib
from datetime import datetime, timezone

from bson import ObjectId
from fastapi import APIRouter, HTTPException, Cookie
from pydantic import BaseModel, Field

from backend.database import get_database


router = APIRouter(
    prefix="/api/projects",
    tags=["Projects"]
)


# =========================================
# PROJECT REQUEST MODEL
# =========================================

class ProjectCreate(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    description: str = Field(min_length=10, max_length=2000)
    team_size: int = Field(ge=1, le=100)
    skills: list[str] = Field(default_factory=list, max_length=20)
    category: str = Field(min_length=2, max_length=60)


# =========================================
# AUTHENTICATE CURRENT USER
# =========================================

async def get_current_user(
    buildbuddy_session: str | None
):
    if not buildbuddy_session:
        raise HTTPException(
            status_code=401,
            detail="Please log in"
        )

    db = get_database()

    if db is None:
        raise HTTPException(
            status_code=500,
            detail="Database is not connected"
        )

    token_hash = hashlib.sha256(
        buildbuddy_session.encode("utf-8")
    ).hexdigest()

    session = await db.sessions.find_one({
        "token_hash": token_hash
    })

    if not session:
        raise HTTPException(
            status_code=401,
            detail="Session is invalid or expired"
        )

    expiry = session.get("expires_at")

    if not expiry:
        raise HTTPException(
            status_code=401,
            detail="Session expiry is missing"
        )

    if expiry.tzinfo is None:
        expiry = expiry.replace(tzinfo=timezone.utc)

    now = datetime.now(timezone.utc)

    if expiry <= now:
        await db.sessions.delete_one({
            "_id": session["_id"]
        })

        raise HTTPException(
            status_code=401,
            detail="Session has expired"
        )

    try:
        user_id = ObjectId(session["user_id"])
    except Exception:
        raise HTTPException(
            status_code=401,
            detail="Invalid session user"
        )

    user = await db.users.find_one({
        "_id": user_id
    })

    if not user:
        raise HTTPException(
            status_code=401,
            detail="User not found"
        )

    return user


# =========================================
# PROJECT RESPONSE FORMAT
# =========================================

def serialize_project(project):
    created_at = project.get("created_at")

    if isinstance(created_at, datetime):
        created_at = created_at.isoformat()

    return {
        "id": str(project["_id"]),
        "name": project.get("name", ""),
        "description": project.get("description", ""),
        "team_size": project.get("team_size", 1),
        "skills": project.get("skills", []),
        "category": project.get("category", "General"),
        "creator_id": project.get("creator_id", ""),
        "creator_name": project.get("creator_name", "Builder"),
        "created_at": created_at
    }


# =========================================
# CREATE PROJECT
# =========================================

@router.post("/", status_code=201)
async def create_project(
    data: ProjectCreate,
    buildbuddy_session: str | None = Cookie(default=None)
):
    user = await get_current_user(buildbuddy_session)

    db = get_database()

    name = data.name.strip()
    description = data.description.strip()
    category = data.category.strip()

    skills = list(dict.fromkeys(
        skill.strip()
        for skill in data.skills
        if skill.strip()
    ))

    if not name:
        raise HTTPException(
            status_code=400,
            detail="Project name cannot be empty"
        )

    if not description:
        raise HTTPException(
            status_code=400,
            detail="Project description cannot be empty"
        )

    if not category:
        raise HTTPException(
            status_code=400,
            detail="Project category cannot be empty"
        )

    if not skills:
        raise HTTPException(
            status_code=400,
            detail="Add at least one required skill"
        )

    if len(skills) > 20:
        raise HTTPException(
            status_code=400,
            detail="Maximum 20 skills allowed"
        )

    project = {
        "name": name,
        "description": description,
        "team_size": data.team_size,
        "skills": skills,
        "category": category,
        "creator_id": str(user["_id"]),
        "creator_name": user.get("name", "Builder"),
        "created_at": datetime.now(timezone.utc)
    }

    result = await db.projects.insert_one(project)

    project["_id"] = result.inserted_id

    return {
        "message": "Project created successfully",
        "project": serialize_project(project)
    }


# =========================================
# GET MY PROJECTS
# =========================================

@router.get("/mine")
async def get_my_projects(
    buildbuddy_session: str | None = Cookie(default=None)
):
    user = await get_current_user(buildbuddy_session)

    db = get_database()

    cursor = db.projects.find({
        "creator_id": str(user["_id"])
    }).sort("created_at", -1)

    projects = await cursor.to_list(length=100)

    return [
        serialize_project(project)
        for project in projects
    ]


# =========================================
# GET PUBLIC PROJECTS
# =========================================

@router.get("/public")
async def get_public_projects(
    buildbuddy_session: str | None = Cookie(default=None)
):
    await get_current_user(buildbuddy_session)

    db = get_database()

    cursor = db.projects.find().sort(
        "created_at", -1
    )

    projects = await cursor.to_list(length=100)

    return [
        serialize_project(project)
        for project in projects
    ]
