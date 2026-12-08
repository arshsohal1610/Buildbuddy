
import re
import secrets
import hashlib
import os

from datetime import datetime, timedelta, timezone

import bcrypt
from bson import ObjectId
from fastapi import APIRouter, HTTPException, Response, Cookie
from pydantic import BaseModel, Field

from backend.database import get_database

router = APIRouter(prefix="/api/auth", tags=["Authentication"])

SESSION_DAYS = 7
COOKIE_SECURE = os.getenv("COOKIE_SECURE", "false").lower() == "true"


class SignupRequest(BaseModel):
    name: str = Field(min_length=2, max_length=60)
    email: str
    password: str = Field(min_length=8, max_length=72)


class LoginRequest(BaseModel):
    email: str
    password: str

class ProfileUpdateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=60)
    headline: str = Field(default="", max_length=100)
    bio: str = Field(default="", max_length=500)
    skills: list[str] = Field(default_factory=list, max_length=30)
    interests: list[str] = Field(default_factory=list, max_length=30)
    looking_for: str = Field(default="", max_length=300)
    github: str = Field(default="", max_length=300)
    linkedin: str = Field(default="", max_length=300)
    portfolio: str = Field(default="", max_length=300)


def normalize_email(email: str) -> str:
    return email.strip().lower()


def hash_password(password: str) -> str:
    return bcrypt.hashpw(
        password.encode("utf-8"),
        bcrypt.gensalt()
    ).decode("utf-8")


def verify_password(password: str, hashed: str) -> bool:
    return bcrypt.checkpw(
        password.encode("utf-8"),
        hashed.encode("utf-8")
    )


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


@router.post("/signup", status_code=201)
async def signup(data: SignupRequest):
    db = get_database()

    name = data.name.strip()
    email = normalize_email(data.email)

    if not name:
        raise HTTPException(400, "Name cannot be empty")

    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        raise HTTPException(400, "Please enter a valid email")

    existing = await db.users.find_one({"email": email})

    if existing:
        raise HTTPException(409, "Email is already registered")

    user = {
        "name": name,
        "email": email,
        "password_hash": hash_password(data.password),
        "bio": "",
        "skills": [],
        "interests": [],
        "created_at": datetime.now(timezone.utc)
    }

    result = await db.users.insert_one(user)

    return {
        "message": "Account created successfully",
        "user_id": str(result.inserted_id)
    }


@router.post("/login")
async def login(data: LoginRequest, response: Response):
    db = get_database()
    email = normalize_email(data.email)

    user = await db.users.find_one({"email": email})

    if not user or not verify_password(
        data.password,
        user["password_hash"]
    ):
        raise HTTPException(401, "Invalid email or password")

    raw_token = secrets.token_urlsafe(32)
    token_hash = hash_token(raw_token)

    now = datetime.now(timezone.utc)
    expires_at = now + timedelta(days=SESSION_DAYS)

    await db.sessions.insert_one({
        "token_hash": token_hash,
        "user_id": str(user["_id"]),
        "created_at": now,
        "expires_at": expires_at
    })

    response.set_cookie(
        key="buildbuddy_session",
        value=raw_token,
        httponly=True,
        secure=COOKIE_SECURE,
        samesite="lax",
        max_age=SESSION_DAYS * 24 * 60 * 60,
        path="/"
    )

    return {
        "message": "Login successful",
        "user_id": str(user["_id"]),
        "name": user["name"]
    }


@router.get("/me")
async def get_me(
    buildbuddy_session: str | None = Cookie(default=None)
):
    if not buildbuddy_session:
        raise HTTPException(401, "Please log in")

    db = get_database()
    token_hash = hash_token(buildbuddy_session)

    session = await db.sessions.find_one({
        "token_hash": token_hash
    })

    if not session:
        raise HTTPException(401, "Session is invalid or expired")

    now = datetime.now(timezone.utc)
    expiry = session["expires_at"]

    if expiry.tzinfo is None:
        expiry = expiry.replace(tzinfo=timezone.utc)

    if expiry <= now:
        await db.sessions.delete_one({"_id": session["_id"]})
        raise HTTPException(401, "Session has expired")

    try:
        user_id = ObjectId(session["user_id"])
    except Exception:
        raise HTTPException(401, "Invalid session user")

    user = await db.users.find_one({"_id": user_id})

    if not user:
        raise HTTPException(401, "User no longer exists")

    return {
        "user_id": str(user["_id"]),
        "name": user["name"],
        "email": user["email"],
        "bio": user.get("bio", ""),
        "skills": user.get("skills", []),
        "interests": user.get("interests", []),
        "headline": user.get("headline", ""),
        "looking_for": user.get("looking_for", ""),
        "github": user.get("github", ""),
        "linkedin": user.get("linkedin", ""),
        "portfolio": user.get("portfolio", "")
    }


