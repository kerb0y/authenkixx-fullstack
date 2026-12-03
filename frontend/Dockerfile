# Frontend Dockerfile: build with Vite, then serve dist/ with a tiny
# Node static server (frontend/serve-dist.cjs, no extra dependency).
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-alpine
WORKDIR /app
COPY --from=build /app/dist ./dist
COPY serve-dist.cjs ./
ENV NODE_ENV=production
EXPOSE 4173
CMD ["node", "serve-dist.cjs"]
