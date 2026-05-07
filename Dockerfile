FROM node:20-alpine AS frontend-build
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm install
COPY frontend/ ./
RUN npm run build

FROM node:20-alpine
WORKDIR /app
COPY backend/package*.json ./
RUN npm install --production
COPY backend/src ./src
COPY --from=frontend-build /app/frontend/dist ./public

ENV PORT=3001
ENV NODE_ENV=production
EXPOSE 3001

CMD ["node", "src/server.js"]
