ARG ENGINE=torch
FROM python:3.12-slim AS base
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends gcc libc6-dev libgomp1 && rm -rf /var/lib/apt/lists/*

FROM base AS torch
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
ENV ENGINE=torch

FROM base AS vllm
RUN apt-get update && apt-get install -y --no-install-recommends libnuma1 libglib2.0-0 libgl1 && rm -rf /var/lib/apt/lists/*
COPY requirements-vllm.txt .
RUN pip install --no-cache-dir -r requirements-vllm.txt
ENV ENGINE=vllm

FROM torch AS nf4
RUN pip install --no-cache-dir bitsandbytes==0.51.0

FROM ${ENGINE} AS judge
RUN useradd --create-home --uid 10001 judge
ENV HF_HUB_OFFLINE=1 HF_HUB_DISABLE_TELEMETRY=1 TRANSFORMERS_VERBOSITY=error PYTHONDONTWRITEBYTECODE=1
COPY service.py model.py pooling.py stream.py posts.py prompts.py seen_format.py ./
USER judge
EXPOSE 8080
HEALTHCHECK --start-period=10m --timeout=4s CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8080/health',timeout=3)"
CMD ["python", "service.py"]
