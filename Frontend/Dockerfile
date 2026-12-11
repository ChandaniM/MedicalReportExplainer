# Frontend image: the Vite build served by nginx, which also forwards /api to the backend
# container, so the login cookie belongs to the same site (no cross-site cookie problems).

# ---- Build the static site ----
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# Same-origin API: nginx forwards /api/* to the backend.
ARG VITE_API_BASE_URL=/api/v1
ARG VITE_MAX_FILE_SIZE_MB=10
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL VITE_MAX_FILE_SIZE_MB=$VITE_MAX_FILE_SIZE_MB
RUN npm run build

# ---- Serve it ----
FROM nginx:1.27-alpine
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
