import asyncio
import logging
import subprocess
from contextlib import asynccontextmanager
from pathlib import Path
from typing import AsyncGenerator

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address

from broccoli import memory_store
from broccoli.auth import get_current_user
from broccoli.config import Config
from broccoli.database import UserDatabaseClient
from broccoli.memory_steward import MemoryStewardFlow
from broccoli.middleware import set_middleware
from broccoli.schemas import (
    AgentMemoryListResponseSchema,
    HealthCheckResponse,
    MemoryCurateRequestSchema,
    MemoryCurateResponseSchema,
    MemoryScanResponseSchema,
    MemoryStewardOutputSchema,
    UserSchema,
)

log = logging.getLogger("broccoli")
limiter = Limiter(key_func=get_remote_address)

_BACKEND_DIR = Path(__file__).resolve().parent

def _find_frontend() -> Path:
    # Docker: frontend mounted at /app/frontend
    docker_path = Path("/app/frontend")
    if docker_path.is_dir():
        return docker_path
    # Local dev: sibling directory
    return _BACKEND_DIR.parent.parent / "frontend"

_FRONTEND_DIR = _find_frontend()
MEMORY_UI_DIRECTORY = _FRONTEND_DIR / "dist"
SCANNER_DIRECTORY = _FRONTEND_DIR
API_PREFIX = f"/api/{Config.API_VERSION}/memory"


def _run_scan() -> None:
    try:
        result = subprocess.run(
            ["npm", "run", "scan"],
            cwd=SCANNER_DIRECTORY,
            check=True,
            capture_output=True,
            text=True,
        )
        log.info("startup scan: %s", result.stdout.strip().splitlines()[-1] if result.stdout else "done")
    except (subprocess.CalledProcessError, FileNotFoundError) as err:
        log.warning("startup scan failed (graph may be stale): %s", err)


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncGenerator[None, None]:
    await asyncio.get_running_loop().run_in_executor(None, _run_scan)
    log.info("broccoli ready — memory steward on %s", API_PREFIX)
    yield
    log.info("broccoli stopped")


app = FastAPI(
    title=f"Broccoli\nenv: {Config.APP_ENV}",
    description="AI memory graph and memory steward API",
    version=Config.API_VERSION,
    lifespan=lifespan,
    docs_url=f"{API_PREFIX}/docs",
    openapi_url=f"{API_PREFIX}/openapi.json",
    redoc_url=f"{API_PREFIX}/redoc",
)
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)


def _apply_proposals(output: MemoryStewardOutputSchema) -> str | None:
    proposals = output.proposals[: memory_store.MAX_BULLETS_PER_APPLY]
    if not proposals:
        return None
    memory_path: str | None = None
    for proposal in proposals:
        memory_path = memory_store.append_memory_bullet(
            agent_name=output.agent_name,
            section_heading=proposal.section_heading,
            bullet_markdown=proposal.bullet_markdown,
        )
    return memory_path


@app.get(f"{API_PREFIX}/health", response_model=HealthCheckResponse, tags=["Broccoli"])
async def health_check() -> dict:
    return HealthCheckResponse().model_dump()


@app.get(
    f"{API_PREFIX}/agents",
    response_model=AgentMemoryListResponseSchema,
    tags=["Broccoli"],
    dependencies=[Depends(get_current_user)],
)
async def list_memory_agents() -> AgentMemoryListResponseSchema:
    agent_names = memory_store.list_agent_memory_names()
    return AgentMemoryListResponseSchema(agent_names=agent_names)


