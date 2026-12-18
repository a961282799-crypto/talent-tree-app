import { test } from 'node:test'
import assert from 'node:assert/strict'
import { activeAI, checkedEndpoint, destination, PROVIDERS } from '../src/providers.js'
import { loadKeys, publicSettings, saveKeys } from '../src/vault.js'
import { runTaskTool, taskHistory, taskKnowledge } from '../src/task.js'
import { complete, send } from '../src/ai.js'
import { clearAll, createChat, getState, loadState, migrateSettings, setKnowledge, updateProvider, updateSettings } from '../src/storage.js'
import { prepareMessage, selectedAttachments } from '../src/attachments.js'

const point = (id, name, prerequisites = []) => ({ id, name, prerequisites, type: 'concept', mastery: 1 })
const nodes = {
  fire: point('fire', 'PAN_CONTROL'),
  meal: point('meal', 'COOKING',['fire']),
  private_math: point('private_math', 'FOREIGN_MATH'),
}
const knowledge = { version: 1, nodes }
const chat = { id: 'c', goals: [nodes.private_math, nodes.meal], messages: [] }

test('six documented presets and one custom endpoint, retired provider never supplies credentials', () => {
  assert.deepEqual(PROVIDERS.map(p => p.id), ['deepseek','qwen','glm','kimi','doubao','siliconflow','custom'])
  for (const p of PROVIDERS.slice(0,-1)) {
    assert.ok(p.guide.zh && p.guide.en)
    for (const url of [p.keyUrl,p.site,p.docs,p.pricing]) assert.equal(new URL(url).protocol,'https:')
  }
  const migrated = migrateSettings({ provider:'openai', providers: { openai: { apiKey:'old-secret' } } })
  assert.equal(activeAI(migrated).apiKey,'')
  assert.ok(!Object.hasOwn(migrated.providers,'openai'))
  assert.doesNotMatch(JSON.stringify(migrated), /old-secret/)
})

test('wrapped native credentials round trip without becoming preferences or rebinding after URL edits', async () => {
  let blob
  const vault = { async read() { return blob }, async write(v) { blob=v }, async erase() { blob=undefined } }
  const legacy = migrateSettings({ apiKey: 'sk-sample', model:'deepseek-chat', providers:{ kimi:{apiKey:'k-test'} } })
  const loaded = await loadKeys(legacy, vault)
  assert.equal(activeAI(loaded).apiKey,'sk-sample')
  const safe = JSON.parse(JSON.stringify(publicSettings(loaded)))
  assert.doesNotMatch(JSON.stringify(safe),/apiKey|sk-sample|k-test/)
  assert.equal((await loadKeys(safe,vault)).providers.kimi.apiKey,'k-test')
  safe.providers.kimi.baseUrl='https://another.example/api'
  assert.equal((await loadKeys(safe,vault)).providers.kimi.apiKey,undefined)
  await assert.rejects(saveKeys(loaded, { write: async () => {}, read: async () => ({value:'bad'}) }))
  await saveKeys(publicSettings(loaded),vault)
  assert.equal(blob,undefined)
})

test('only explicit HTTPS endpoints and loopback HTTP pass validation', () => {
  assert.equal(checkedEndpoint('https://api.example.org/v1/'),'https://api.example.org/v1')
  assert.equal(checkedEndpoint('http://localhost:8080/v1'),'http://localhost:8080/v1')
  for (const url of ['http://api.example.org','https://user:passwd@example.org','https://example.org/?key=s','data:,test','file:///a']) {
    assert.throws(() => checkedEndpoint(url))
  }
})

test('tool output, local record and merge operations are bounded by the active task', () => {
  const ctx={ knowledge,chat,now:10 }
  assert.deepEqual(Object.keys(taskKnowledge(knowledge,[]).nodes),[])
  assert.deepEqual(Object.keys(taskKnowledge(knowledge,['meal']).nodes).sort(),['fire','meal'])
  for (const [name,args] of [
    ['techtree_view',{goal_id:'private_math'}],
    ['techtree_merge',{from_id:'private_math',into_id:'meal'}],
    ['techtree_record',{node_id:'private_math',level:2,evidence:'x'}],
    ['techtree_plan',{goal_id:'p',nodes:[point('p','foo',['private_math'])]}],
    ['techtree_plan',{goal_id:'private_math',nodes:[point('private_math','unrelated')]}],
  ]) {
    const r=runTaskTool(name,args,ctx)
    assert.strictEqual(r.knowledge,knowledge)
    assert.equal(r.display.type,'error')
    assert.doesNotMatch(r.text,/FOREIGN_MATH/)
  }
  const view=runTaskTool('techtree_view',{},ctx)
  assert.match(view.text,/PAN_CONTROL/)
  assert.doesNotMatch(view.text,/FOREIGN_MATH/)
  const record=runTaskTool('techtree_record',{node_id:'fire',level:2,evidence:'worked'},ctx)
  assert.equal(record.knowledge.nodes.fire.mastery,2)
  assert.strictEqual(record.knowledge.nodes.private_math,nodes.private_math)
  assert.doesNotMatch(record.text,/FOREIGN_MATH/)
})

