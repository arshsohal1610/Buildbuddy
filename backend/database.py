
import os
from pathlib import Path
from dotenv import load_dotenv
from pymongo import AsyncMongoClient

ENV_PATH = Path(__file__).resolve().parent / ".env"

load_dotenv(ENV_PATH)

MONGODB_URI = os.getenv("MONGODB_URI")
DATABASE_NAME = os.getenv("DATABASE_NAME", "buildbuddy")

client = None
database = None


def connect_database():
    global client, database

    if not MONGODB_URI:
        raise ValueError("MongoDB URI is missing in .env")

    client = AsyncMongoClient(MONGODB_URI)
    database = client[DATABASE_NAME]

    return database


async def check_database():
    await client.admin.command("ping")


def get_database():
    return database
