import assert from 'node:assert/strict'
import test from 'node:test'
import { fetchYoupinTemplates } from '../src/youpin.ts'

test('queries only the official search page with the core topic and no cookies', async context => {
  context.mock.method(globalThis, 'fetch', async (input: URL, options: RequestInit) => {
    assert.equal(input.origin, 'https://www.ypppt.com')
    assert.equal(input.pathname, '/p/search.php')
    assert.equal(input.searchParams.get('q'), '答辩')
    assert.equal(input.searchParams.get('kwtype'), '1')
    assert.equal(options.credentials, 'omit')
    assert.equal(options.redirect, 'error')
    assert.equal(options.cache, 'no-store')
    return new Response('not parsed', {
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': '1048577' },
    })
  })
  await assert.rejects(fetchYoupinTemplates('论文答辩 PPT 模板', '极简留白'), /超过大小限制/)
})

test('reports a provider that rejects normal requests without following redirects or retrying', async context => {
  const request = context.mock.method(globalThis, 'fetch', async () => new Response('Unavailable', { status: 403 }))
  await assert.rejects(fetchYoupinTemplates('新能源'), /暂时不可用/)
  assert.equal(request.mock.callCount(), 1)
})

test('a fresh search aborts the request from the preceding submitted search', async context => {
  context.mock.method(globalThis, 'fetch', (input: URL, options: RequestInit) => {
    if (input.searchParams.get('q') !== '答辩') return Promise.resolve(new Response('Unavailable', { status: 403 }))
    return new Promise<Response>((_resolve, reject) => options.signal?.addEventListener('abort', () => reject(options.signal?.reason), { once: true }))
  })
  const firstSearch = assert.rejects(fetchYoupinTemplates('答辩'), { name: 'AbortError' })
  await assert.rejects(fetchYoupinTemplates('新能源'), /暂时不可用/)
  await firstSearch
})
