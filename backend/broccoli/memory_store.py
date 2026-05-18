from pathlib import Path

MAX_BULLETS_PER_APPLY: int = 20

_MEMORY_ROOT = Path(__file__).resolve().parent.parent / ".claude"


def _agent_memory_path(agent_name: str) -> Path:
    return _MEMORY_ROOT / agent_name / "MEMORY.md"


def list_agent_memory_names() -> list[str]:
    if not _MEMORY_ROOT.is_dir():
        return []
    return sorted(
        entry.name
        for entry in _MEMORY_ROOT.iterdir()
        if entry.is_dir() and (entry / "MEMORY.md").is_file()
    )


def append_memory_bullet(
    agent_name: str,
    section_heading: str,
    bullet_markdown: str,
) -> str:
    path = _agent_memory_path(agent_name)
    path.parent.mkdir(parents=True, exist_ok=True)

    existing = path.read_text() if path.is_file() else ""
    heading_line = f"## {section_heading}"

    if heading_line in existing:
        existing = existing.replace(
            heading_line,
            f"{heading_line}\n- {bullet_markdown}",
        )
    else:
        existing += f"\n{heading_line}\n- {bullet_markdown}\n"

    path.write_text(existing)
    return str(path)
