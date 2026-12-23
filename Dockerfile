# DjongJS zero-dependency production container
# Uses Node.js 22 native runtime with zero npm install required.

FROM node:22-alpine

ENV DJONG_ENV=production \
    NODE_ENV=production \
    PORT=3000

WORKDIR /app

# Copy framework source and example application
COPY package.json ./
COPY src ./src
COPY bin ./bin
COPY examples/todo-live ./examples/todo-live

# Ensure the built-in non-root node user owns the application directory
RUN chown -R node:node /app

USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/__djong/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "examples/todo-live/app.js"]
