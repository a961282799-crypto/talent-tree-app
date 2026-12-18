import { test } from 'node:test'
import assert from 'node:assert/strict'

// Exercise the installed Capacitor JS bridge with an in-memory native transport.
// This verifies call ordering and secret separation; it does not emulate hardware key storage.
test('native bridge migrates v1 settings and clears both stored and in-flight provider credentials', async () => {
  const prefs = new Map([['tt.settings.v1', JSON.stringify({
    provider: 'kimi', language: 'zh',
    providers: { kimi: { apiKey: 'mock-key-one' }, openai: { apiKey: 'retired-key' } },
  })]])
  let vault = null
  const files = new Set(['talent-tree-001.json', '天赋树-例.png', 'unrelated.txt'])
  const calls = []
  globalThis.androidBridge = {}
  const methods = {
    Preferences: {
      get: ({ key }) => ({ value: prefs.get(key) ?? null }),
      set: ({ key, value }) => { prefs.set(key,value) },
      keys: () => ({ keys: [...prefs.keys()] }),
      remove: ({ key }) => { prefs.delete(key) },
    },
    TalentVault: {
      read: () => vault ? { value: vault } : {},
      write: async ({ value }) => { await new Promise(done=>setTimeout(done,5)); vault=value },
      erase: () => { vault=null },
    },
    Filesystem: {
      readdir: () => ({files:[...files].map(name=>({name,type:'file'}))}),
      deleteFile: ({ path }) => {files.delete(path)},
    },
  }
  globalThis.Capacitor = {
    PluginHeaders: Object.entries(methods).map(([name,m])=>({name,methods:Object.keys(m).map(key=>({name:key,rtype:'promise'}))})),
    nativePromise: async (name,method,arg) => {
      calls.push(name+'.'+method)
      return methods[name][method](arg)
    },
  }
  const storage = await import('../src/storage.js')
  const { activeAI } = await import('../src/providers.js')
  await storage.loadState()
  assert.equal(activeAI(storage.getState().settings).apiKey,'mock-key-one')
  assert.match(vault,/mock-key-one/)
  assert.doesNotMatch(vault,/retired-key/)
  assert.doesNotMatch(prefs.get('tt.settings.v1'),/mock-key|retired-key|apiKey/)
  assert.ok(calls.indexOf('TalentVault.write') < calls.indexOf('Preferences.set'))
  assert.ok(calls.lastIndexOf('TalentVault.read') < calls.indexOf('Preferences.set'))
  storage.updateProvider('deepseek',{apiKey:'mock-key-two'})
  storage.updateProvider('deepseek',{model:'deepseek-flash'})
  await storage.clearAll(true)
  assert.match(vault,/mock-key-two/)
  assert.deepEqual([...files],['unrelated.txt'])
  await storage.loadState()
  assert.equal(storage.getState().settings.providers.deepseek.apiKey,'mock-key-two')
  storage.updateProvider('kimi',{apiKey:'new-value'})
  await storage.clearAll()
  assert.equal(vault,null)
  assert.equal(prefs.size,0)
  await storage.loadState()
  assert.equal(activeAI(storage.getState().settings).apiKey,'')
})
