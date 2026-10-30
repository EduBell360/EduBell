# EduBell document-processing worker
# Dockerized, independently deployable/scalable per spec §24.
FROM python:3.11-slim AS base

# System deps for Pillow (image processing), PDF handling, libheif (HEIC),
# and libGL/libglib/libgomp: opencv-python and paddle's own compiled core
# (both pulled in transitively by paddleocr/paddlex) dlopen() these at import
# time and fail with "libGL.so.1"/"libgomp.so.1: cannot open shared object
# file" without them -- see paddle_ocr_provider.py's OCRInitializationError
# comment for how a missing-library ImportError here cascades into a much
# more confusing "PDX has already been initialized" error on every later
# attempt in the same process.
RUN apt-get update && apt-get install -y --no-install-recommends \
    libjpeg62-turbo-dev \
    zlib1g-dev \
    libheif1 \
    poppler-utils \
    libgl1 \
    libglib2.0-0 \
    libgomp1 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY pyproject.toml ./
RUN pip install --no-cache-dir --upgrade pip \
    && pip install --no-cache-dir .[ocr,ai,azure,storage]

# Bake the PaddleOCR model download into the image at build time so cold
# starts never hit the network mid-request (spec §65 cost optimization —
# also avoids surprise latency on first real document). No `|| true` here on
# purpose: a failure at this exact step is what silently shipped a
# libGL.so.1-less image to production once already (the runtime container
# never re-attempts a clean import after a failed one -- see
# OCRInitializationError) -- this must fail the build, not fail the user later.
RUN python -c "from paddleocr import PaddleOCR; PaddleOCR(lang='en', use_angle_cls=True)"

COPY src ./src
COPY tests ./tests

ENV PYTHONUNBUFFERED=1
CMD ["python", "-m", "src.main"]
