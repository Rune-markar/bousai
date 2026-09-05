FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build:personal

FROM node:22-bookworm-slim
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4175
WORKDIR /app
COPY --from=build --chown=node:node /app /app
RUN mkdir -p /app/.data/accounts && chown -R node:node /app/.data
USER node
CMD ["npm", "run", "start:personal"]