@app.post(
    f"{API_PREFIX}/curate",
    response_model=MemoryCurateResponseSchema,
    tags=["Broccoli"],
    dependencies=[Depends(get_current_user)],
)
@limiter.limit("10/minute")
async def curate_agent_memory(
    request: Request,
    body: MemoryCurateRequestSchema,
    user: dict = Depends(get_current_user),
) -> MemoryCurateResponseSchema:
    user_id = user.get("id")
    if not user_id:
        raise HTTPException(status_code=401, detail="Missing user id")

    database_client = UserDatabaseClient(UserSchema(id=user_id))
    if database_client.get_current_api_usage >= Config.MAX_DAILY_LIMIT:
        raise HTTPException(status_code=429, detail="Daily request limit reached")

    agent_name = body.agent_name.strip()
    if agent_name not in memory_store.list_agent_memory_names():
        raise HTTPException(
            status_code=404,
            detail=f"No MEMORY.md found for agent {agent_name}",
        )

    try:
        loop = asyncio.get_running_loop()
        raw_result = await loop.run_in_executor(
            None,
            lambda: MemoryStewardFlow().kickoff(
                {
                    "agent_name": agent_name,
                    "source_text": body.source_text,
                }
            ),
        )
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    except Exception as error:
        log.error("memory steward failed: %s", error)
        raise HTTPException(status_code=500, detail="Memory curation failed") from error

    if not isinstance(raw_result, dict):
        raise HTTPException(status_code=500, detail="Unexpected flow response")

    output = MemoryStewardOutputSchema.model_validate(raw_result)
    memory_file_path: str | None = None
    applied = False
    if body.apply:
        memory_file_path = _apply_proposals(output)
        applied = memory_file_path is not None

    database_client.increment_daily_request()
    log.info("memory curate user=%s agent=%s apply=%s", user_id, agent_name, applied)

    return MemoryCurateResponseSchema(
        result=output,
        applied=applied,
        memory_file_path=memory_file_path,
    )


GRAPH_DATA_FILE = _FRONTEND_DIR / "src" / "data" / "graph.generated.json"

_ALLOWED_ROOTS = (
    Path.home() / ".claude",
    Path.home() / ".config" / ".claude",
)


def _validate_file_path(raw: str) -> Path:
    """Resolve and validate that a path is within an allowed ~/.claude subtree.

    Security: normalises the path (resolving symlinks / ..) before checking the
    allowed-root prefix so path-traversal strings like ../../etc/passwd are rejected.
    """
    resolved = Path(raw).expanduser().resolve()
    for root in _ALLOWED_ROOTS:
        try:
            resolved.relative_to(root.resolve())
            return resolved
        except ValueError:
            continue
    raise HTTPException(
        status_code=403,
        detail="File path is outside the permitted .claude directory tree",
    )


@app.put(f"{API_PREFIX}/file", tags=["Broccoli"])
async def update_memory_file(request: Request) -> dict:
    """Write new content to a memory file under ~/.claude/.

    Validates the file path is within the allowed directory tree before writing.
    """
    body = await request.json()
    file_path_raw: str | None = body.get("filePath")
    content: str | None = body.get("content")

    if not file_path_raw or content is None:
        raise HTTPException(status_code=422, detail="filePath and content are required")

    target = _validate_file_path(file_path_raw)

    if not target.is_file():
        raise HTTPException(status_code=404, detail="File not found")

    try:
        target.write_text(content, encoding="utf-8")
    except OSError as err:
        log.error("update_memory_file write failed: %s", err)
        raise HTTPException(status_code=500, detail="Failed to write file") from err

    log.info("update_memory_file: wrote %s (%d bytes)", target, len(content))
    return {"success": True, "filePath": str(target)}


@app.get(f"{API_PREFIX}/graph", tags=["Broccoli"])
async def get_graph_data() -> dict:
    if not GRAPH_DATA_FILE.is_file():
        raise HTTPException(status_code=404, detail="Graph data not generated yet. POST /scan first.")
    import json
    return json.loads(GRAPH_DATA_FILE.read_text())


@app.post(
    f"{API_PREFIX}/scan",
    response_model=MemoryScanResponseSchema,
    tags=["Broccoli"],
)
@limiter.limit("5/minute")
async def rescan_memory_graph(request: Request) -> MemoryScanResponseSchema:
    _ = request
    if not SCANNER_DIRECTORY.is_dir():
        raise HTTPException(status_code=500, detail="Memory ops directory missing")

    try:
        completed = await asyncio.get_running_loop().run_in_executor(
            None,
            lambda: subprocess.run(
                ["npm", "run", "scan"],
                cwd=SCANNER_DIRECTORY,
                check=True,
                capture_output=True,
                text=True,
            ),
        )
    except subprocess.CalledProcessError as error:
        log.error("memory scan failed: %s", error.stderr)
        raise HTTPException(status_code=500, detail="Graph scan failed") from error

    output_tail = completed.stdout.strip().splitlines()[-1] if completed.stdout else ""
    return MemoryScanResponseSchema(
        success=True,
        message=output_tail or "Graph scan completed",
    )


