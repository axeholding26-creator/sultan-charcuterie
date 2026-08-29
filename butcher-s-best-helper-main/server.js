import httpProxy from 'http-proxy'
import http from 'http'

const BACKEND_PORT  = process.env.BACKEND_PORT  || 3001
const FRONTEND_PORT = process.env.FRONTEND_PORT || 4173
const PORT          = process.env.PORT           || 3000

const proxy = httpProxy.createProxyServer({ xfwd: true })

proxy.on('error', (err, _req, res) => {
  console.error('[proxy error]', err.message)
  if (res && !res.headersSent) {
    res.writeHead(502, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ error: 'Bad Gateway', message: err.message }))
  }
})

const server = http.createServer((req, res) => {
  if (req.url && req.url.startsWith('/api')) {
    proxy.web(req, res, { target: `http://localhost:${BACKEND_PORT}` })
  } else {
    proxy.web(req, res, { target: `http://localhost:${FRONTEND_PORT}` })
  }
})

server.on('upgrade', (req, socket, head) => {
  proxy.ws(req, socket, head, { target: `http://localhost:${FRONTEND_PORT}` })
})

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[proxy] Listening on http://0.0.0.0:${PORT}`)
  console.log(`  /api  → http://localhost:${BACKEND_PORT}`)
  console.log(`  /*    → http://localhost:${FRONTEND_PORT}`)
})
