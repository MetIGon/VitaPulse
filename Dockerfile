# VitaPulse — full-stack image for Railway (frontend + backend in one service)
FROM node:24-slim AS build

WORKDIR /app

# Install dependencies using the workspace lockfile
COPY package.json package-lock.json* ./
COPY frontend/package.json ./frontend/package.json
COPY backend/package.json ./backend/package.json
RUN npm ci --no-audit --no-fund || npm install --no-audit --no-fund

# Build the React/Vite PWA
COPY frontend ./frontend
RUN npm run build

# Runtime stage
FROM node:24-slim AS runtime

ENV NODE_ENV=production
ENV PORT=3000
ENV DATA_DIR=/data

WORKDIR /app

# Production dependencies only (workspaces)
COPY package.json package-lock.json* ./
COPY frontend/package.json ./frontend/package.json
COPY backend/package.json ./backend/package.json
RUN npm ci --omit=dev --no-audit --no-fund || npm install --omit=dev --no-audit --no-fund

# Application code + built PWA
COPY backend ./backend
COPY --from=build /app/frontend/dist ./frontend/dist

# SQLite database, PDF uploads and generated VAPID keys live here.
# On Railway attach a Volume with mount path /data.
RUN mkdir -p /data/uploads
VOLUME ["/data"]

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "backend/src/index.js"]
