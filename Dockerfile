# Clinical-Note ⇄ FHIR Reconciliation Agent — container image.
#
# Local build + run:
#   docker build -t reconciliation-agent .
#   docker run --rm -p 8001:8001 --env-file .env reconciliation-agent

FROM node:20-slim AS builder

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

# ── Production image ──────────────────────────────────────────────────────────
FROM node:20-slim

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY --from=builder /app/dist ./dist

ENV PORT=8001

CMD ["node", "dist/healthcare_agent/server.js"]
