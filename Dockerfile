FROM oven/bun:1-alpine

# Install system dependencies: yt-dlp for YouTube audio, ffmpeg for audio encoding
RUN apk add --no-cache yt-dlp ffmpeg python3

WORKDIR /app

# Install production dependencies only
COPY package.json bun.lockb ./
RUN bun install --frozen-lockfile --production

# Copy source — Bun runs TypeScript directly, no compile step needed
COPY src/ ./src/
COPY tsconfig.json ./

# data/ directory is mounted from a Fly.io Volume at /app/data
# It is NOT copied into the image

CMD ["bun", "run", "src/index.ts"]
