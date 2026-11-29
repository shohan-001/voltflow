# ==============================================================================
# VoltFlow API Server - Production Multi-Stage Dockerfile
# Base: Node.js 22 on Alpine Linux
# ==============================================================================

# ------------------------------------------------------------------------------
# Stage 1: Build Packages and Applications
# ------------------------------------------------------------------------------
FROM node:22-alpine AS builder

WORKDIR /app

# Copy root manifest and workspace package manifests for optimized layer caching
COPY package.json package-lock.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/api/package.json ./apps/api/

# Install all monorepo dependencies (including devDependencies required for compilation)
RUN npm ci

# Copy source trees for shared package and API application
COPY packages/shared ./packages/shared
COPY apps/api ./apps/api

# Build shared package first, followed by apps/api
RUN npm --workspace=@smartmeter/shared run build
RUN npm --workspace=@smartmeter/api run build

# ------------------------------------------------------------------------------
# Stage 2: Minimal Production Runtime
# ------------------------------------------------------------------------------
FROM node:22-alpine AS runner

WORKDIR /app

# Install wget for Docker HEALTHCHECK
RUN apk add --no-cache wget

# Set production environment variables
ARG GIT_COMMIT=unknown
ARG BUILD_TIME=unknown
ENV NODE_ENV=production
ENV PORT=4000
ENV GIT_COMMIT=$GIT_COMMIT
ENV BUILD_TIME=$BUILD_TIME

# Copy manifests
COPY package.json package-lock.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/api/package.json ./apps/api/

# Install only production dependencies
RUN npm ci --omit=dev

# Copy compiled artifacts from builder stage
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/packages/shared/src ./packages/shared/src
COPY --from=builder /app/apps/api/dist ./apps/api/dist

# Switch to non-root user for security
USER node

# Expose API port
EXPOSE 4000

# Health check verification
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://localhost:4000/healthz || exit 1

# Start Fastify server
CMD ["node", "apps/api/dist/index.js"]
