FROM node:22-bookworm-slim
WORKDIR /app
COPY admin/package.json admin/package-lock.json ./admin/
RUN npm ci --prefix admin --omit=dev && npm cache clean --force
COPY --chown=node:node admin ./admin
USER node
ENV NODE_ENV=production PORT=8770
EXPOSE 8770
CMD ["node", "admin/server.js"]
