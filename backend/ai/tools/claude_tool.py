import subprocess
from pathlib import Path
from crewai.tools import BaseTool
from typing import Type
from pydantic import BaseModel, Field


class ClaudeCommandInput(BaseModel):
    prompt: str = Field(..., description="The prompt or task to execute via Claude CLI")


class ClaudeTool(BaseTool):
    name: str = "Claude CLI Tool"
    description: str = (
        "Runs Claude CLI commands using the project's .claude configuration, "
        "enabling use of sub-agents defined in .claude/agents/ (e.g. code-reviewer)."
    )
    args_schema: Type[BaseModel] = ClaudeCommandInput

    def _run(self, prompt: str) -> str:
        project_root = self._find_project_root()
        result = subprocess.run(
            ["claude", "-p", prompt],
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
        return Path(__file__).resolve().parents[5]
