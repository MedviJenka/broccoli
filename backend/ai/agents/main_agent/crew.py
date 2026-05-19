from crewai import Agent, Crew, Task
from crewai.project import CrewBase, agent, crew, task
from ai.agents.config import AgentInfrastructure
from ai.tools.claude_tool import ClaudeTool
from settings import Config


@CrewBase
class MainAgent(AgentInfrastructure):

    @agent
    def agent(self) -> Agent:
        return Agent(config=self.agents_config['agent'], llm=self.llm, tools=[ClaudeTool()], verbose=Config.VERBOSE)

    @task
    def claude_task(self, **kwargs) -> Task:
        return Task(config=self.tasks_config['claude_task'], **kwargs)

    @crew
    def crew(self) -> Crew:
        return Crew(agents=self.agents, tasks=self.tasks, verbose=Config.VERBOSE)


def main_agent(prompt: str) -> str:
    return MainAgent().crew().kickoff(inputs={'prompt': prompt}).raw


if __name__ == '__main__':
    main_agent("What is the capital of France?")
