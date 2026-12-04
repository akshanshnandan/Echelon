FROM node:24-bookworm-slim AS frontend
WORKDIR /build/web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build
RUN npm run build:online

FROM python:3.14-slim-bookworm
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY requirements-web.txt requirements-onnx-runtime.txt ./
RUN apt-get update && apt-get install -y --no-install-recommends libstdc++6 && rm -rf /var/lib/apt/lists/*
ARG ECHELON_WITH_ONNX=0
RUN if [ "$ECHELON_WITH_ONNX" = "1" ]; then \
      pip install --no-cache-dir -r requirements-onnx-runtime.txt; \
    else \
      pip install --no-cache-dir -r requirements-web.txt; \
    fi
COPY echelon/ ./echelon/
COPY examples/ ./examples/
COPY models/command-ppo-b-seed1-8k.onnx ./models/
COPY models/command-ppo-fixed-seed1-50k.onnx models/command-ppo-mixed-seed1-50k.onnx ./models/
COPY --from=frontend /build/web/dist/ ./web/dist/
COPY --from=frontend /build/web/dist-online/ ./web/dist-online/
COPY --from=frontend /usr/local/bin/node /usr/local/bin/node
ENV ECHELON_START_PYTHON=1 PORT=10000
EXPOSE 10000
CMD ["node", "web/dist-online/server.js"]
