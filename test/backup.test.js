import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseBackup, prepareImport, makeBackup, encodeBackup, decodeBackup } from '../src/backup.js'
import { getState, importData, loadState, undoImport } from '../src/storage.js'

const point = (id, name, prerequisites = []) => ({ id, name, prerequisites, mastery: 1, type: 'concept' })
const nodes = { root:point('root','Original'), child:point('child','Target',['root']) }
const chat = { id:'xyz',title:'question',goals:[{id:'child',name:'Target'}],taskIds:['child'],messages:[
  {role:'user',content:'example',attachments:[{name:'photo',kind:'image',thumb:'SECRET'}]},
  {role:'assistant',content:'answer',reasoning:'SECRET'},
] }
const original = { knowledge:{version:1,nodes}, chats:{xyz:chat}, settings:{providers:{kimi:{apiKey:'SECRET'}}} }

test('v2 keeps progress and chat without settings, secrets, images or private reasoning', () => {
  const file=makeBackup(original)
  assert.equal(file.chats.xyz.messages[1].content,'answer')
  assert.doesNotMatch(JSON.stringify(file),/SECRET|apiKey|thumb|reasoning/)
  assert.equal(parseBackup(file).chats.xyz.messages.length,2)
  assert.equal(makeBackup(original,false).chats,undefined)
  assert.equal(prepareImport(original,file).summary.conflicts,0)
})

test('encrypted backups round trip, wrong passwords and damaged ciphertext fail closed', async () => {
  const file=makeBackup(original)
  const encrypted=JSON.parse(await encodeBackup(file,'valid-passphrase'))
  assert.doesNotMatch(JSON.stringify(encrypted),/Original|example/)
  assert.deepEqual(await decodeBackup(encrypted,'valid-passphrase'),file)
  await assert.rejects(decodeBackup(encrypted,'wrong-passphrase'))
  encrypted.payload = 'AAAA' + encrypted.payload.slice(4)
  await assert.rejects(decodeBackup(encrypted,'valid-passphrase'))
})

test('conflicts keep both copies, including dependent nodes, chat tasks, progress and references', () => {
  const file=makeBackup(original)
  file.knowledge.nodes.root.name='Incoming'
  file.chats.xyz.title='incoming chat'
  const result=prepareImport(original,file)
  assert.equal(result.summary.conflicts,3)
  assert.equal(result.knowledge.nodes.root.name,'Original')
  assert.equal(result.knowledge.nodes.root_copy2.name,'Incoming')
  assert.deepEqual(result.knowledge.nodes.child_copy2.prerequisites,['root_copy2'])
  assert.equal(result.chats.xyz_copy2.goals[0].id,'child_copy2')
  assert.deepEqual(result.chats.xyz_copy2.taskIds,['child_copy2'])
  assert.equal(original.knowledge.nodes.root.name,'Original')
})

test('legacy raw graph and v1 restore preserve local conversations', () => {
  for (const data of [original.knowledge,{app:'talent-tree',version:1,knowledge:original.knowledge}]) {
    assert.equal(prepareImport(original,data,'replace').chats.xyz.title,'question')
    assert.equal(prepareImport(original,data).knowledge.nodes.root.name,'Original')
  }
})

test('corrupt graphs, unsafe keys, cycles and invalid chat schemas do not change state', () => {
  const bad=[
    {version:99,nodes:{}}, {nodes:[]}, {nodes:null}, {nodes:{a:point('b','bad')}},
    {nodes:{a:point('a','bad',['missing'])}}, {nodes:{a:point('a','bad',['a'])}},
    JSON.parse('{"nodes":{"__proto__":{"id":"__proto__","name":"x","prerequisites":[]}}}'),
    {...makeBackup(original),chats:{xyz:{...chat,taskIds:'oops'}}},
  ]
  const before=JSON.stringify(original)
  for (const x of bad) assert.throws(()=>prepareImport(original,x))
  assert.equal(JSON.stringify(original),before)
})

test('a failed write rolls back, a successful replace can be undone even after reload', async () => {
  const data={'tt.knowledge.v1':JSON.stringify(original.knowledge)}
  let fail=true
  globalThis.localStorage=new Proxy(data,{get:(d,k)=>({
    getItem:key=>d[key]??null,removeItem:key=>{delete d[key]},
    setItem:(key,val)=>{if(key==='tt.chats.v1'&&fail){fail=false;throw new Error('quota')} d[key]=val},
  }[k]??d[k])})
  await loadState()
  const replacement={nodes:{extra:point('extra','New')}}
  await assert.rejects(importData(replacement,'replace'))
  assert.equal(JSON.parse(data['tt.knowledge.v1']).nodes.root.name,'Original')
  assert.equal(getState().knowledge.nodes.root.name,'Original')
  await importData(replacement,'replace')
  assert.equal(getState().knowledge.nodes.extra.name,'New')
  await loadState()
  assert.ok(getState().hasBackup)
  await undoImport()
  assert.equal(getState().knowledge.nodes.root.name,'Original')
  assert.equal(getState().hasBackup,false)
})
