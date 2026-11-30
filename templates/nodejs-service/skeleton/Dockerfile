FROM node:24-alpine
WORKDIR /app
COPY package.json ./
COPY src ./src
ENV PORT=3000
EXPOSE 3000
USER node
CMD ["node", "src/index.js"]
