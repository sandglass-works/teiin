# syntax=docker/dockerfile:1
# 画面のイメージ（`docker compose --profile app up --build` で使う）。文脈はリポジトリの頂点（lockfile がそこにあるため）。
# Alpine にしない: package.json の devEngines.runtime で pnpm が入れる Node は glibc 向けで、musl では起動できない。
FROM node:26.15.0-slim AS build
RUN npm install --global corepack@0.37.0 && corepack enable
WORKDIR /src
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY frontend/package.json frontend/
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile --filter frontend --ignore-scripts
COPY frontend frontend
RUN pnpm --filter frontend run build

FROM nginx:1.31-alpine
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /src/frontend/dist /usr/share/nginx/html