@app.get(f"{API_PREFIX}/export", tags=["Broccoli"])
async def export_graph_markdown() -> Response:
    """Export the graph as structured Markdown grouped by kind."""
    if not GRAPH_DATA_FILE.is_file():
        raise HTTPException(status_code=404, detail="Graph data not generated yet")

    import json

    data = json.loads(GRAPH_DATA_FILE.read_text())
    nodes = data.get("nodes", [])

    # Group by kind
    from collections import defaultdict

    by_kind: dict[str, list[dict]] = defaultdict(list)
    for node in nodes:
        by_kind[node.get("kind", "unknown")].append(node)

    lines: list[str] = ["# Broccoli Memory Export\n"]
    lines.append(f"Generated: {data.get('generated', '')}\n\n")

    kind_labels = {
        "agent-memory": "Agent Memory",
        "project-memory": "Project Memory",
        "agent-def": "Agent Definitions",
        "command": "Commands",
        "skill": "Skills",
    }

    for kind, kind_nodes in sorted(by_kind.items()):
        lines.append(f"## {kind_labels.get(kind, kind)}\n\n")
        for node in kind_nodes:
            label = node.get("label", "")
            file_path = node.get("filePath", "")
            body = node.get("bodyMarkdown", "")
            project_id = node.get("projectId", "")

            lines.append(f"### {label}\n\n")
            if file_path:
                lines.append(f"**File:** `{file_path}`  \n")
            if project_id:
                lines.append(f"**Project:** `{project_id}`  \n")
            if body:
                lines.append(f"\n{body}\n")
            lines.append("\n---\n\n")

    content = "".join(lines)
    return Response(
        content=content,
        media_type="text/markdown",
        headers={"Content-Disposition": "attachment; filename=broccoli-memory-export.md"},
    )


@app.get(f"{API_PREFIX}/activity", tags=["Broccoli"])
async def get_activity_feed() -> dict:
    """Return up to 50 recent git log entries for *.md files under ~/.claude/."""
    claude_dir = Path.home() / ".claude"
    if not claude_dir.is_dir():
        return {"entries": []}

    # Check if the directory is inside a git repo
    git_check = subprocess.run(
        ["git", "rev-parse", "--is-inside-work-tree"],
        cwd=claude_dir,
        capture_output=True,
        text=True,
    )
    if git_check.returncode != 0:
        return {"entries": []}

    try:
        result = subprocess.run(
            [
                "git", "log",
                "--format=%H|%an|%ae|%at|%s",
                "--diff-filter=ACMR",
                "--name-only",
                "-50",
                "--", "*.md",
            ],
            cwd=claude_dir,
            capture_output=True,
            text=True,
            timeout=15,
        )
    except subprocess.TimeoutExpired:
        return {"entries": []}

    if result.returncode != 0:
        return {"entries": []}

    entries = []
    current: dict | None = None
    for line in result.stdout.splitlines():
        if "|" in line and len(line.split("|")) == 5:
            if current is not None:
                entries.append(current)
            hash_, author, email, timestamp, message = line.split("|", 4)
            current = {
                "hash": hash_,
                "author": author,
                "email": email,
                "timestamp": int(timestamp),
                "message": message,
                "files": [],
            }
        elif line.strip() and current is not None:
            current["files"].append(line.strip())

    if current is not None:
        entries.append(current)

    return {"entries": entries[:50]}


if MEMORY_UI_DIRECTORY.is_dir():
    assets_directory = MEMORY_UI_DIRECTORY / "assets"
    if assets_directory.is_dir():
        app.mount("/assets", StaticFiles(directory=assets_directory), name="assets")

    @app.get("/")
    async def serve_dashboard_root() -> FileResponse:
        return FileResponse(MEMORY_UI_DIRECTORY / "index.html")

    @app.get("/{page_path:path}")
    async def serve_dashboard_spa(page_path: str) -> FileResponse:
        if page_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="Not found")
        asset_file = MEMORY_UI_DIRECTORY / page_path
        if asset_file.is_file():
            return FileResponse(asset_file)
        return FileResponse(MEMORY_UI_DIRECTORY / "index.html")


set_middleware(app=app)
