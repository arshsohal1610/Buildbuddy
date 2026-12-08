
from datetime import datetime, timezone

from bson import ObjectId
from fastapi import APIRouter, HTTPException, Cookie

from backend.database import get_database
from backend.routes.projects import get_current_user


router = APIRouter(
    prefix="/api/connections",
    tags=["Connections"]
)


# =========================================
# SEND CONNECTION REQUEST
# =========================================

@router.post("/request/{recipient_id}", status_code=201)
async def send_connection_request(
    recipient_id: str,
    buildbuddy_session: str | None = Cookie(default=None)
):
    user = await get_current_user(buildbuddy_session)
    db = get_database()

    sender_id = str(user["_id"])

    if not ObjectId.is_valid(recipient_id):
        raise HTTPException(status_code=400, detail="Invalid user ID")

    recipient_id = str(ObjectId(recipient_id))

    if sender_id == recipient_id:
        raise HTTPException(status_code=400, detail="You cannot connect with yourself")

    recipient = await db.users.find_one({"_id": ObjectId(recipient_id)})

    if not recipient:
        raise HTTPException(status_code=404, detail="User not found")

    existing = await db.connections.find_one({
        "$or": [
            {"requester_id": sender_id, "recipient_id": recipient_id},
            {"requester_id": recipient_id, "recipient_id": sender_id}
        ]
    })

    if existing:
        status = existing.get("status")

        if status == "accepted":
            raise HTTPException(status_code=409, detail="You are already connected")

        if status == "pending":
            raise HTTPException(status_code=409, detail="A connection request already exists")

        if status == "rejected":
            raise HTTPException(status_code=409, detail="A previous request was rejected")

    connection = {
        "requester_id": sender_id,
        "recipient_id": recipient_id,
        "status": "pending",
        "created_at": datetime.now(timezone.utc),
        "updated_at": datetime.now(timezone.utc)
    }

    result = await db.connections.insert_one(connection)

    return {
        "message": "Connection request sent",
        "connection_id": str(result.inserted_id),
        "status": "pending"
    }


# =========================================
# GET INCOMING REQUESTS
# =========================================

@router.get("/incoming")
async def get_incoming_requests(
    buildbuddy_session: str | None = Cookie(default=None)
):
    user = await get_current_user(buildbuddy_session)
    db = get_database()

    cursor = db.connections.find({
        "recipient_id": str(user["_id"]),
        "status": "pending"
    }).sort("created_at", -1)

    requests = await cursor.to_list(length=200)

    results = []

    for request in requests:
        sender = await db.users.find_one(
            {"_id": ObjectId(request["requester_id"])},
            {"name": 1, "email": 1, "bio": 1, "skills": 1}
        )

        if sender:
            results.append({
                "request_id": str(request["_id"]),
                "user_id": str(sender["_id"]),
                "name": sender.get("name", "Builder"),
                "email": sender.get("email", ""),
                "bio": sender.get("bio", ""),
                "skills": sender.get("skills", []),
                "status": request["status"]
            })

    return results


# =========================================
# GET OUTGOING REQUESTS
# =========================================

@router.get("/outgoing")
async def get_outgoing_requests(
    buildbuddy_session: str | None = Cookie(default=None)
):
    user = await get_current_user(buildbuddy_session)
    db = get_database()

    cursor = db.connections.find({
        "requester_id": str(user["_id"]),
        "status": "pending"
    }).sort("created_at", -1)

    requests = await cursor.to_list(length=200)

    return [
        {
            "user_id": request["recipient_id"],
            "status": request["status"]
        }
        for request in requests
    ]


# =========================================
# ACCEPT / REJECT REQUEST
# =========================================

@router.patch("/{connection_id}/{action}")
async def respond_to_request(
    connection_id: str,
    action: str,
    buildbuddy_session: str | None = Cookie(default=None)
):
    user = await get_current_user(buildbuddy_session)
    db = get_database()

    if action not in ["accept", "reject"]:
        raise HTTPException(status_code=400, detail="Action must be accept or reject")

    if not ObjectId.is_valid(connection_id):
        raise HTTPException(status_code=400, detail="Invalid connection ID")

    request = await db.connections.find_one({
        "_id": ObjectId(connection_id),
        "recipient_id": str(user["_id"]),
        "status": "pending"
    })

    if not request:
        raise HTTPException(
            status_code=404,
            detail="Pending connection request not found"
        )

    new_status = "accepted" if action == "accept" else "rejected"

    await db.connections.update_one(
        {"_id": request["_id"]},
        {
            "$set": {
                "status": new_status,
                "updated_at": datetime.now(timezone.utc)
            }
        }
    )

    return {
        "message": f"Connection request {new_status}",
        "status": new_status
    }


# =========================================
# GET ACCEPTED CONNECTIONS
# =========================================

@router.get("/mine")
async def get_my_connections(
    buildbuddy_session: str | None = Cookie(default=None)
):
    user = await get_current_user(buildbuddy_session)
    db = get_database()

    user_id = str(user["_id"])

    cursor = db.connections.find({
        "status": "accepted",
        "$or": [
            {"requester_id": user_id},
            {"recipient_id": user_id}
        ]
    })

    connections = await cursor.to_list(length=500)

    results = []

    for connection in connections:
        buddy_id = (
            connection["recipient_id"]
            if connection["requester_id"] == user_id
            else connection["requester_id"]
        )

        buddy = await db.users.find_one(
            {"_id": ObjectId(buddy_id)},
            {"name": 1, "email": 1, "bio": 1, "skills": 1}
        )

        if buddy:
            results.append({
                "connection_id": str(connection["_id"]),
                "user_id": str(buddy["_id"]),
                "name": buddy.get("name", "Builder"),
                "email": buddy.get("email", ""),
                "bio": buddy.get("bio", ""),
                "skills": buddy.get("skills", []),
                "status": "accepted"
            })

    return results
