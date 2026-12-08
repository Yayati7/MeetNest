// REACT_APP_SERVER_URL overrides the backend address. By default a production build
// uses the same origin (nginx proxies /api and /socket.io), and development uses port 8001.
const server = process.env.REACT_APP_SERVER_URL
    ?? (process.env.NODE_ENV === "production" ? "" : `http://${window.location.hostname}:8001`);

export default server;
