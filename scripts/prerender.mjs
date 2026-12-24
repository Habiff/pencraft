// Injects the server-rendered page into dist/index.html after `vite build` and the SSR build.
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const dist = resolve('dist/index.html')
const { render, faqSchema } = await import(pathToFileURL(resolve('dist-ssr/entry-server.js')).href)
const html = readFileSync(dist, 'utf8')
const marker = '<div id="root"></div>'
if (!html.includes(marker)) throw new Error('prerender: #root marker not found in dist/index.html')
writeFileSync(dist, html.replace('</head>', () => '<script type="application/ld+json">' + JSON.stringify(faqSchema).replaceAll('<', '\\u003c') + '</script></head>').replace(marker, `<div id="root">${render()}</div>`))
rmSync(resolve('dist-ssr'), { recursive: true, force: true })
console.log('prerender: dist/index.html now ships the rendered page')
