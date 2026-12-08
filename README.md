# MeetNest

MeetNest is a full-stack real-time video conferencing web application that allows users to host and join secure online meetings with live video, audio, chat, and screen sharing. Built with React, WebRTC, Socket.IO, Node.js, Express.js, and MongoDB, MeetNest provides a modern and interactive meeting experience similar to popular video conferencing platforms.

## Features

- Real-time multi-user video conferencing using WebRTC (mesh architecture)
- Live audio and video controls (mute/unmute, camera on/off)
- Screen sharing with seamless fallback handling
- Real-time in-meeting chat with message grouping
- Participant join and leave detection
- Media state synchronization across all participants
- Username/password and Google sign-in with expiring, revocable sessions
- Saved chat, viewable from meeting history
- Participant list and one-click invite links
- Meeting history tracking for authenticated users
- Lobby preview before joining a meeting
- Responsive UI built with Material UI

## Tech Stack

- **Frontend:** React, JavaScript, Material UI, CSS Modules
- **Backend:** Node.js, Express.js, Socket.IO
- **Database:** MongoDB (Mongoose)
- **Real-Time Communication:** WebRTC, Socket.IO
- **Authentication:** Token-based authentication, bcrypt

### Prerequisites

- Node.js 20.19 or later
- MongoDB (local, Docker or Atlas)
- A modern browser with WebRTC support

## Usage

- Open the application in your browser.
- Register or log in to your account.
- Create a new meeting or join an existing meeting using a meeting code.
- Allow camera and microphone permissions.
- Participate in real-time video calls with chat and screen sharing.
- End the call and view past meetings in the meeting history section.

## Run locally

1. Copy `.env.example` to `.env` and check `MONGODB_URI`.
2. Backend: `cd backend`, `npm install`, `npm start` (reads the root `.env`).
3. Frontend: `cd frontend`, `npm install`, `npm start`, then open `http://localhost:3000`.

The development frontend calls port 8001. If that port is taken, change `PORT` and `BACKEND_URL` in `.env` and start the frontend with `REACT_APP_SERVER_URL=http://localhost:<port>`.

### Docker

`docker compose up -d --build`, then open `http://localhost:3000`. nginx serves the app and proxies the API and Socket.IO.

### Google sign-in

Create a Google OAuth 2.0 *Web application* client and set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.env`. Register `<BACKEND_URL>/api/v1/users/google/callback` as an authorized redirect URI:

| Setup | Redirect URI |
|---|---|
| Local | `http://localhost:8001/api/v1/users/google/callback` |
| Docker | `http://localhost:3000/api/v1/users/google/callback` |
| Production | `https://your-domain/api/v1/users/google/callback` |

If a password account already uses the same email, MeetNest asks for that password once before connecting Google.

## Production (EC2)

Camera and microphone only work over **HTTPS**.

1. Install Node 20.19+, PM2, nginx and MongoDB.
2. Install `deploy/nginx-ec2.conf` as an nginx site, set `server_name`, then run `sudo certbot --nginx`.
3. Put production settings in `/etc/meetnest.env` (readable by the runner user): `PORT=5000`, `MONGODB_URI`, `TRUST_PROXY=1`, and `FRONTEND_URL` and `BACKEND_URL` set to `https://your-domain`.
4. Pushing to `main` runs the tests, builds the frontend on GitHub and deploys on the self-hosted runner. Do steps 1–3 first.

To host the API on a different origin, set the `REACT_APP_SERVER_URL` repository variable.

### TURN

STUN alone cannot connect every network pair. To relay media, run coturn with `use-auth-secret` and `static-auth-secret=<secret>`, open ports 3478 and the relay range, then set `TURN_URLS=turn:your-domain:3478` and the same `TURN_SECRET`. The server issues credentials that expire after six hours. Anyone who can reach the app can request them, so set coturn quotas.

## Tests

- `cd backend && npm test` — API and Socket.IO tests (needs MongoDB).
- `cd frontend && npm test` — unit tests.
- `cd e2e && npm install && npm test` — three-user browser test (needs MongoDB and Google Chrome).

## Limits

- Calls are a peer-to-peer mesh, so rooms are capped at 8 (`MAX_PARTICIPANTS`).
- Anyone who knows a meeting code can join it.
- Run a single backend instance; live room membership is held in memory.

## Acknowledgements

- [React](https://react.dev/)
- [Node.js](https://nodejs.org/)
- [Express.js](https://expressjs.com/)
- [MongoDB](https://www.mongodb.com/)
- [Socket.IO](https://socket.io/)
- [WebRTC](https://webrtc.org/)
- [Material UI](https://mui.com/)

> Inspired by real-time WebRTC-based video conferencing systems and modern full-stack web application architectures.
