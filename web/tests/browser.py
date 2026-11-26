"""Browser checks against temporary profiles. Use synthetic media only."""
import os,re
from playwright.sync_api import sync_playwright
assert os.environ.get('MMI_DISPOSABLE_DEMO')=='1'
origin='http://127.0.0.1:5173'
with sync_playwright() as pw:
 b=pw.chromium.launch(channel='chrome',headless=True,args=['--use-fake-device-for-media-stream'])
 ctx=b.new_context(viewport={'width':1280,'height':850})
 ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin+'/') else r.abort())
 p=ctx.new_page();p.set_default_timeout(4500)
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)[:120]))
 def click(label):
  p.get_by_role('button',name=label,exact=True).first.click()
 def tutor():
  click('My tutor')
  field=p.locator('#tutor-message')
  field.wait_for()
  return field
 try:
  p.goto(origin)
  click('Continue as Learner A')
  import json
  manifest=p.evaluate("async()=>await (await fetch('/manifest.webmanifest')).json()")
  assert manifest['start_url']=='/' and manifest['display']=='standalone'
  for icon in manifest['icons']:
   assert p.evaluate('async src=>{const i=new Image();i.src=src;await i.decode();return i.width+"x"+i.height}',icon['src'])==icon['sizes']
  click('My stories')
  search=p.get_by_label('Search your experiences')
  search.fill('missing-fixture')
  assert p.locator('.story-card').count()==0
  search.fill('library')
  p.locator('.story-card').click()
  check=p.get_by_role('checkbox',name='Hide this record from tutor retrieval')
  if not check.is_visible():p.locator('details:has(input[type=checkbox]) summary').first.click()
  check.check()
  click('Save preferences')
  p.get_by_text('Preferences saved').first.wait_for()
  p.reload()
  click('My stories')
  p.locator('.story-card').get_by_text('Hidden from tutor').first.wait_for()
  click('My progress')
  with p.expect_download() as download:click('Tutor handoff')
  export=json.loads(download.value.path().read_text())
  assert len(export['attempts'])==5 and 'DEMO-01' in export['state']['hiddenProfiles']
  assert not any(k in json.dumps(export) for k in ('audio_key','user_id','recorderOwner'))
  print('PASS manifest sizes, story search, persisted visibility and downloaded progress')
  field=tutor()
  field.fill('Fictional library draft')
  p.wait_for_function("Object.keys(sessionStorage).some(k=>sessionStorage[k]==='Fictional library draft')")
  p.reload()
  assert tutor().input_value()=='Fictional library draft'
  p.set_viewport_size({'width':390,'height':405})
  field.focus()
  field.scroll_into_view_if_needed()
  assert field.evaluate('e=>document.activeElement===e && e.getBoundingClientRect().top<innerHeight')
  p.set_viewport_size({'width':1280,'height':850})
  click('Settings & connection')
  click('Sign out')
  click('Continue as Learner B')
  assert tutor().input_value()==''
  print('PASS two demo sessions in one tab, same-session reload and sign-out')
  click('Test room')
  assert not p.evaluate("Object.keys(sessionStorage).some(k=>sessionStorage[k]==='Fictional library draft')")
  p.set_viewport_size({'width':390,'height':700})
  click('Mic & camera check')
  p.evaluate("window.originalMedia=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('Denied','NotAllowedError')}; void 0")
  click('Enable camera & microphone')
  p.get_by_text(re.compile('Allow .* access for MMI Studio')).first.wait_for()
  p.evaluate("navigator.mediaDevices.getUserMedia=window.originalMedia; void 0")
  ctx.grant_permissions(['camera','microphone'],origin=origin)
  click('Enable camera & microphone')
  click('Record a 10-second check')
  p.get_by_text('Finish check',exact=True).first.wait_for()
  p.evaluate("document.querySelector('video[src]') || Array.from(document.querySelectorAll('video')).find(v=>v.srcObject)?.srcObject.getAudioTracks()[0].dispatchEvent(new Event('ended'))")
  p.get_by_text(re.compile('The device disconnected')).first.wait_for()
  click('Enable camera & microphone')
  click('Record a 10-second check')
  p.wait_for_timeout(900)
  click('Finish check')
  p.get_by_text('Check again',exact=True).first.wait_for()
  assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
  print('PASS narrow viewport, permission denial, synthetic video and audio retry')
  second=ctx.new_page()
  second.goto(origin)
  import uuid
  def request(page,owner,body=None):
   return page.evaluate("""async ([token,body])=>{
    const r=await fetch('/api/studio',{method:body?'POST':'GET',headers:{'Content-Type':'application/json','X-MMI-Recorder':token},body:body?JSON.stringify(body):undefined});
    return [r.status,await r.json()]
   }""",[owner,body])
  owner,other=str(uuid.uuid4()),str(uuid.uuid4())
  assert request(p,owner,{'action':'simulation-start','settings':{'count':1,'stationIds':['A04'],'captureVideo':False}})[0]==200
  assert request(second,other,{'action':'simulation-open'})[0]==409
  active=request(p,owner,{'action':'simulation-open'})[1]['state']['active']
  second.reload()
  mirror=request(second,other)[1]['state']['active']
  assert not mirror['ownedByThisWindow'] and mirror['openedAt']==active['openedAt']
  assert request(second,other,{'action':'start-answer','recordingId':active['recordingId']})[0]==409
  assert request(p,owner)[1]['state']['active']['openedAt']==active['openedAt']
  print('PASS competing browser windows preserve the recording owner and clock')
  p.evaluate("id=>sessionStorage.setItem('mmi-recording-window',id)",owner)
  p.add_init_script("""if(location.origin==='http://127.0.0.1:5173'&&window.top===window&&!sessionStorage.getItem('denied-once')){
    const media=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia=async c=>{
      if(sessionStorage.getItem('denied-once'))return media(c);
      sessionStorage.setItem('denied-once','1');
      throw new DOMException('Denied','NotAllowedError');
    };
  }""")
  p.reload()
  click('Retry device access')
  current=request(p,owner)[1]['state']['active']
  assert (current['recordingId'],current['openedAt'])==(active['recordingId'],active['openedAt'])
  print('PASS retry preserves attempt identity and the original deadline')
  p.locator('button.exam-button',has_text=re.compile('^Submit$')).first.wait_for()
  p.route('**/api/recording-upload*',lambda r:r.fulfill(status=400,json={'error':'Synthetic outage'}))
  p.wait_for_timeout(1200)
  p.locator('button.exam-button',has_text=re.compile('^Submit$')).first.click()
  p.get_by_text(re.compile('Your device copy is still available')).first.wait_for()
  storage="""async add=>new Promise((resolve,reject)=>{
    const req=indexedDB.open('mmi-studio-audio',1);
    req.onsuccess=()=>{
      const db=req.result,tx=db.transaction('drafts','readwrite'),store=tx.objectStore('drafts');
      if(add)store.put({id:'fixture',blob:new Blob(['abc'])});
      const all=store.getAll();
      tx.oncomplete=()=>{db.close();resolve(Object.fromEntries(all.result.map(d=>[d.id,d.blob.size])))};
      tx.onerror=()=>reject(tx.error);
    }
  })"""
  rid=active['recordingId']
  saved=p.evaluate(storage,True)
  assert saved[rid]>100 and saved['fixture']==3
  p.unroute('**/api/recording-upload*')
  p.reload()
  p.get_by_role('button',name='Submit recording',exact=True).wait_for()
  assert p.evaluate(storage,False)==saved
  p.goto('about:blank')
  import sqlite3,time
  with sqlite3.connect(os.environ['MMI_TEST_DATABASE']) as db:
   db.execute("UPDATE sessions SET state=json_set(state,'$.active.openedAt',?) WHERE user_id='demo-2'",(int(time.time()*1000)-490000,))
  second.reload()
  second.get_by_role('button',name=re.compile('Save recording & return')).click(timeout=7000)
  second.get_by_role('button',name=re.compile('Keep a device copy')).wait_for(state='hidden',timeout=10000)
  assert second.evaluate(storage,False)=={'fixture':3}
  result=request(second,other)[1]
  assert len([a for a in result['attempts'] if a['id']==rid])==1
  print('PASS failed upload, draft reload, expired-window recovery and selective removal')
  assert not errors,errors
 except Exception:
  print('Page',p.url,p.locator('body').inner_text()[:540],errors[:2])
  print(p.locator('button:visible').all_inner_texts()[:16])
  raise
 finally:b.close()
