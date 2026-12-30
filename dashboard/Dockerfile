# Stage 1: Build Next.js application
FROM node:24-alpine AS builder

WORKDIR /app

# Copy package files first for better layer caching
COPY package*.json ./

# The build needs the devDependencies (Tailwind, TypeScript)
RUN npm ci --include=dev

# Copy remaining source files
COPY . .

# Baked into the build, so none of these may be a secret.
# NEXT_PUBLIC_API_URL is the address of the API as seen from this container.
ARG NEXT_PUBLIC_API_URL=http://localhost:3002
ARG NEXT_PUBLIC_DISCORD_CLIENT_ID=""
ARG NEXT_PUBLIC_DASHBOARD_URL=http://localhost:20082
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL} \
    NEXT_PUBLIC_DISCORD_CLIENT_ID=${NEXT_PUBLIC_DISCORD_CLIENT_ID} \
    NEXT_PUBLIC_DASHBOARD_URL=${NEXT_PUBLIC_DASHBOARD_URL}

# Build Next.js application
RUN npm run build

# Stage 2: Production image
FROM node:24-alpine

WORKDIR /app

# Set environment to production
ENV NODE_ENV=production

# Copy package files
COPY package*.json ./

# Install only production dependencies
RUN npm ci --omit=dev

# Copy built application from builder
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/public ./public
COPY --from=builder /app/next.config.ts ./

# Expose the port Next.js runs on
EXPOSE 20082

# Start Next.js in production mode
CMD ["npm", "start"]
