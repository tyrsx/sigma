FROM node:lts-alpine

WORKDIR /app

# Pasang dependensi lebih dulu agar cache Docker efisien
COPY package*.json ./
RUN npm ci --omit=dev

# Salin seluruh kode aplikasi
COPY . .

ENV NODE_ENV=production
EXPOSE 3000

CMD ["node", "server.js"]