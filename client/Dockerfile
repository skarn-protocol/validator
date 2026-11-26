FROM node:22-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev
COPY *.mjs network.json ./
RUN chmod 755 /app && chmod 644 /app/*.mjs /app/network.json
ENTRYPOINT ["node", "manage.mjs"]
