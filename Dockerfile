# Build the static site
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# The public address, such as https://example.com, for link previews.
ARG SITE_URL
RUN SITE_URL="$SITE_URL" npm run build

# Serve it with nginx, running as a non-root user on port 8080
FROM nginxinc/nginx-unprivileged:stable-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
