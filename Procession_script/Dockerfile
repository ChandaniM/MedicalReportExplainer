# Build context is the repo root (it needs shared/). See docker-compose.yml.
FROM python:3.11-slim AS base
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY Procession_script/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY shared ./shared
COPY Procession_script/worker ./worker

# `docker build --target test` runs lint, types and tests in the image.
FROM base AS test
COPY Procession_script/requirements-dev.txt Procession_script/pyproject.toml ./
RUN pip install --no-cache-dir -r requirements-dev.txt
COPY Procession_script/tests ./tests
COPY db/migrations ./db/migrations

FROM base AS runtime
RUN useradd --create-home worker
USER worker
CMD ["python", "-m", "worker.main"]
