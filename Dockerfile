FROM node:20-alpine

WORKDIR /app

# Required for Prisma 7 config during install/generate (.env is not copied into the image)
ENV DATABASE_URL="postgresql://postgres:postgres@db:5432/dan_cafe?schema=public"

COPY package.json package-lock.json ./
COPY prisma ./prisma
COPY prisma.config.ts ./
RUN npm ci

COPY . .

RUN npm run build

EXPOSE 3000

CMD ["sh", "-c", "npx prisma migrate deploy --config prisma/organization/prisma.config.ts && node dist/index.js"]