@router.put("/profile")
async def update_profile(
    data: ProfileUpdateRequest,
    response: Response,
    buildbuddy_session: str | None = Cookie(default=None)
):
    if not buildbuddy_session:
        raise HTTPException(status_code=401, detail="Not authenticated")

    db = get_database()

    session = await db.sessions.find_one({
        "token_hash": hash_token(buildbuddy_session)
    })

    if not session:
        raise HTTPException(status_code=401, detail="Invalid session")

    expires_at = session.get("expires_at")

    if not expires_at:
        raise HTTPException(status_code=401, detail="Session expired")

    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)

    if expires_at <= datetime.now(timezone.utc):
        await db.sessions.delete_one({"_id": session["_id"]})
        raise HTTPException(status_code=401, detail="Session expired")

    user_id = ObjectId(session["user_id"])

    name = data.name.strip()

    if len(name) < 2:
        raise HTTPException(
            status_code=422,
            detail="Name must contain at least 2 characters"
        )

    def clean_items(items):
        cleaned = []
        seen = set()

        for item in items:
            item = item.strip()

            if not item:
                continue

            if len(item) > 50:
                raise HTTPException(
                    status_code=422,
                    detail="Each skill or interest must be 50 characters or fewer"
                )

            key = item.casefold()

            if key not in seen:
                cleaned.append(item)
                seen.add(key)

        return cleaned

    skills = clean_items(data.skills)
    interests = clean_items(data.interests)

    profile_data = {
        "name": name,
        "headline": data.headline.strip(),
        "bio": data.bio.strip(),
        "skills": skills,
        "interests": interests,
        "looking_for": data.looking_for.strip(),
        "github": data.github.strip(),
        "linkedin": data.linkedin.strip(),
        "portfolio": data.portfolio.strip()
    }

    await db.users.update_one(
        {"_id": user_id},
        {"$set": profile_data}
    )

    user = await db.users.find_one({"_id": user_id})

    return {
        "message": "Profile updated successfully",
        "profile": {
            "user_id": str(user["_id"]),
            "name": user["name"],
            "email": user["email"],
            "headline": user.get("headline", ""),
            "bio": user.get("bio", ""),
            "skills": user.get("skills", []),
            "interests": user.get("interests", []),
            "looking_for": user.get("looking_for", ""),
            "github": user.get("github", ""),
            "linkedin": user.get("linkedin", ""),
            "portfolio": user.get("portfolio", "")
        }
    }


@router.post("/logout")
async def logout(
    response: Response,
    buildbuddy_session: str | None = Cookie(default=None)
):
    db = get_database()

    if buildbuddy_session:
        await db.sessions.delete_one({
            "token_hash": hash_token(buildbuddy_session)
        })

    response.delete_cookie(
        key="buildbuddy_session",
        path="/",
        httponly=True,
        secure=COOKIE_SECURE,
        samesite="lax"
    )

    return {"message": "Logged out successfully"}




@router.get("/users")
async def get_users(
    buildbuddy_session: str | None = Cookie(default=None)
):
    if not buildbuddy_session:
        raise HTTPException(401, "Please log in")

    db = get_database()

    session = await db.sessions.find_one({
        "token_hash": hash_token(buildbuddy_session)
    })

    if not session:
        raise HTTPException(401, "Session is invalid or expired")

    now = datetime.now(timezone.utc)
    expiry = session["expires_at"]

    if expiry.tzinfo is None:
        expiry = expiry.replace(tzinfo=timezone.utc)

    if expiry <= now:
        await db.sessions.delete_one({"_id": session["_id"]})
        raise HTTPException(401, "Session has expired")

    current_user_id = session["user_id"]

    cursor = db.users.find(
        {"_id": {"$ne": ObjectId(current_user_id)}},
        {
            "name": 1,
            "email": 1,
            "bio": 1,
            "skills": 1,
            "interests": 1,
            "created_at": 1
        }
    ).sort("created_at", -1)

    users = []

    async for user in cursor:
        users.append({
            "user_id": str(user["_id"]),
            "name": user.get("name", "BuildBuddy"),
            "email": user.get("email", ""),
            "bio": user.get("bio", ""),
            "skills": user.get("skills", []),
            "interests": user.get("interests", []),
            "created_at": user.get("created_at")
        })

    return {"users": users}
