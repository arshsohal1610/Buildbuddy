
from datetime import datetime, timezone

from bson import ObjectId
from fastapi import APIRouter, HTTPException, Cookie
from pydantic import BaseModel, Field

from backend.database import get_database
from backend.routes.projects import get_current_user


router = APIRouter(
    prefix="/api/chat",
    tags=["Chat"]
)


# =========================================
# REQUEST MODELS
# =========================================

class ConversationCreate(BaseModel):
    recipient_id: str


class MessageCreate(BaseModel):
    content: str = Field(min_length=1, max_length=5000)


# =========================================
# SERIALIZATION
# =========================================

def serialize_message(message):
    created_at = message.get("created_at")

    if isinstance(created_at, datetime):
        created_at = created_at.isoformat()

    return {
        "id": str(message["_id"]),
        "conversation_id": message.get("conversation_id", ""),
        "sender_id": message.get("sender_id", ""),
        "content": message.get("content", ""),
        "created_at": created_at
    }


# =========================================
# CONVERSATION ACCESS VALIDATION
# =========================================

async def get_conversation_for_user(
    conversation_id: str,
    user_id: str
):
    if not ObjectId.is_valid(conversation_id):
        raise HTTPException(
            status_code=400,
            detail="Invalid conversation ID"
        )

    db = get_database()

    conversation = await db.conversations.find_one({
        "_id": ObjectId(conversation_id),
        "participant_ids": user_id
    })

    if not conversation:
        raise HTTPException(
            status_code=404,
            detail="Conversation not found"
        )

    return conversation


# =========================================
# START OR GET CONVERSATION
# =========================================

@router.post("/conversations", status_code=201)
async def create_conversation(
    data: ConversationCreate,
    buildbuddy_session: str | None = Cookie(default=None)
):
    user = await get_current_user(buildbuddy_session)

    db = get_database()

    recipient_id = data.recipient_id.strip()
    current_user_id = str(user["_id"])

    if not ObjectId.is_valid(recipient_id):
        raise HTTPException(
            status_code=400,
            detail="Invalid recipient ID"
        )

    if recipient_id == current_user_id:
        raise HTTPException(
            status_code=400,
            detail="You cannot start a conversation with yourself"
        )

    recipient = await db.users.find_one({
        "_id": ObjectId(recipient_id)
    })

    if not recipient:
        raise HTTPException(
            status_code=404,
            detail="Recipient not found"
        )

    participant_ids = sorted([
        current_user_id,
        recipient_id
    ])

    conversation = await db.conversations.find_one({
        "participant_ids": participant_ids
    })

    if not conversation:
        now = datetime.now(timezone.utc)

        conversation = {
            "participant_ids": participant_ids,
            "created_at": now,
            "updated_at": now,
            "last_message": None
        }

        result = await db.conversations.insert_one(
            conversation
        )

        conversation["_id"] = result.inserted_id

    return {
        "message": "Conversation ready",
        "conversation": {
            "id": str(conversation["_id"]),
            "participant_ids": conversation["participant_ids"]
        }
    }


# =========================================
# GET MY CONVERSATIONS
# =========================================

@router.get("/conversations")
async def get_my_conversations(
    buildbuddy_session: str | None = Cookie(default=None)
):
    user = await get_current_user(buildbuddy_session)

    db = get_database()

    user_id = str(user["_id"])

    print("CHAT GET - authenticated user:", user_id)
    print(
        "CHAT GET - conversation documents:",
        await db.conversations.count_documents({
            "participant_ids": user_id
        })
    )

    cursor = db.conversations.find({
        "participant_ids": user_id
    }).sort("updated_at", -1)

    cursor = db.conversations.find({
        "participant_ids": user_id
    }).sort("updated_at", -1)

    conversations = await cursor.to_list(length=100)

    results = []

    for conversation in conversations:
        other_user_id = next(
            (
                participant
                for participant in conversation["participant_ids"]
                if participant != user_id
            ),
            None
        )

        if not other_user_id or not ObjectId.is_valid(other_user_id):
            continue

        other_user = await db.users.find_one({
            "_id": ObjectId(other_user_id)
        })

        if not other_user:
            continue

        latest_message = await db.messages.find_one(
            {
                "conversation_id": str(conversation["_id"])
            },
            sort=[("created_at", -1)]
        )

        results.append({
            "id": str(conversation["_id"]),
            "other_user": {
                "id": str(other_user["_id"]),
                "name": other_user.get("name", "Builder"),
                "bio": other_user.get("bio", ""),
                "skills": other_user.get("skills", [])
            },
            "last_message": (
                serialize_message(latest_message)
                if latest_message else None
            ),
            "updated_at": conversation.get("updated_at")
        })

    return results


# =========================================
# GET CONVERSATION MESSAGES
# =========================================

@router.get("/conversations/{conversation_id}/messages")
async def get_messages(
    conversation_id: str,
    buildbuddy_session: str | None = Cookie(default=None)
):
    user = await get_current_user(buildbuddy_session)

    await get_conversation_for_user(
        conversation_id,
        str(user["_id"])
    )

    db = get_database()

    cursor = db.messages.find({
        "conversation_id": conversation_id
    }).sort("created_at", 1)

    messages = await cursor.to_list(length=500)

    return [
        serialize_message(message)
        for message in messages
    ]


# =========================================
# SEND MESSAGE
# =========================================

@router.post(
    "/conversations/{conversation_id}/messages",
    status_code=201
)
async def send_message(
    conversation_id: str,
    data: MessageCreate,
    buildbuddy_session: str | None = Cookie(default=None)
):
    user = await get_current_user(buildbuddy_session)

    user_id = str(user["_id"])

    conversation = await get_conversation_for_user(
        conversation_id,
        user_id
    )

    db = get_database()

    content = data.content.strip()

    if not content:
        raise HTTPException(
            status_code=400,
            detail="Message cannot be empty"
        )

    now = datetime.now(timezone.utc)

    message = {
        "conversation_id": conversation_id,
        "sender_id": user_id,
        "content": content,
        "created_at": now
    }

    result = await db.messages.insert_one(message)

    message["_id"] = result.inserted_id

    await db.conversations.update_one(
        {"_id": conversation["_id"]},
        {
            "$set": {
                "updated_at": now,
                "last_message": {
                    "sender_id": user_id,
                    "content": content,
                    "created_at": now
                }
            }
        }
    )

    return {
        "message": "Message sent",
        "data": serialize_message(message)
    }
