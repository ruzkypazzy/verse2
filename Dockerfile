# syntax=docker/dockerfile:1
FROM node:22-bookworm-slim AS node-deps
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install --no-audit --no-fund

FROM node:22-bookworm-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends \
      python3 python3-venv python3-pip libsndfile1 ffmpeg curl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

COPY --from=node-deps /app/node_modules /app/node_modules
COPY package.json package-lock.json* tsconfig.json ./
COPY src ./src
COPY web ./web
COPY sidecar ./sidecar
RUN npx tsc

RUN python3 -m venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH"
RUN pip install --no-cache-dir -r sidecar/requirements.txt

RUN cat > /app/start.sh <<'EOF'
#!/bin/bash
set -e
cd /app
uvicorn server:app --host 127.0.0.1 --port 8077 --app-dir sidecar &
SIDECAR_PID=$!
trap "kill -TERM $SIDECAR_PID 2>/dev/null || true" EXIT
for i in $(seq 1 40); do
  if curl -sSf http://127.0.0.1:8077/health > /dev/null 2>&1; then
    break
  fi
  sleep 1
done
exec node dist/server.js
EOF
RUN chmod +x /app/start.sh

ENV NODE_ENV=production \
    PORT=3000 \
    HOST=0.0.0.0 \
    SIDECAR_URL=http://127.0.0.1:8077 \
    DATA_DIR=./data \
    DB_PATH=./data/verse2.db
EXPOSE 3000
CMD ["/app/start.sh"]
