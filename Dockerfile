FROM node:24-slim

WORKDIR /app

COPY package.json tsconfig.json ./
COPY .actor ./.actor
COPY src ./src

# Install Apify SDK strictly at cloud build time so the repo keeps zero runtime dependencies.
RUN npm install --no-audit --no-fund --no-save apify@^3.4.0 \
  && chown -R node:node /app

USER node

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV ACTOR_WEB_SERVER_PORT=4370
ENV PORT=4370

EXPOSE 4370

CMD ["node", "src/apify-main.ts"]
