import { createServer } from 'node:http'
import { afterEach, describe, expect, it } from 'vitest'
import { bindToUsablePort, hostIsLoopback, hostnameOfHost, isFetchBlockedPort, originIsLoopback } from '../src/loopback.ts'

describe('hostnameOfHost', () => {
  it('strips the port from an IPv4 host', () => {
    expect(hostnameOfHost('127.0.0.1:39271')).toBe('127.0.0.1')
  })

  it('keeps an IPv6 host intact without a port', () => {
    expect(hostnameOfHost('[::1]')).toBe('[::1]')
  })

  it('strips the port from a bracketed IPv6 host', () => {
    expect(hostnameOfHost('[::1]:39271')).toBe('[::1]')
  })

  it('does not treat a bare IPv6 literal as host:port', () => {
    expect(hostnameOfHost('::1')).toBe('::1')
  })

  it('lowercases and trims', () => {
    expect(hostnameOfHost('  LocalHost:3080 ')).toBe('localhost')
  })
})

describe('hostIsLoopback', () => {
  it('accepts loopback hosts with and without ports', () => {
    expect(hostIsLoopback('127.0.0.1')).toBe(true)
    expect(hostIsLoopback('localhost:3080')).toBe(true)
    expect(hostIsLoopback('[::1]:3080')).toBe(true)
  })

  it('rejects other hostnames, missing, and empty values', () => {
    expect(hostIsLoopback('evil.example')).toBe(false)
    expect(hostIsLoopback('127.0.0.1.evil.example')).toBe(false)
    expect(hostIsLoopback(undefined)).toBe(false)
    expect(hostIsLoopback('')).toBe(false)
    expect(hostIsLoopback('  ')).toBe(false)
  })
})

describe('originIsLoopback', () => {
  it('passes absent and empty Origins (non-browser clients)', () => {
    expect(originIsLoopback(undefined)).toBe(true)
    expect(originIsLoopback('')).toBe(true)
    expect(originIsLoopback('  ')).toBe(true)
  })

  it('accepts loopback origins', () => {
    expect(originIsLoopback('http://127.0.0.1:3080')).toBe(true)
    expect(originIsLoopback('http://localhost:3080')).toBe(true)
    expect(originIsLoopback('http://[::1]:3080')).toBe(true)
  })

  it('rejects non-loopback and unparsable Origins', () => {
    expect(originIsLoopback('http://evil.example')).toBe(false)
    expect(originIsLoopback('http://127.0.0.1.evil.example')).toBe(false)
    expect(originIsLoopback('not a url')).toBe(false)
  })
})

describe('fetch-reachable port binding', () => {
  const servers: ReturnType<typeof createServer>[] = []

  afterEach(async () => {
    for (const server of servers.splice(0)) {
      if (!server.listening) continue
      await new Promise<void>(resolve => { server.close(() => resolve()) })
    }
  })

  it('recognises the fetch bad-port table', () => {
    expect(isFetchBlockedPort(6000)).toBe(true)
    expect(isFetchBlockedPort(10080)).toBe(true)
    expect(isFetchBlockedPort(39271)).toBe(false)
  })

  it('closes a blocked port and rebinds until fetch can connect', async () => {
    const server = createServer((_req, res) => { res.end('ok') })
    servers.push(server)
    let attempts = 0
    const blocked: number[] = []
    const address = await bindToUsablePort(server, {
      host: '127.0.0.1',
      maxAttempts: 3,
      isPortBlocked: () => {
        attempts += 1
        return attempts < 3
      },
      onBlockedPort: port => { blocked.push(port) },
    })
    expect(attempts).toBe(3)
    expect(blocked).toHaveLength(2)
    const response = await fetch(`http://127.0.0.1:${String(address.port)}/`)
    expect(await response.text()).toBe('ok')
  })

  it('gives up after maxAttempts blocked ports', async () => {
    const server = createServer()
    servers.push(server)
    await expect(bindToUsablePort(server, {
      host: '127.0.0.1',
      maxAttempts: 2,
      isPortBlocked: () => true,
    })).rejects.toThrow(/fetch-reachable loopback port/u)
  })
})
