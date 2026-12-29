// Linux namespace verification. Must run before requiring Playwright or
// launching Chromium. Reads procfs/sysfs directly; environment variables are
// only hints and never constitute proof.

import { readFileSync, readlinkSync, readdirSync } from 'node:fs'

export function readNamespace() {
  const ifaceDir = '/sys/class/net'
  const interfaces = []
  for (const name of readdirSync(ifaceDir)) {
    let address = ''
    let flags = ''
    let operstate = ''
    try { address = readFileSync(`${ifaceDir}/${name}/address`, 'utf8').trim() } catch {}
    try { flags = readFileSync(`${ifaceDir}/${name}/flags`, 'utf8').trim() } catch {}
    try { operstate = readFileSync(`${ifaceDir}/${name}/operstate`, 'utf8').trim() } catch {}
    interfaces.push({ name, address, flags, operstate })
  }
  const routes4 = readFileSync('/proc/net/route', 'utf8').split('\n').filter(Boolean).slice(1)
  const routes6 = readFileSync('/proc/net/ipv6_route', 'utf8').split('\n').filter(Boolean)
  return {
    current: readlinkSync('/proc/self/ns/net'),
    host: readlinkSync('/proc/1/ns/net'),
    interfaces,
    routes4: routes4.map((line) => line.trim().split(/\s+/)),
    routes6: routes6.map((line) => line.trim().split(/\s+/)),
  }
}

export function verifyLoopbackNamespace(state) {
  const fail = (reason) => ({ ok: false, reason })
  if (!state || !Array.isArray(state.interfaces) || !Array.isArray(state.routes4) || !Array.isArray(state.routes6)) {
    return fail('invalid namespace state')
  }
  if (!state.current || !state.host || state.current === state.host) {
    return fail('current network namespace is not fresh from the host namespace')
  }
  if (state.interfaces.length !== 1 || state.interfaces[0].name !== 'lo') {
    return fail(`interfaces must be exactly [lo], got ${state.interfaces.map((i) => i.name).join(', ') || 'none'}`)
  }
  const lo = state.interfaces[0]
  const flags = parseInt(lo.flags, 16)
  if (!Number.isFinite(flags) || (flags & 0x1) === 0 || lo.operstate !== 'up') return fail('loopback interface is not up')
  // /proc/net/route: Iface Destination Gateway Flags ...
  const bad4 = state.routes4.filter((parts) => parts.length < 2 || parts[0] !== 'lo')
  // /proc/net/ipv6_route: dest prefix src srcprefix nexthop metric refcnt use flags ifname
  const bad6 = state.routes6.filter((parts) => parts.length < 10 || parts[9] !== 'lo')
  if (bad4.length) return fail(`non-loopback IPv4 routes: ${bad4.length}`)
  if (bad6.length) return fail(`non-loopback IPv6 routes: ${bad6.length}`)
  return {
    ok: true,
    reason: '',
    interfaces: state.interfaces,
    routes4: state.routes4,
    routes6: state.routes6,
    loopbackRoutes4: state.routes4.length,
    loopbackRoutes6: state.routes6.length,
    current: state.current,
    host: state.host,
  }
}

export function assertFreshLoopbackNamespace() {
  const result = verifyLoopbackNamespace(readNamespace())
  if (!result.ok) throw new Error(`Loopback namespace verification failed: ${result.reason}`)
  return result
}