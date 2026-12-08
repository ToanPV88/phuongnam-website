// Tab "Hình ảnh & video" trong trang quản trị. Không dùng innerHTML với dữ liệu (chống XSS).
// Ảnh và video được NÉN NGAY TRÊN TRÌNH DUYỆT trước khi gửi:
// - Ảnh: thu về cạnh dài ≤ 1920 px, WebP chất lượng 0,82 (trình duyệt cũ: JPEG) + ảnh nhỏ 640 px. Bỏ luôn EXIF (vị trí GPS).
// - Video: phát lại vào canvas và ghi lại bằng MediaRecorder ở ≤ 1280 px (720p), ~1,5 Mbps (MP4 nếu trình duyệt hỗ trợ, không thì WebM).
//   Mất thời gian bằng độ dài video; video dài quá 5 phút nên đưa lên YouTube rồi dán link.
// Sau đó gửi từng khúc ≤ 1,5 MB (mạng điện thoại chập chờn vẫn gửi lại được từng khúc).
export const MEDIA_ADMIN_HTML = `
<section id="view-media" hidden>
 <p class="hint">Ảnh và video ở đây hiện trên trang <a href="/hinh-anh-video/" target="_blank" rel="noopener">Hình ảnh &amp; video</a> và khối trên trang chủ. Chỉ đưa ảnh/video thật của công ty. Che hoặc tránh quay biển số, tên, số điện thoại trên kiện hàng nếu khách chưa đồng ý. Ảnh và video được <strong>tự nén</strong> trước khi tải lên; video nén mất thời gian bằng độ dài video, giữ trang này mở trong lúc nén.</p>
 <div class="box">
  <h3>Tải ảnh / video lên</h3>
  <input type="file" id="mfiles" accept="image/*,video/*" multiple>
  <div id="mqueue"></div>
  <p><button type="button" id="mstart" hidden>Nén &amp; tải lên</button> <span id="mstartmsg" role="status"></span></p>
 </div>
 <details class="box"><summary>Thêm video YouTube (cho video dài)</summary>
  <form id="myt" class="mform">
   <label>Link YouTube*<input name="youtube_url" required placeholder="https://youtu.be/…"></label>
   <label>Chú thích<input name="caption" maxlength="300" placeholder="Ví dụ: Bốc máy CNC lên xe tại xưởng Bình Dương"></label>
   <label>Địa điểm / tuyến<input name="place" maxlength="120" placeholder="Ví dụ: TP.HCM → Hà Nội"></label>
   <label>Ngày quay<input name="taken_at" type="date"></label>
   <label class="chk"><input type="checkbox" name="featured" value="1"> Hiện ở trang chủ</label>
   <button>Thêm</button><span id="mytmsg" role="status"></span>
  </form>
 </details>
 <div class="mbar"><div id="musage"></div><div class="mbar-track"><div id="mbarfill"></div></div></div>
 <div id="mlib" class="mlib"></div>
</section>`;

export const MEDIA_ADMIN_CSS = `
.mform{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:8px;align-items:end}.mform label{display:flex;flex-direction:column;gap:4px}.mform label.chk{flex-direction:row;align-items:center}
.mq{display:grid;grid-template-columns:96px 1fr;gap:10px;align-items:start;border:1px solid #e5e9f2;border-radius:8px;padding:8px;margin:8px 0;background:#fff}
.mq img,.mq video{width:96px;height:72px;object-fit:cover;border-radius:6px;background:#0a2a57}.mq .mform{grid-template-columns:repeat(auto-fill,minmax(180px,1fr))}
.mq progress{width:100%}.mq .st{font-size:13px}.mq.done{opacity:.6}.mq.err .st{color:#b91c1c}
.mbar{margin:12px 0;max-width:640px}.mbar-track{height:8px;background:#e5e9f2;border-radius:4px;overflow:hidden}#mbarfill{height:100%;background:#1d8139;width:0}
.mlib{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px}
.mcard{background:#fff;border-radius:8px;overflow:hidden;border:1px solid #e5e9f2;display:flex;flex-direction:column}.mcard.hid{opacity:.55}
.mcard .thumb{position:relative;aspect-ratio:4/3;background:#0a2a57}.mcard .thumb img{width:100%;height:100%;object-fit:cover;display:block}
.mcard .tags{position:absolute;left:6px;top:6px;display:flex;gap:4px;flex-wrap:wrap}.mcard .tags span{background:#000a;color:#fff;font-size:11px;padding:1px 6px;border-radius:4px}
.mcard .body{padding:8px;display:flex;flex-direction:column;gap:6px}.mcard .body input{width:100%}.mcard .acts{display:flex;gap:4px;flex-wrap:wrap}.mcard .acts button{padding:4px 8px;font-size:13px}
.mhv{position:fixed;left:-10px;top:0;width:2px;height:2px;opacity:.01;pointer-events:none}.mcard .acts .danger{background:#b91c1c;border-color:#b91c1c}.mcard .acts .light{background:#fff;color:#0f2a5c}`;

