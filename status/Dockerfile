FROM node:22-alpine
WORKDIR /app
COPY server.mjs ./
COPY assets ./assets
RUN chmod 755 /app && chmod 644 /app/server.mjs && chmod -R a+rX /app/assets
USER node
EXPOSE 9055
HEALTHCHECK --interval=30s --timeout=3s CMD node -e "fetch('http://127.0.0.1:9055/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.mjs"]
