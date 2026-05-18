from pydantic import BaseModel, Field


class HealthCheckResponse(BaseModel):
    status: str = "ok"
    service: str = "broccoli"


class MemoryProposalSchema(BaseModel):
    section_heading: str
    bullet_markdown: str


class MemoryStewardOutputSchema(BaseModel):
    agent_name: str
    proposals: list[MemoryProposalSchema] = Field(default_factory=list)


class AgentMemoryListResponseSchema(BaseModel):
    agent_names: list[str]


class MemoryCurateRequestSchema(BaseModel):
    agent_name: str
    source_text: str
    apply: bool = False


class MemoryCurateResponseSchema(BaseModel):
    result: MemoryStewardOutputSchema
    applied: bool
    memory_file_path: str | None = None


class MemoryScanResponseSchema(BaseModel):
    success: bool
    message: str


class UserSchema(BaseModel):
    id: str
