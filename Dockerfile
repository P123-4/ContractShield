FROM node:20-alpine
WORKDIR /app
COPY index.html manifest.webmanifest service-worker.js server.mjs ./
COPY icons ./icons
COPY src ./src
ENV NODE_ENV=production
EXPOSE 4173
USER node
CMD ["node", "server.mjs"]
