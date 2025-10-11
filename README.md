# Video Chat App

A real-time video conferencing application built with Next.js 15 and WebRTC, featuring AI-powered background blur and room-based video calls.

## Features

- 🎥 **Peer-to-peer video calls** using WebRTC
- 🚪 **Room-based meetings** with unique room IDs
- 🎨 **AI background blur** powered by MediaPipe
- 🔐 **Simple authentication** system
- 🌐 **TURN/STUN server** support for NAT traversal
- ⚡ **Real-time signaling** via Server-Sent Events (SSE)
- 🎯 **Redis-backed** session and event management
- 📱 **Responsive design** with Tailwind CSS

## Tech Stack

- **Frontend:** Next.js 15 (App Router), React 19, TypeScript
- **Styling:** Tailwind CSS 4
- **Video:** WebRTC, MediaPipe Tasks Vision
- **Backend:** Next.js API Routes
- **Storage:** Redis (via ioredis)
- **Infrastructure:** Docker Compose, Coturn (TURN server)

## Prerequisites

Before you begin, ensure you have the following installed:

- Node.js 20+ and npm
- Docker and Docker Compose
- OpenSSL (for generating TURN server certificates)

## Quick Start

### 1. Clone the repository

```bash
git clone <repository-url>
cd video-chat-app
```

### 2. Install dependencies

```bash
npm install
```

### 3. Generate TURN server certificates

For local development, generate self-signed certificates:

```bash
mkdir -p infra/dev/turn/certs
openssl req -x509 -newkey rsa:4096 -keyout infra/dev/turn/certs/cert.key -out infra/dev/turn/certs/cert.pem -days 365 -nodes -subj "/CN=localhost"
```

For production, use proper SSL certificates (e.g., Let's Encrypt).

### 4. Configure environment variables

Create a `.env.local` file in the root directory:

```env
# Redis Connection
REDIS_URL=redis://localhost:6379
REDIS_TLS=false

# Authentication
AUTH_PASSWORD=your_secure_password

# WebRTC Configuration (Public - exposed to browser)
# Multiple STUN servers for redundancy (comma-separated)
NEXT_PUBLIC_STUN_URLS=stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302,stun:stun2.l.google.com:19302,stun:global.stun.twilio.com:3478
NEXT_PUBLIC_TURN_URLS=turns:localhost:8798
NEXT_PUBLIC_TURN_USERNAME=webrtc
NEXT_PUBLIC_TURN_CREDENTIAL=supersecretpassword
```

**Important Notes:**
- For production, update `TURN_URLS` to use your server's public IP/domain
- Change `AUTH_PASSWORD` and TURN credentials to secure values
- Enable `REDIS_TLS=true` for production Redis instances

### 5. Start services with Docker Compose

```bash
docker compose up -d
```

This starts:
- **Redis** on port 6379
- **TURN server** on port 8798 (TLS) and 49000-49999 (UDP relay ports)

### 6. Run the development server

```bash
npm run dev
```

The application will be available at [http://localhost:3000](http://localhost:3000)

## Usage

1. **Login:** Navigate to `/login` and enter your password
2. **Create/Join Room:** From the home page, create a new room or join an existing one with a room ID
3. **Video Chat:** Once in the room, grant camera/microphone permissions and start chatting
4. **Background Blur:** Toggle the background blur feature from the video controls

## Project Structure

```
video-chat-app/
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── auth/         # Authentication endpoints
│   │   │   └── rooms/        # Room management and WebRTC signaling
│   │   ├── login/            # Login page
│   │   ├── room/[roomId]/    # Video chat room page
│   │   └── page.tsx          # Home page
│   ├── lib/
│   │   ├── auth.ts           # Authentication utilities
│   │   ├── backgroundBlur.ts # MediaPipe background blur implementation
│   │   ├── redis.ts          # Redis client configuration
│   │   └── RoomClient.tsx    # WebRTC room client logic
│   └── middleware.ts         # Next.js middleware for auth
├── infra/
│   ├── dev/
│   │   └── turn/
│   │       ├── turnserver.conf # Coturn configuration (dev)
│   │       └── certs/          # SSL certificates for TURN over TLS (dev)
│   └── prod/
│       ├── docker/
│       │   └── Dockerfile      # Production Docker image
│       └── turn/
│           ├── turnserver.conf # Coturn configuration (prod)
│           └── certs/          # SSL certificates for TURN over TLS (prod)
├── docker-compose.yaml       # Docker services configuration (dev)
├── docker-compose.prod.yaml  # Docker services configuration (prod)
└── package.json
```

## Development

### Build for production

```bash
npm run build
npm start
```

### Linting

```bash
npm run lint
```

## Configuration

### TURN Server Configuration

Edit `infra/dev/turnserver.conf` (for development) or `infra/prod/turnserver.conf` (for production) to customize the TURN server:

- **External IP:** If behind NAT, uncomment and set `external-ip`
- **Realm:** Update `realm` to match your domain
- **Credentials:** Change the static username/password in production
- **Ports:** Adjust `min-port` and `max-port` as needed (ensure firewall allows these)

### WebRTC ICE Configuration

The application uses both STUN and TURN servers for NAT traversal:

- **STUN:** Discovers the client's public IP address
- **TURN:** Relays media when direct peer connection fails

Configure these via environment variables:
- `NEXT_PUBLIC_STUN_URLS`: Comma-separated list of STUN server URLs (supports multiple servers for redundancy)
- `NEXT_PUBLIC_TURN_URLS`: Comma-separated list of TURN server URLs

**Available Public STUN Servers:**
- Google: `stun:stun.l.google.com:19302`, `stun:stun1.l.google.com:19302`, `stun:stun2.l.google.com:19302`
- Twilio: `stun:global.stun.twilio.com:3478`
- OpenRelay: `stun:openrelay.metered.ca:80`
- Cloudflare: `stun:stun.cloudflare.com:3478`

## Deployment

For production deployment:

1. **Set up a VPS/cloud instance** with a public IP
2. **Configure proper SSL certificates** for the TURN server
3. **Update environment variables** with production values
4. **Configure firewall** to allow:
   - TCP 8798 (TURN over TLS)
   - UDP 49000-49999 (TURN relay ports)
5. **Use a production Redis instance** with TLS enabled
6. **Deploy Next.js application** to a platform like Vercel, or run with Docker

## Troubleshooting

### Video connection fails

- Ensure TURN server is running: `docker compose ps`
- Check TURN credentials match between `.env.local` and `turnserver.conf`
- Verify firewall allows UDP ports 49000-49999
- For NAT environments, set `external-ip` in `turnserver.conf`

### Background blur not working

- Ensure your browser supports MediaPipe (Chrome, Edge, Opera recommended)
- Check browser console for model loading errors
- Background blur requires decent CPU/GPU performance

### Redis connection issues

- Verify Redis is running: `docker compose logs cache`
- Check `REDIS_URL` in environment variables
- Ensure Redis is accessible from the Next.js application

## License

This project is licensed under the MIT License - see the [LICENSE.md](LICENSE.md) file for details.

## Contributing

We welcome contributions! Please see [CONTRIBUTING.md](CONTRIBUTING.md) for details on how to get started, our code of conduct, and the process for submitting pull requests.
