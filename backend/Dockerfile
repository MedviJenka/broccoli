FROM python:3.12-slim

WORKDIR /app

# System deps: curl for healthcheck
RUN apt-get update && apt-get install -y --no-install-recommends curl \
    && apt-get clean && rm -rf /var/lib/apt/lists/*

# Node 22 for the scanner (Debian repos only have v18)
COPY --from=node:22-slim /usr/local/bin/node /usr/local/bin/node
COPY --from=node:22-slim /usr/local/bin/npx /usr/local/bin/npx
COPY --from=node:22-slim /usr/local/lib/node_modules /usr/local/lib/node_modules
RUN ln -sf /usr/local/lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm

# Install uv
COPY --from=ghcr.io/astral-sh/uv:latest /uv /usr/local/bin/uv

# Python deps
COPY pyproject.toml ./
RUN uv sync --no-dev --no-install-project

# Python package
COPY broccoli/ broccoli/
RUN uv sync --no-dev

# Scanner — frontend/ mounted via compose.yaml volume at /app/frontend

ENV PYTHONUNBUFFERED=1
ENV HOME=/root
ENV PATH="/app/.venv/bin:$PATH"

EXPOSE 9090
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s \
  CMD curl -f http://localhost:9090/api/v1/memory/health || exit 1
CMD ["uvicorn", "broccoli.memory_service:app", "--host", "0.0.0.0", "--port", "9090"]
