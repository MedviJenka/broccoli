class MemoryStewardFlow:
    def kickoff(self, inputs: dict) -> dict:
        agent_name = inputs.get("agent_name", "unknown")
        source_text = inputs.get("source_text", "")

        if not source_text.strip():
            raise ValueError("source_text must not be empty")

        return {
            "agent_name": agent_name,
            "proposals": [],
        }
