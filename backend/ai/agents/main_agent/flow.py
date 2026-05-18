from crewai.flow import start, listen, router, Flow
from pydantic import BaseModel, Field


class MainState(BaseModel):
    """Complete flow structure representation."""
    cache: str = Field(default='')



class MainFlow(Flow[MainState]):

    @start()
    def run_agents(self) -> None: ...

    @router(run_agents)
    def decision_point(self) -> str:
        return 'decision 1' if self.state == 'something' else 'decision 2'

    @listen('decision 1')
    def on_success(self) -> None: ...

    @listen('decision 2')
    def on_fail(self) -> None:
        """restart"""

    @router('decision 2')
    def on_decision(self) -> None: ...
