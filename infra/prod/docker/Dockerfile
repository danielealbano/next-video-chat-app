ARG NODE_MAJOR_VERSION=20
ARG NODE_ENV

FROM node:${NODE_MAJOR_VERSION}-bookworm

ENV NODE_ENV=$NODE_ENV
ENV TZ="UTC"

RUN apt-get update && \
    apt-get install -y --no-install-recommends \
      ca-certificates \
      dumb-init \
      tzdata \
      && \
    rm -rf /var/lib/apt/lists/*

# Setup the web application
WORKDIR /app
COPY package.json package-lock.json /app/
RUN npm ci

# Copy everything else
COPY public /app/public
COPY src /app/src
COPY eslint.config.mjs next.config.ts tsconfig.json next-env.d.ts postcss.config.mjs /app/

# Disable telemetry and build the nextjs application
RUN npx next telemetry disable
RUN npm run build

ENTRYPOINT ["/usr/bin/dumb-init", "--"]
