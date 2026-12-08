
from contextlib import asynccontextmanager
from pathlib import Path
from fastapi.staticfiles import StaticFiles

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.routes.chat import router as chat_router

from backend.database import connect_database, check_database, client
from backend.routes.auth import router as auth_router
from backend.routes.projects import router as projects_router

from fastapi.responses import RedirectResponse
from fastapi.responses import FileResponse
from backend.routes.connections import router as connections_router

@asynccontextmanager
async def lifespan(app: FastAPI):
    connect_database()
    await check_database()

    print("BuildBuddy database connected.")

    yield

    from backend.database import client as database_client

    if database_client:
        await database_client.close()

    print("BuildBuddy database connection closed.")


app = FastAPI(
    title="BuildBuddy API",
    version="1.0.0",
    lifespan=lifespan
)

BASE_DIR = Path(__file__).resolve().parent.parent

FRONTEND_DIR = BASE_DIR / "frontend"

app.mount(
    "/frontend",
    StaticFiles(directory=FRONTEND_DIR),
    name="frontend"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://127.0.0.1:5500", "http://localhost:5500"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


app.include_router(auth_router)
app.include_router(projects_router)
app.include_router(chat_router)
app.include_router(connections_router)

@app.get("/")
async def root():
    return FileResponse(FRONTEND_DIR / "index.html")

@app.get("/health")
async def health():
    return {
        "status": "healthy"
    }
