FROM python:3.12-slim

# System libraries required for OpenCV headless & NumPy/SciPy on Linux
RUN apt-get update && apt-get install -y --no-install-recommends \
    libglib2.0-0 \
    libgl1 \
    libgomp1 \
    && rm -rf /var/lib/apt/lists/*

# Hugging Face Spaces requires running containers as non-root uid=1000
RUN useradd -m -u 1000 user
USER user
ENV HOME=/home/user \
    PATH=/home/user/.local/bin:$PATH

WORKDIR $HOME/app

# Install Python dependencies first for optimal Docker layer caching
COPY --chown=user:user requirements.txt ./
RUN pip install --no-cache-dir --upgrade pip \
    && pip install --no-cache-dir -r requirements.txt

# Copy backend source & Alembic migrations
COPY --chown=user:user app ./app
COPY --chown=user:user alembic ./alembic
COPY --chown=user:user alembic.ini ./alembic.ini

# Create writable runtime directories for SQLite DB fallback & uploaded images
RUN mkdir -p $HOME/app/data $HOME/app/storage

# Hugging Face Spaces default runtime configuration (port 7860, open CORS for mobile app)
ENV APP_ENV=production \
    API_HOST=0.0.0.0 \
    API_PORT=7860 \
    PORT=7860 \
    CORS_ORIGINS=* \
    DATABASE_URL=sqlite:////home/user/app/data/billiards.db \
    LOCAL_STORAGE_DIR=/home/user/app/storage \
    PYTHONUNBUFFERED=1

EXPOSE 7860

CMD ["sh", "-c", "alembic upgrade head || true; exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-${API_PORT:-7860}} --workers 1"]
