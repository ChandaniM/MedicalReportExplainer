# Backend API image: Express + TypeScript, compiled to plain Node.
# Built and started by the project's docker-compose.yml (docker compose up --build).

# ---- Build: install every dependency and compile TypeScript ----
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npx tsc -p tsconfig.build.json

# ---- Run: production dependencies and compiled code only ----
FROM node:22-slim
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY --from=build /app/dist ./dist
# The knowledge-library job writes collected MedlinePlus pages here (mounted from Backend/knowledge).
RUN mkdir -p knowledge && chown node:node knowledge
USER node
EXPOSE 4000
CMD ["node", "dist/server.js"]
