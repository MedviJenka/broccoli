from crewai import LLM
from crewai.flow import start, listen, router, Flow
from pydantic import BaseModel, Field
from backend.ai.agents.main_agent.crew import main_agent


class MainState(BaseModel):
    prompt:         str = Field(default='')
    result:         str = Field(default='')
    iteration:      int = Field(default=0)
    max_iterations: int = Field(default=5)


class MainFlow(Flow[MainState]):

    def _run_once(self) -> None:
        self.state.result = main_agent(self.state.prompt)
        self.state.iteration += 1

    def _is_ok(self) -> bool:
        if not self.state.result.strip() or len(self.state.result) < 20:
            return False
        judge = LLM(model='anthropic/claude-haiku-4-5-20251001')
        verdict = judge.call([{
            "role": "user",
            "content": (
                f"Task: {self.state.prompt}\n"
                f"Answer: {self.state.result}\n"
                "Is this answer complete and satisfactory? Reply YES or NO only."
            ),
        }])

        return "YES" in str(verdict).upper()


    @start()
    def run_agents(self) -> None:
        self._run_once()

    @router(run_agents)
    def evaluate(self) -> str:
        if self._is_ok() or self.state.iteration >= self.state.max_iterations:
            return 'done'
        return 'retry'

    @listen('retry')
    def on_retry(self) -> None:
        self._run_once()

    @router(on_retry)
    def re_evaluate(self) -> str:
        if self._is_ok() or self.state.iteration >= self.state.max_iterations:
            return 'done'
        return 'retry'

    @listen('done')
    def on_done(self) -> str:
        return self.state.result


def run_flow(prompt: str, max_iterations: int = 5) -> str:
    return MainFlow().kickoff(inputs={'prompt': prompt, 'max_iterations': max_iterations})


run_flow('code review scan.ts and fix')