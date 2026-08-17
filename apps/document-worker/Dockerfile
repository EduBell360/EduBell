# EduBell document-processing worker
# Dockerized, independently deployable/scalable per spec §24.
FROM python:3.11-slim AS base

# System deps for Pillow (image processing), PDF handling, and libheif (HEIC).
RUN apt-get update && apt-get install -y --no-install-recommends \
    libjpeg62-turbo-dev \
    zlib1g-dev \
    libheif1 \
    poppler-utils \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY pyproject.toml ./
RUN pip install --no-cache-dir --upgrade pip \
    && pip install --no-cache-dir .[ocr,ai,azure,storage]

# Bake the PaddleOCR model download into the image at build time so cold
# starts never hit the network mid-request (spec §65 cost optimization —
# also avoids surprise latency on first real document).
RUN python -c "from paddleocr import PaddleOCR; PaddleOCR(lang='en', use_angle_cls=True)" || true

COPY src ./src
COPY tests ./tests

ENV PYTHONUNBUFFERED=1
CMD ["python", "-m", "src.main"]
