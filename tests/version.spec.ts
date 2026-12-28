import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { WORKBUDDY_CONNECT_VERSION } from '../src/version.ts'

/**
 * Guard the single-source-of-truth version contract:
 * - the build-time define injects package.json's version into src/version.ts;
 * - if that define is ever dropped, version.ts falls back to '0.0.0-dev' and
 *   this test goes red, flagging the regression (and the drift it would cause
 *   in heartbeat / CLI output).
 */
describe('package version sync', () => {
  it('WORKBUDDY_CONNECT_VERSION matches package.json', () => {
    const pkg = JSON.parse(
      readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
    ) as { version: string }
    expect(WORKBUDDY_CONNECT_VERSION).toBe(pkg.version)
  })

  it('never leaks a build-define fallback marker', () => {
    expect(WORKBUDDY_CONNECT_VERSION).not.toBe('0.0.0-dev')
  })

  /**
   * The define reads package.json at BUILD time, so a release that bumps the
   * version after building ships artifacts reporting the old one (issue #1:
   * v0.2.2 bundles said 0.2.1). Skipped on a fresh clone before the first build.
   *
   * The version literal may land in `index.js` or in a shared chunk beside it
   * (rollup decides which, and the chunk's hashed filename changes with the
   * module graph), so every emitted `.js` is scanned rather than one guessed
   * filename. Searching all of them is what keeps this guard meaningful: the
   * assertion is "the shipped artifacts carry this version", not "the bundle
   * was laid out this way".
   */
  it('built lib/ artifacts carry the current version when present', () => {
    const libDir = new URL('../lib/', import.meta.url)
    if (!existsSync(libDir)) return
    const pkg = JSON.parse(
      readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
    ) as { version: string }
    const bundles = readdirSync(libDir).filter(name => name.endsWith('.js'))
    expect(bundles.length, 'no built bundles in lib/ — run the build before this test').toBeGreaterThan(0)
    const declaring = bundles.filter(bundle =>
      readFileSync(new URL(`../lib/${bundle}`, import.meta.url), 'utf8')
        .includes(`WORKBUDDY_CONNECT_VERSION = "${pkg.version}"`),
    )
    expect(
      declaring,
      `no built bundle declares WORKBUDDY_CONNECT_VERSION as "${pkg.version}" — rebuild before committing or publishing`,
    ).not.toHaveLength(0)
  })
})

