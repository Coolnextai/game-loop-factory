import { createServer } from 'node:http'
import { readFileSync, existsSync } from 'node:fs'
const page = new URL('../dist/index.html', import.meta.url)
const port = Number(process.env.PORT || 4391)
if (!existsSync(page)) throw Error('请先运行 npm run build')
const service = createServer((req, res) => {
  if (!['GET', 'HEAD'].includes(req.method)) return res.writeHead(405).end()
  const route = req.url.split('?')[0]
  if (!['/', '/index.html'].includes(route)) return res.writeHead(404).end()
  const data = readFileSync(page)
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': data.length,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  })
  res.end(req.method === 'GET' ? data : undefined)
})
service.listen(port, '127.0.0.1', () => console.log('末日战役  http://127.0.0.1:' + port + '/'))
