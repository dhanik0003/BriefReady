FROM node:22-bookworm-slim AS base
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
COPY packages/contracts/package.json packages/contracts/package.json
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY --chown=node:node . .
RUN chown -R node:node /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS backend
RUN npm run build -w backend
ENV NODE_ENV=production PORT=4000
USER node
EXPOSE 4000
CMD ["npm", "run", "start", "-w", "backend"]

FROM base AS frontend
ARG BACKEND_URL=http://backend:4000
ENV BACKEND_URL=${BACKEND_URL}
RUN npm run build -w frontend
ENV NODE_ENV=production PORT=3000
USER node
EXPOSE 3000
CMD ["npm", "run", "start", "-w", "frontend"]
