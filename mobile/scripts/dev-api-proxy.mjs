// Development only: lets the app on an emulator or simulator reach the local API.
//
// The API runs behind Caddy at https://localhost with Caddy's own certificate authority, which
// phones don't trust. This forwards plain HTTP on 127.0.0.1:8090 to it (debug builds allow
// cleartext). Android reaches it through `adb reverse tcp:8090 tcp:8090`; the iOS simulator
// shares the Mac's localhost. Never point a release build at it.
import http from 'node:http';
import https from 'node:https';

const PORT = Number(process.env.PORT ?? 8090);

http
  .createServer((req, res) => {
    const upstream = https.request(
      {
        host: '127.0.0.1',
        port: 443,
        servername: 'localhost', // Caddy picks the certificate by SNI
        rejectUnauthorized: false, // Caddy's local CA
        method: req.method,
        path: req.url,
        headers: { ...req.headers, host: 'localhost' },
      },
      (answer) => {
        res.writeHead(answer.statusCode ?? 502, answer.headers);
        answer.pipe(res);
      },
    );
    upstream.on('error', (error) => {
      res.writeHead(502, { 'content-type': 'text/plain' });
      res.end(`dev-api-proxy: ${error.message}`);
    });
    req.pipe(upstream);
  })
  .listen(PORT, '127.0.0.1', () => console.log(`dev-api-proxy: http://127.0.0.1:${PORT} -> https://localhost`));