test('planning reuses identical local knowledge but never returns global duplicate suggestions', () => {
  const r=runTaskTool('techtree_plan',{goal_id:'new',nodes:[
    point('pan','PAN_CONTROL'),point('new','FOREIGN_MATHLESS',['pan']),
  ]},{knowledge,chat:{goals:[]},now:1})
  assert.equal(r.display.merged,1)
  assert.equal(r.knowledge.nodes.new.prerequisites[0],'fire')
  assert.match(r.text,/PAN_CONTROL/)
  assert.doesNotMatch(r.text,/private_math|COOKING|Possible duplicates/)
})

test('past tool output and attachments are not forwarded as chat history', () => {
  const recipient='deepseek|https://api.deepseek.com'
  const current={role:'user',recipient,task:'meal',content:'next'}
  const messages=[
    {...current,task:'private_math',content:'SECRET'}, {role:'assistant',content:'SECRET'},
    {...current,recipient:'old',content:'SECRET'},
    {...current,content:'SECRET',label:'my question',attachments:[{}]},
    {role:'tool',content:'SECRET'},
    {role:'assistant',content:'useful'},current,
  ]
  const history=taskHistory({...chat,messages},recipient)
  assert.deepEqual(history.map(m=>m.content),['my question','useful','next'])
})

test('selected PDF pages only, no filenames or unselected thumbnails', async () => {
  const pdf={id:'item',kind:'pdf',name:'PERSONAL_NAME.pdf',pages:2,readPages:2,text:'SECRET',texts:['SECRET','safe'],scanned:false,thumb:'SECRET'}
  const files=selectedAttachments([pdf],{ item:[2] })
  const out=await prepareMessage({text:'test',attachments:files,ai:{}})
  assert.match(out.content,/safe/)
  assert.doesNotMatch(JSON.stringify(out),/SECRET|PERSONAL_NAME/)
  assert.deepEqual(selectedAttachments([pdf],{item:[]}),[])
  const scan={...pdf,scanned:true,scans:['A','B']}
  assert.deepEqual(selectedAttachments([scan],{item:[2]})[0].scans,['B'])
})

test('HTTP errors are readable and never echo service response secrets', async t => {
  t.mock.method(globalThis,'fetch',async()=>new Response('secret-leak',{status:401}))
  await assert.rejects(complete({ settings:{apiKey:'private',model:'m',baseUrl:'https://example.invalid'}, messages:[] }),
    e => e.code==='no-key' && e.message.includes('401') && !e.message.includes('secret-leak'))
})

test('network transcript excludes unrelated goals even when the model requests one', async t => {
  const calls=[]
  t.mock.method(globalThis,'fetch',async (url,init) => {
    calls.push(JSON.parse(init.body))
    const message=calls.length===1 ? {tool_calls:[{id:'x',function:{ name:'techtree_view',arguments:'{"goal_id":"private_math"}' }}]} : {content:'ok'}
    return Response.json({choices:[{message}]})
  })
  updateSettings({provider:'deepseek'})
  updateProvider('deepseek',{apiKey:'test-value'})
  setKnowledge(knowledge)
  const c=createChat({goals:chat.goals})
  await send(c.id,'today')
  assert.equal(calls.length,2)
  assert.match(calls[0].messages[0].content,/PAN_CONTROL/)
  assert.doesNotMatch(JSON.stringify(calls),/FOREIGN_MATH/)
  assert.match(calls[1].messages.at(-1).content,/outside the current task/)
  assert.equal(destination(activeAI(getState().settings)),'deepseek|https://api.deepseek.com')
  updateProvider('deepseek',{baseUrl:'https://different.invalid/v1'})
  assert.equal(activeAI(getState().settings).apiKey,'')
})

test('legacy browser credentials are scrubbed, both erase modes and an in-flight request are safe', async t => {
  const raw={'tt.settings.v1':JSON.stringify({ apiKey:'sk-legacy' }), 'tt.chat.orphan':'orphan','other-app':'untouched'}
  globalThis.localStorage = new Proxy(raw,{get:(obj,k)=>({
    getItem:key=>obj[key]??null,setItem:(key,v)=>{obj[key]=v},removeItem:key=>{delete obj[key]},
  }[k]??obj[k])})
  await loadState()
  assert.equal(activeAI(getState().settings).apiKey,'sk-legacy')
  assert.doesNotMatch(raw['tt.settings.v1'],/sk-legacy/)
  await clearAll(true)
  assert.equal(activeAI(getState().settings).apiKey,'sk-legacy')
  assert.ok(!raw['tt.chat.orphan'])
  let done
  t.mock.method(globalThis,'fetch',async()=>new Promise(resolve=>{done=resolve}))
  updateProvider('kimi',{apiKey:'k-another'})
  const c=createChat()
  const pending=send(c.id,'test')
  await clearAll()
  done(Response.json({choices:[{message:{content:'late'}}]}))
  await pending
  assert.deepEqual(getState().settings.providers,{})
  assert.deepEqual(getState().chats,{})
  assert.deepEqual(raw,{'other-app':'untouched'})
})
