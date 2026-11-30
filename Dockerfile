FROM node:24-alpine@sha256:116b800c3754b440ee0aa3ed2f20f5bf3d99a554bfd9adeea09ea8017f6e85f5
WORKDIR /app
COPY package.json server.js ./
COPY lib ./lib
COPY public ./public
ENV HOST=0.0.0.0 PORT=4317 DATA_DIR=/app/data
EXPOSE 4317
CMD ["node", "server.js"]
