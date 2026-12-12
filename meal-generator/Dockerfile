# One image: Express API + the built React app on the same port.
# Build:  docker build -t meal-generator .
# Run:    docker run -p 5000:5000 -e MONGO_URI="<atlas uri>" meal-generator

# ---- 1. build the frontend ----
FROM node:22-alpine AS frontend
WORKDIR /app/frontend
COPY frontend/package.json ./
RUN npm install --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# ---- 2. backend + static files ----
FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY backend/package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY backend/server.js backend/schemas.js backend/seed.js backend/mock-data.json ./
COPY --from=frontend /app/frontend/dist ./public
USER node
EXPOSE 5000
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://localhost:5000/api/health || exit 1
CMD ["node", "server.js"]
