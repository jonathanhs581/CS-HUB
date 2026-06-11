FROM oven/bun:1

WORKDIR /app

COPY package.json bun.lock ./
COPY prisma ./prisma

RUN bun install --frozen-lockfile
RUN bun run prisma:generate

COPY . .

ENV NODE_ENV=production

RUN chown -R bun:bun /app
USER bun

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD bun -e "const res = await fetch('http://localhost:' + (process.env.PORT || 3001) + '/api/health'); process.exit(res.ok ? 0 : 1)"

CMD ["bun", "run", "start"]
