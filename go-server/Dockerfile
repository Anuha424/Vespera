# Stage 1: Build lightweight frontend bundle
FROM node:22-alpine AS frontend
WORKDIR /app
COPY package*.json ./
RUN npm ci --prefer-offline
COPY index.html tsconfig.json vite.config.ts firebase-applet-config.json ./
COPY src ./src
RUN npm run build

# Stage 2: Build static Go binary with embedded dist/
FROM golang:1.23-alpine AS backend
WORKDIR /go-server
COPY go-server/go.mod ./
RUN go mod download
COPY go-server/main.go ./
COPY --from=frontend /app/dist ./dist
RUN CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -ldflags="-s -w" -o vespera-server .

# Stage 3: Minimal scratch/distroless runtime (~18 MB total)
FROM gcr.io/distroless/static-debian12:nonroot
WORKDIR /app
COPY --from=backend /go-server/vespera-server /app/vespera-server
ENV PORT=3000
ENV VESPERA_DATA_DIR=/tmp/vespera-data
EXPOSE 3000
ENTRYPOINT ["/app/vespera-server"]
