FROM oven/bun:1

WORKDIR /app

COPY package.json bun.lock ./
COPY prisma ./prisma

RUN bun install --frozen-lockfile
RUN bun run prisma:generate

COPY . .

ENV NODE_ENV=production

CMD ["bun", "run", "start"]
