import subprocess
import sys
from pathlib import Path
from crewai.tools import BaseTool
from typing import Type
from pydantic import BaseModel, Field, model_validator


def _list_claude_agents(project_root: Path) -> list[str]:
    agents_dir = project_root / ".claude" / "agents"
    if not agents_dir.is_dir():
        return []
    return [p.stem for p in agents_dir.glob("*.md")]


class ClaudeCommandInput(BaseModel):
    prompt: str = Field(..., description="The task or prompt to execute via Claude CLI")
    agent_name: str = Field(
        default="",
        description="Optional: name of a specific .claude/agents/ sub-agent to invoke (e.g. 'code-reviewer'). Leave empty to let Claude route automatically.",
    )


class ClaudeTool(BaseTool):
    name: str = "Claude CLI Tool"
    description: str = "Runs tasks through Claude CLI using sub-agents defined in .claude/agents/."
    args_schema: Type[BaseModel] = ClaudeCommandInput

    @model_validator(mode="after")
    def _set_description(self) -> "ClaudeTool":
        root = self._find_project_root()
        agents = _list_claude_agents(root)
        agent_list = ", ".join(agents) if agents else "none found"
        self.description = (
            f"Runs tasks through Claude CLI using sub-agents in .claude/agents/. "
            f"Available agents: [{agent_list}]. "
            f"Specify agent_name to target a specific agent, or leave empty for automatic routing."
        )
        return self

    def _run(self, prompt: str, agent_name: str = "") -> str:
        full_prompt = f"Use the {agent_name} agent to handle this: {prompt}" if agent_name else prompt
        project_root = self._find_project_root()
        # On Windows, .cmd wrappers (npm CLI tools) need cmd.exe to execute
        cmd = ["cmd.exe", "/c", "claude", "-p", "--dangerously-skip-permissions", full_prompt] if sys.platform == "win32" else ["claude", "-p", full_prompt]
        result = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            cwd=str(project_root),
            timeout=120,
        )
        return f"Error: {result.stderr.strip()}" if result.returncode != 0 else result.stdout.strip()

    @staticmethod
    def _find_project_root() -> Path:
        for parent in Path(__file__).resolve().parents:
            if (parent / ".claude").is_dir():
                return parent
        return Path(__file__).resolve().parents[4]