export const MEDIA_ADMIN_JS = `
(()=>{'use strict';const csrf=document.querySelector('meta[name=csrf]').content;const $=s=>document.querySelector(s);
const el=(t,props={},...kids)=>{const e=document.createElement(t);for(const[k,v]of Object.entries(props)){if(k==='class')e.className=v;else if(k.startsWith('on'))e.addEventListener(k.slice(2),v);else if(v!==false&&v!=null)e.setAttribute(k,v===true?'':v)}for(const c of kids)e.append(c instanceof Node?c:document.createTextNode(c??''));return e};
const MB=1e6;const fmtMB=b=>(b/MB).toFixed(b<10*MB?1:0).replace('.',',')+' MB';
const api=async(url,opt={})=>{const h={'X-CSRF-Token':csrf};if(typeof opt.body==='string')h['Content-Type']='application/json';const r=await fetch(url,{...opt,headers:{...h,...(opt.headers||{})},credentials:'same-origin'});if(r.status===401){location.href='/admin/login';throw new Error('auth')}return r};
let chunkSize=1536000,canDelete=false,loaded=false;
const MAX_VIDEO_S=300,MAX_VIDEO_BYTES=100*MB;
const today=d=>{const x=new Date(d);return isNaN(x)?'':new Date(x.getTime()-x.getTimezoneOffset()*6e4).toISOString().slice(0,10)};

// ---------- Nén ảnh ----------
const toBlob=(c,type,q)=>new Promise(r=>c.toBlob(r,type,q));
async function encode(c,q){let b=await toBlob(c,'image/webp',q);if(!b||b.type!=='image/webp')b=await toBlob(c,'image/jpeg',q);return b}
function scaled(src,w,h,max){const k=Math.min(1,max/Math.max(w,h));const c=document.createElement('canvas');c.width=Math.max(1,Math.round(w*k));c.height=Math.max(1,Math.round(h*k));const g=c.getContext('2d');g.imageSmoothingQuality='high';g.drawImage(src,0,0,c.width,c.height);return c}
async function decodeImage(file){try{return await createImageBitmap(file,{imageOrientation:'from-image'})}catch(e){const img=new Image();img.src=URL.createObjectURL(file);try{await img.decode()}catch{throw new Error('Trình duyệt không đọc được ảnh này (ảnh HEIC: trên iPhone chọn Cài đặt → Camera → Định dạng → Tương thích nhất, hoặc gửi ảnh qua Zalo rồi lưu lại).')}return img}}
async function compressImage(file){const src=await decodeImage(file);const w=src.width||src.naturalWidth,h=src.height||src.naturalHeight;const big=scaled(src,w,h,1920);let full=await encode(big,0.82);if(full.size>3.5*MB)full=await encode(big,0.6);const thumb=await encode(scaled(src,w,h,640),0.75);if(src.close)src.close();return{kind:'image',parts:{full,thumb},width:big.width,height:big.height}}

// ---------- Nén video ----------
const once=(t,ev)=>new Promise((res,rej)=>{const ok=()=>{t.removeEventListener('error',bad);res()};const bad=()=>{t.removeEventListener(ev,ok);rej(new Error('Trình duyệt không mở được video này'))};t.addEventListener(ev,ok,{once:true});t.addEventListener('error',bad,{once:true})});
function recMime(){if(!window.MediaRecorder||!HTMLCanvasElement.prototype.captureStream)return'';return['video/mp4;codecs=avc1.42E01F,mp4a.40.2','video/mp4;codecs=avc1,mp4a.40.2','video/mp4','video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'].find(t=>MediaRecorder.isTypeSupported(t))||''}
async function compressVideo(job,onProg){const v=job.video;await job.primed;if(v.readyState<1)await once(v,'loadedmetadata');
 const dur=v.duration;if(!isFinite(dur)||dur<=0)throw new Error('Không đọc được độ dài video');
 if(dur>MAX_VIDEO_S)throw new Error('Video dài '+Math.round(dur/60)+' phút. Video trên 5 phút hãy đưa lên YouTube rồi dán link ở mục bên dưới.');
 const w=v.videoWidth,h=v.videoHeight;if(!w||!h)throw new Error('Không đọc được khung hình video');
 const k=Math.min(1,1280/Math.max(w,h));const cw=Math.round(w*k/2)*2,ch=Math.round(h*k/2)*2;
 // Ảnh bìa: khung hình ở giây thứ 1
 v.currentTime=Math.min(1,dur/2);await once(v,'seeked');const poster=await encode(scaled(v,w,h,640),0.78);
 const mime=recMime();const orig=job.file;const origOk=/^video\\/(mp4|webm)$/.test(orig.type)&&orig.size<=MAX_VIDEO_BYTES;
 if(!mime){if(origOk)return{kind:'video',parts:{video:orig,poster},width:w,height:h,duration_s:dur,note:'Trình duyệt này không nén được video, đã giữ bản gốc.'};throw new Error('Trình duyệt này không nén được video. Dùng Chrome (máy tính/Android) hoặc Safari trên iPhone.')}
 const c=document.createElement('canvas');c.width=cw;c.height=ch;const g=c.getContext('2d');const stream=c.captureStream(30);
 let noAudio=false;try{const ac=job.ac;if(ac){if(!job.srcNode)job.srcNode=ac.createMediaElementSource(v);const dest=ac.createMediaStreamDestination();job.srcNode.connect(dest);for(const t of dest.stream.getAudioTracks())stream.addTrack(t);if(ac.state!=='running')await ac.resume().catch(()=>{})}}catch{noAudio=true}
 const vbps=Math.round(1500000*Math.max(0.35,(cw*ch)/(1280*720)));
 const rec=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:vbps,audioBitsPerSecond:96000});const parts=[];rec.ondataavailable=e=>{if(e.data&&e.data.size)parts.push(e.data)};const stopped=new Promise(r=>rec.onstop=r);
 v.currentTime=0;await once(v,'seeked');let drawing=true;
 const draw=()=>{if(!drawing)return;g.drawImage(v,0,0,cw,ch);onProg(Math.min(1,v.currentTime/dur));if(v.requestVideoFrameCallback)v.requestVideoFrameCallback(draw);else requestAnimationFrame(draw)};
 g.drawImage(v,0,0,cw,ch);rec.start(1000);v.muted=false;v.volume=1;
 try{await v.play()}catch{v.muted=true;noAudio=true;await v.play()}
 draw();const ended=new Promise(r=>v.addEventListener('ended',r,{once:true}));let guard;const stuck=new Promise((_,rej)=>{guard=setTimeout(()=>rej(new Error('Nén video bị dừng (trang bị ẩn hoặc máy quá tải). Giữ trang mở và thử lại.')),(dur*2+20)*1000)});
 try{await Promise.race([ended,stuck])}catch(e){drawing=false;try{rec.stop()}catch{}v.pause();throw e}finally{clearTimeout(guard)}drawing=false;await new Promise(r=>setTimeout(r,250));rec.stop();await stopped;
 const out=new Blob(parts,{type:mime.split(';')[0]});
 if(out.size<1000){if(origOk)return{kind:'video',parts:{video:orig,poster},width:w,height:h,duration_s:dur,note:'Nén không thành công, đã giữ bản gốc.'};throw new Error('Nén video không thành công.')}
 if(out.size>=orig.size&&origOk)return{kind:'video',parts:{video:orig,poster},width:w,height:h,duration_s:dur,note:'Bản gốc đã nhỏ, giữ nguyên.'};
 if(out.size>MAX_VIDEO_BYTES)throw new Error('Video sau khi nén vẫn lớn hơn 100 MB. Hãy cắt ngắn hoặc đưa lên YouTube.');
 return{kind:'video',parts:{video:out,poster},width:cw,height:ch,duration_s:dur,note:noAudio?'Trình duyệt không cho ghi tiếng, video sẽ không có tiếng.':''}}

// ---------- Tải lên theo khúc ----------
async function upload(job,res,onProg){const parts={};for(const[n,b]of Object.entries(res.parts))parts[n]={mime:b.type.split(';')[0],bytes:b.size};
 const f=job.form;const r=await api('/api/admin/media',{method:'POST',body:JSON.stringify({kind:res.kind,caption:f.caption.value,place:f.place.value,taken_at:f.taken_at.value,featured:f.featured.checked,width:res.width,height:res.height,duration_s:res.duration_s,original_bytes:job.file.size,parts})});
 const d=await r.json();if(!r.ok)throw new Error(d.message||Object.values(d.errors||{}).join('; ')||('Lỗi '+r.status));
 const cs=d.chunk_size||chunkSize;const total=Object.values(res.parts).reduce((a,b)=>a+b.size,0);let sent=0;
 for(const[n,b]of Object.entries(res.parts)){const count=Math.ceil(b.size/cs);for(let i=0;i<count;i++){const slice=b.slice(i*cs,Math.min(b.size,(i+1)*cs));let ok=false,last='';
  for(let t=0;t<4&&!ok;t++){try{const x=await api('/api/admin/media/'+d.id+'/chunk/'+n+'/'+i,{method:'PUT',headers:{'Content-Type':'application/octet-stream'},body:slice});ok=x.ok;if(!ok)last='Lỗi '+x.status}catch(e){last=e.message}if(!ok)await new Promise(r=>setTimeout(r,1500*(t+1)))}
  if(!ok){await api('/api/admin/media/'+d.id,{method:'DELETE'}).catch(()=>{});throw new Error('Mất kết nối khi tải lên ('+last+'). Thử lại.')}
  sent+=slice.size;onProg(sent/total)}}
 const c=await api('/api/admin/media/'+d.id+'/complete',{method:'POST',body:'{}'});if(!c.ok)throw new Error('Tải lên chưa đủ, thử lại.');return d.id}

// ---------- Hàng chờ ----------
let jobs=[];
$('#mfiles').addEventListener('change',e=>{for(const file of e.target.files){const isV=file.type.startsWith('video/'),isI=file.type.startsWith('image/')||/\\.(heic|heif)$/i.test(file.name);if(!isV&&!isI)continue;
 const url=URL.createObjectURL(file);const prev=isV?el('video',{src:url,muted:true,playsinline:true,preload:'metadata'}):el('img',{src:url,alt:''});
 const form=el('div',{class:'mform'},el('label',{},'Chú thích',el('input',{name:'caption',maxlength:'300',placeholder:isV?'Ví dụ: Chằng buộc máy trên xe':'Ví dụ: Xếp nội thất lên xe tại kho'})),el('label',{},'Địa điểm / tuyến',el('input',{name:'place',maxlength:'120',placeholder:'Ví dụ: TP.HCM → Hà Nội'})),el('label',{},'Ngày chụp',el('input',{name:'taken_at',type:'date',value:today(file.lastModified)})),el('label',{class:'chk'},el('input',{type:'checkbox',name:'featured'}),' Hiện ở trang chủ'));
 const f={};for(const i of form.querySelectorAll('input'))f[i.name]=i;
 const st=el('div',{class:'st'},(isV?'Video ':'Ảnh ')+fmtMB(file.size)+' · chờ tải lên');const bar=el('progress',{max:'1',value:'0',hidden:true});
 const rm=el('button',{type:'button',class:'light',onclick:()=>{jobs=jobs.filter(j=>j!==job);row.remove();if(!jobs.length)$('#mstart').hidden=true}},'Bỏ');
 const row=el('div',{class:'mq'},prev,el('div',{},el('strong',{},file.name),form,bar,st,rm));const job={file,isV,row,form:f,st,bar,rm};jobs.push(job);$('#mqueue').append(row)}
 e.target.value='';$('#mstart').hidden=!jobs.length});
$('#mstart').addEventListener('click',()=>{
 // Chuẩn bị video ngay trong lần bấm (Safari chỉ cho phát có tiếng khi người dùng vừa bấm)
 let ac=null;try{const AC=window.AudioContext||window.webkitAudioContext;if(AC&&jobs.some(j=>j.isV)){ac=new AC();ac.resume().catch(()=>{})}}catch{}
 for(const j of jobs)if(j.isV&&!j.video){const v=el('video',{playsinline:true,preload:'auto',class:'mhv'});v.src=URL.createObjectURL(j.file);document.body.append(v);
  // Tiếng đi vào bộ ghi chứ không ra loa
  try{if(ac)j.srcNode=ac.createMediaElementSource(v)}catch{}
  j.primed=v.play().then(()=>v.pause()).catch(()=>{});j.video=v;j.ac=ac}
 run()});
let running=false;
async function run(){if(running)return;running=true;$('#mstart').disabled=true;$('#mfiles').disabled=true;let ok=0,bad=0;
 for(const job of [...jobs]){job.rm.hidden=true;job.bar.hidden=false;job.row.classList.remove('err');
  try{job.st.textContent=job.isV?'Đang nén video (mất khoảng '+(job.video&&isFinite(job.video.duration)?Math.ceil(job.video.duration/60)+' phút':'bằng độ dài video')+', giữ trang mở)…':'Đang nén ảnh…';
   const res=job.isV?await compressVideo(job,p=>{job.bar.value=p*0.7;job.st.textContent='Đang nén video '+Math.round(p*100)+'%…'}):await compressImage(job.file);
   const size=Object.values(res.parts).reduce((a,b)=>a+b.size,0);const info=fmtMB(job.file.size)+' → '+fmtMB(size)+(res.note?' · '+res.note:'');
   job.st.textContent='Đang tải lên ('+info+')…';const base=job.isV?0.7:0;
   await upload(job,res,p=>{job.bar.value=base+p*(1-base)});
   job.bar.value=1;job.st.textContent='Xong ('+info+')';job.row.classList.add('done');jobs=jobs.filter(j=>j!==job);ok++}
  catch(e){job.st.textContent='Lỗi: '+(e.message||e);job.row.classList.add('err');job.rm.hidden=false;bad++}
  finally{if(job.video){job.video.pause();URL.revokeObjectURL(job.video.src);job.video.remove();job.video=null;job.srcNode=null}}}
 running=false;$('#mstart').disabled=false;$('#mfiles').disabled=false;$('#mstart').hidden=!jobs.length;$('#mstartmsg').textContent=' Đã tải '+ok+(bad?(', lỗi '+bad+' (sửa rồi bấm lại)'):'');
 setTimeout(()=>{for(const r of document.querySelectorAll('.mq.done'))r.remove()},4000);load()}

$('#myt').addEventListener('submit',async e=>{e.preventDefault();const f=e.target;const r=await api('/api/admin/media',{method:'POST',body:JSON.stringify({kind:'youtube',youtube_url:f.youtube_url.value,caption:f.caption.value,place:f.place.value,taken_at:f.taken_at.value,featured:f.featured.checked})});const d=await r.json();
 $('#mytmsg').textContent=r.ok?' Đã thêm':(' '+(d.message||Object.values(d.errors||{}).join('; ')||('Lỗi '+r.status)));if(r.ok){f.reset();load()}});

// ---------- Thư viện ----------
const KIND={image:'Ảnh',video:'Video',youtube:'YouTube'};
async function patch(id,body){const r=await api('/api/admin/media/'+id,{method:'PATCH',body:JSON.stringify(body)});if(!r.ok){const d=await r.json().catch(()=>({}));alert(d.message||Object.values(d.errors||{}).join('; ')||'Lỗi '+r.status)}return r.ok}
async function load(){const r=await api('/api/admin/media');const d=await r.json();if(!r.ok){$('#mlib').replaceChildren(el('p',{class:'err'},d.message||('Lỗi '+r.status)));return}
 loaded=true;chunkSize=d.chunk_size;canDelete=d.can_delete;const u=d.usage;const pct=Math.min(100,u.used_bytes/u.quota_bytes*100);
 $('#musage').textContent='Đã dùng '+fmtMB(u.used_bytes)+' / '+fmtMB(u.quota_bytes)+' ('+u.count+' mục). Video chiếm nhiều chỗ nhất; video dài nên để trên YouTube.';$('#mbarfill').style.width=pct+'%';$('#mbarfill').style.background=pct>85?'#b91c1c':'#1d8139';
 const lib=$('#mlib');lib.replaceChildren();if(!d.items.length){lib.append(el('p',{class:'muted'},'Chưa có ảnh hay video nào. Chọn file ở trên để bắt đầu.'));return}
 d.items.forEach((x,i)=>{const cap=el('input',{value:x.caption,maxlength:'300',placeholder:'Chú thích'});const place=el('input',{value:x.place,maxlength:'120',placeholder:'Địa điểm / tuyến'});const date=el('input',{type:'date',value:x.taken_at});const msg=el('span',{role:'status',class:'muted'});
  const vis=x.status==='VISIBLE';const tags=el('div',{class:'tags'},el('span',{},KIND[x.kind]),el('span',{},vis?'Đang hiện':'Đang ẩn'),x.featured?el('span',{},'Trang chủ'):'',x.bytes?el('span',{},fmtMB(x.bytes)):'');
  const thumb=el('div',{class:'thumb'},x.thumb?el('img',{src:x.thumb,alt:'',loading:'lazy'}):'',tags);
  if(x.kind!=='youtube'&&x.src){thumb.style.cursor='pointer';thumb.title='Xem';thumb.addEventListener('click',()=>window.open(x.src,'_blank','noopener'))}
  const acts=el('div',{class:'acts'},
   el('button',{type:'button',onclick:async()=>{if(await patch(x.id,{caption:cap.value,place:place.value,taken_at:date.value}))msg.textContent=' Đã lưu'}},'Lưu'),
   el('button',{type:'button',class:'light',onclick:async()=>{if(await patch(x.id,{status:vis?'HIDDEN':'VISIBLE'}))load()}},vis?'Ẩn':'Hiện lại'),
   el('button',{type:'button',class:'light',onclick:async()=>{if(await patch(x.id,{featured:!x.featured}))load()}},x.featured?'Bỏ khỏi trang chủ':'Lên trang chủ'),
   el('button',{type:'button',class:'light',disabled:i===0,title:'Đưa lên trước',onclick:async()=>{await api('/api/admin/media/'+x.id+'/move',{method:'POST',body:JSON.stringify({dir:'up'})});load()}},'↑'),
   el('button',{type:'button',class:'light',disabled:i===d.items.length-1,title:'Đưa xuống sau',onclick:async()=>{await api('/api/admin/media/'+x.id+'/move',{method:'POST',body:JSON.stringify({dir:'down'})});load()}},'↓'),
   canDelete?el('button',{type:'button',class:'danger',onclick:async()=>{if(!confirm('Xóa hẳn '+(KIND[x.kind]||'mục').toLowerCase()+' này khỏi website và kho lưu trữ? Không khôi phục được.'))return;const r=await api('/api/admin/media/'+x.id,{method:'DELETE'});if(r.ok)load();else alert('Không xóa được (lỗi '+r.status+')')}},'Xóa'):'');
  lib.append(el('div',{class:'mcard'+(vis?'':' hid'),'data-id':String(x.id)},thumb,el('div',{class:'body'},cap,place,date,acts,msg)))})}
document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>{if(b.dataset.view==='media'&&!running)load()}));
window.addEventListener('beforeunload',e=>{if(running){e.preventDefault();e.returnValue=''}});
})();`;