describe('peer manifest pins the verified DSH cores', () => {
  /**
   * #69's lesson: a caret on a prerelease arm (`^0.2.0-rc.1`) silently
   * admits every later rc of the same tuple — semver auto-extends support
   * nobody verified. Upstream therefore pinned the seven DSH service peers to
   * exactly the core each release was smoke-tested on.
   *
   * This fork departs from that pin for one measured reason: the 0.4.0-rc.1
   * desktop update moved the host past the 0.3.x series, and DSH rejects a
   * plugin whose peers do not satisfy the *runtime* version (it evaluates
   * `semver.satisfies(runtimeVersion, range, { includePrerelease: true })`
   * over each `@deepseek-ai/dsh-*` peer). An exact rc.1 pin turns every host
   * upgrade into "plugin flagged incompatible" even when the plugin's own
   * surface is unchanged. The peers therefore carry the 0.4.0-rc.1 caret
   * arm, which the runtime checker accepts for 0.4.0-rc.1 and later 0.4.x cores;
   * every core this fork actually ran on is listed in the compatibility
   * table, so an unverified core is a documented gap rather than a silent
   * claim.
   *
   * #74's lesson on top of it: pi-ai must NOT be a dual-arm range. An
   * in-place upgrade from a 0.6.x-era pnpm profile keeps satisfying
   * `^0.85.1 || ^0.87.1` with the old 0.85.1 install, reproducing #69's
   * two-generation mixing against the host's pi-ai.
   *
   * #92 extended that lesson one step further: even a caret-free peer range
   * was not enough, because a peer is only a claim about what the *installer*
   * should provide. pi-ai is therefore a pinned regular dependency now; the
   * assertion below pins that shape.
   */
  const DSH_SERVICE_PEERS = [
    '@deepseek-ai/dsh-atomic-write',
    '@deepseek-ai/dsh-attachment',
    '@deepseek-ai/dsh-home-paths',
    '@deepseek-ai/dsh-host-webserver',
    '@deepseek-ai/dsh-llm',
    '@deepseek-ai/dsh-llm-pi-ai',
    '@deepseek-ai/dsh-settings',
  ] as const

  it('each DSH service peer admits the 0.4.0-rc.1 runtime', () => {
    const pkg = JSON.parse(
      readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
    ) as { peerDependencies: Record<string, string> }
    for (const name of DSH_SERVICE_PEERS) {
      expect(pkg.peerDependencies[name], `${name} missing from peerDependencies`).toBe('^0.4.0-rc.1')
    }
  })

  it('Node engines follow the 0.4.0-rc.1 kernel requirement', () => {
    const pkg = JSON.parse(
      readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
    ) as { engines: { node: string } }
    // dsh@0.4.0-rc.1 declares engines.node `^24.22.3 || >=26.13.1` (unchanged
    // from 0.3.0-rc.2); the plugin cannot run on a Node the core refuses.
    expect(pkg.engines.node).toBe('^24.22.3 || >=26.13.1')
  })

  it('cordis and schemastery peers follow the 0.4.0-rc.1 generation', () => {
    const pkg = JSON.parse(
      readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
    ) as { peerDependencies: Record<string, string> }
    // 0.4.0-rc.1 embeds cordis 4.3.0 (colon-separated associated service
    // names) and schemastery 3.21.0; a 4.2 peer would flag the plugin as
    // incompatible on a 0.4 host.
    expect(pkg.peerDependencies['@deepseek-ai/cordis']).toBe('^4.3.0')
    expect(pkg.peerDependencies['@deepseek-ai/schemastery']).toBe('^3.21.0')
  })

  it('client entry declares the cordis 4.3 colon-separated session remote', () => {
    // Cordis 4.3 normalizes legacy dot names for transition only; host
    // packages (dsh-client-ui-model-selection) already inject
    // `remote:session`, and the Desktop renderer checks the declared injects
    // before the bundle finishes registering. Keep the canonical colon form.
    const source = readFileSync(new URL('../src/client/index.tsx', import.meta.url), 'utf8')
    expect(source).toContain("export const inject = ['slots', 'locale', 'remote', 'remote:session']")
    expect(source).not.toContain("'remote.session'")
  })

  it('pi-ai is a pinned runtime dependency, not a peer', () => {
    const pkg = JSON.parse(
      readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
    ) as {
      dependencies?: Record<string, string>
      peerDependencies: Record<string, string>
      devDependencies: Record<string, string>
    }
    // #92's lesson, on top of #74's: a peer declaration cannot survive a
    // hoisted profile. With `nodeLinker: hoisted` and `autoInstallPeers:
    // false`, no install claims our peer, so a co-installed plugin's older
    // pi-ai at the profile root wins bare-specifier resolution and the plugin
    // loads the wrong generation. A regular dependency installs beside the
    // plugin and resolves first, whatever the profile root holds.
    expect(pkg.dependencies?.['@earendil-works/pi-ai']).toBe('1.11.0')
    expect(
      pkg.peerDependencies['@earendil-works/pi-ai'],
      'pi-ai must not also be a peer: a peer declaration is what allowed the hoisted copy to win',
    ).toBeUndefined()
    // The dev entry keeps local builds and tests on the same generation, and
    // stays exact so no caret can widen the supported set by itself.
    expect(pkg.devDependencies['@earendil-works/pi-ai']).toBe('1.11.0')
  })
})
