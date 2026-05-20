FROM node:18-alpine
WORKDIR /app

# Copy package files first to take advantage of Docker caching
COPY package*.json ./

# Clean install dependencies
RUN npm install --production

# Copy EVERYTHING else inside the backend folder (server.js, scripts, requirements, etc.)
COPY . .

EXPOSE 3000
CMD ["node", "server.js"]
