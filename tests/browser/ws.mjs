// Minimal RFC 6455 WebSocket server for the local extension tests.
// Text frames only; no external dependencies. Mirrors the subset used by
// desktop/electron/extension-bridge.ts and extension/background.js.

import { createHash } from 'node:crypto'

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11'
const MAX_MESSAGE_BYTES = 128 * 1024

function encodeFrame(opcode, payload) {
  const len = payload.length
  let header
  if (len < 126) {
    header = Buffer.from([0x80 | opcode, len])
  } else if (len < 65536) {
    header = Buffer.alloc(4)
    header[0] = 0x80 | opcode
    header[1] = 126
    header.writeUInt16BE(len, 2)
  } else {
    header = Buffer.alloc(10)
    header[0] = 0x80 | opcode
    header[1] = 127
    header.writeBigUInt64BE(BigInt(len), 2)
  }
  return Buffer.concat([header, payload])
}

function rejectUpgrade(socket, status) {
  try {
    socket.write(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`)
  } catch {
    // ignore
  }
  socket.destroy()
}

export class WsHub {
  constructor({ token, onConnect, onMessage, onDisconnect, onReject } = {}) {
    this.token = token || ''
    this.clients = new Set()
    this.authRejects = 0
    this.onConnect = onConnect
    this.onMessage = onMessage
    this.onDisconnect = onDisconnect
    this.onReject = onReject
  }

  handleUpgrade(req, socket) {
    let url
    try {
      url = new URL(req.url || '/', 'http://127.0.0.1')
    } catch {
      return rejectUpgrade(socket, '400 Bad Request')
    }
    const token = url.searchParams.get('token') || ''
    if (!token || token !== this.token) {
      this.authRejects += 1
      this.onReject?.(token ? 'bad-token' : 'missing-token')
      return rejectUpgrade(socket, '401 Unauthorized')
    }
    const key = req.headers['sec-websocket-key']
    if (typeof key !== 'string' || req.headers.upgrade?.toLowerCase() !== 'websocket') {
      return rejectUpgrade(socket, '400 Bad Request')
    }
    const accept = createHash('sha1').update(key + GUID).digest('base64')
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n' +
        'Upgrade: websocket\r\n' +
        'Connection: Upgrade\r\n' +
        `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
    )
    const client = { socket, buffer: Buffer.alloc(0), fragments: [], fragmentBytes: 0, alive: true, closed: false }
    this.clients.add(client)
    socket.on('data', (chunk) => this.#onData(client, chunk))
    const end = () => this.#close(client)
    socket.on('close', end)
    socket.on('error', end)
    this.onConnect?.(client)
  }

  #close(client) {
    if (client.closed) return
    client.closed = true
    client.alive = false
    this.clients.delete(client)
    try {
      client.socket.destroy()
    } catch {
      // ignore
    }
    this.onDisconnect?.(client)
  }

  #onData(client, chunk) {
    client.buffer = client.buffer.length ? Buffer.concat([client.buffer, chunk]) : chunk
    for (;;) {
      const buf = client.buffer
      if (buf.length < 2) return
      const fin = (buf[0] & 0x80) !== 0
      const opcode = buf[0] & 0x0f
      const masked = (buf[1] & 0x80) !== 0
      let length = buf[1] & 0x7f
      let offset = 2
      if (length === 126) {
        if (buf.length < 4) return
        length = buf.readUInt16BE(2)
        offset = 4
      } else if (length === 127) {
        if (buf.length < 10) return
        const big = buf.readBigUInt64BE(2)
        if (big > BigInt(MAX_MESSAGE_BYTES)) {
          this.#close(client)
          return
        }
        length = Number(big)
        offset = 10
      }
      if (length > MAX_MESSAGE_BYTES) {
        this.#close(client)
        return
      }
      let mask = null
      if (masked) {
        if (buf.length < offset + 4) return
        mask = buf.subarray(offset, offset + 4)
        offset += 4
      }
      if (buf.length < offset + length) return
      const payload = Buffer.from(buf.subarray(offset, offset + length))
      if (mask) for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3]
      client.buffer = buf.subarray(offset + length)

      if (opcode === 0x8) {
        try {
          client.socket.write(encodeFrame(0x8, Buffer.alloc(0)))
        } catch {
          // ignore
        }
        this.#close(client)
        return
      }
      if (opcode === 0x9) {
        try {
          client.socket.write(encodeFrame(0xa, payload))
        } catch {
          // ignore
        }
        continue
      }
      if (opcode === 0xa) continue
      if (opcode === 0x1 || opcode === 0x2 || opcode === 0x0) {
        if (opcode !== 0x0) {
          client.fragments = []
          client.fragmentBytes = 0
        }
        client.fragments.push(payload)
        client.fragmentBytes += payload.length
        if (client.fragmentBytes > MAX_MESSAGE_BYTES) {
          this.#close(client)
          return
        }
        if (fin) {
          const text = Buffer.concat(client.fragments).toString('utf8')
          client.fragments = []
          client.fragmentBytes = 0
          let msg
          try {
            msg = JSON.parse(text)
          } catch {
            continue
          }
          if (msg && typeof msg === 'object') this.onMessage?.(client, msg)
        }
      }
    }
  }

  send(client, payload) {
    if (!client.alive) return
    try {
      client.socket.write(encodeFrame(0x1, Buffer.from(JSON.stringify(payload), 'utf8')))
    } catch {
      this.#close(client)
    }
  }

  sendAll(payload) {
    for (const client of [...this.clients]) this.send(client, payload)
  }

  closeClients() {
    for (const client of [...this.clients]) this.#close(client)
  }
}
