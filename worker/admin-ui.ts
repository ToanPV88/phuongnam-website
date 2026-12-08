import { CTV_ADMIN_CSS, CTV_ADMIN_HTML, CTV_ADMIN_JS } from './ctv-admin-ui';
import { MEDIA_ADMIN_CSS, MEDIA_ADMIN_HTML, MEDIA_ADMIN_JS } from './media-admin-ui';
// Giao diện quản trị tối thiểu, phục vụ từ Worker sau khi xác thực. Không dùng innerHTML với dữ liệu lead (chống XSS).
const STATUS_VN: Record<string, string> = { NEW: 'Mới', CONTACTED: 'Đã liên hệ', QUALIFIED: 'Có nhu cầu thật', QUOTED: 'Đã báo giá', WON: 'Chốt đơn', LOST: 'Không chốt', SPAM: 'Rác / spam' };
export const ADMIN_CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob: https://i.ytimg.com; media-src 'self' blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";

// Tab "Khách tiềm năng" và "Tin cần xe". Không dùng innerHTML với dữ liệu (chống XSS). Không có nút gửi: chủ DN tự sao chép và gửi.
const PROSPECT_JS = `
(()=>{'use strict';const csrf=document.querySelector('meta[name=csrf]').content;const role=document.querySelector('meta[name=role]').content;
const $=s=>document.querySelector(s);let ppage=1;let meta=null;
if(role!=='admin')document.querySelectorAll('.adminonly').forEach(e=>e.hidden=true);
const el=(t,props={},...kids)=>{const e=document.createElement(t);for(const[k,v]of Object.entries(props)){if(k==='class')e.className=v;else if(k.startsWith('on'))e.addEventListener(k.slice(2),v);else e.setAttribute(k,v)}for(const c of kids)e.append(c instanceof Node?c:document.createTextNode(c??''));return e};
const fmt=iso=>iso?new Date(iso).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}):'';
const api=async(url,opt={})=>{const r=await fetch(url,{...opt,headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},credentials:'same-origin'});if(r.status===401){location.href='/admin/login';throw new Error('auth')}return r};
const scoreEl=n=>el('span',{class:'sc '+(n>=70?'sc-hi':n>=50?'sc-mid':'')},String(n));
const safeUrl=u=>/^https?:\\/\\//.test(u||'')?u:'';
const ext=(u,t)=>safeUrl(u)?el('a',{href:safeUrl(u),target:'_blank',rel:'noopener noreferrer'},t||u):'';
function drafts(list){const box=el('div');if(!list.length){box.append(el('p',{class:'muted'},'Không có tin soạn sẵn (đã đánh dấu không liên hệ).'));return box}
for(const d of list){const ta=el('textarea',{rows:String(Math.min(14,d.text.split('\\n').length+2))});ta.value=d.text;const msg=el('span',{role:'status'});
const kids=[el('h4',{},d.channel),el('div',{class:'muted'},d.when)];if(d.subject){const s=el('input',{value:d.subject,class:'wide'});kids.push(el('label',{},'Tiêu đề: ',s))}
kids.push(ta,el('button',{type:'button',onclick:async()=>{try{await navigator.clipboard.writeText(ta.value);msg.textContent=' Đã sao chép'}catch{ta.select();msg.textContent=' Bấm Ctrl+C để sao chép'}}},'Sao chép'),msg);box.append(el('div',{class:'draft'},...kids))}
box.prepend(el('p',{class:'muted'},'Thay [tên người gửi] bằng tên của bạn. Sửa lại cho tự nhiên trước khi gửi.'));return box}
function fillMeta(m){if(meta)return;meta=m;const f=$('#pfilters');for(const[k,v]of Object.entries(m.statuses))f.status.append(el('option',{value:k},v));for(const[k,v]of Object.entries(m.industries))f.industry.append(el('option',{value:k},v));for(const[k,v]of Object.entries(m.provinces))f.province.append(el('option',{value:k},v))}
const pqs=()=>{const p=new URLSearchParams(new FormData($('#pfilters')));for(const[k,v]of[...p])if(!v)p.delete(k);return p};
async function loadProspects(){const p=pqs();p.set('page',ppage);const r=await api('/api/admin/prospects?'+p);const d=await r.json();fillMeta(d);const tb=$('#prospects tbody');tb.replaceChildren();
for(const x of d.items){tb.append(el('tr',{'data-id':x.id,onclick:()=>openProspect(x.id)},el('td',{},scoreEl(x.score)),el('td',{},x.name,el('div',{class:'muted'},x.address||'')),el('td',{},d.industries[x.industry]||x.industry),el('td',{},d.provinces[x.province]||''),
el('td',{},x.phone?el('div',{},el('a',{href:'tel:'+x.phone,onclick:e=>e.stopPropagation()},x.phone)):'',x.website?el('div',{},ext(x.website,'website')):'',x.email?el('div',{},x.email):''),el('td',{},el('span',{class:'badge'},d.statuses[x.status]||x.status))))}
if(!d.items.length)tb.append(el('tr',{},el('td',{colspan:'6'},'Chưa có doanh nghiệp nào. Danh sách tự cập nhật sáng thứ Hai, hoặc bạn nhập danh sách CSV bên dưới.')));
const pages=Math.max(1,Math.ceil(d.total/d.page_size));$('#ppageinfo').textContent='Trang '+d.page+'/'+pages+' · '+d.total+' doanh nghiệp';$('#pprev').disabled=ppage<=1;$('#pnext').disabled=ppage>=pages;
$('#plast').textContent=d.last_run?('Lần cập nhật gần nhất: '+fmt(d.last_run.finished_at||d.last_run.started_at)+' · '+(d.last_run.found??0)+' doanh nghiệp mới'):'Chưa chạy lần cập nhật hàng tuần nào.'}
async function openProspect(id,flash){const r=await api('/api/admin/prospects/'+id);const d=await r.json();const P=d.prospect;const box=$('#pdetail');box.hidden=false;
const dl=el('dl');for(const[k,v]of[['Điểm',P.score],['Lý do',P.score_reasons],['Ngành',meta&&meta.industries[P.industry]||P.industry],['Tỉnh',meta&&meta.provinces[P.province]||P.province],['Địa chỉ',P.address],['SĐT',P.phone],['Website',P.website],['Email',P.email],['Nguồn',P.source==='osm'?'OpenStreetMap':'Bạn tự nhập'],['Lần đầu thấy',fmt(P.first_seen)],['Đã liên hệ lúc',fmt(P.contacted_at)]])dl.append(el('dt',{},k),el('dd',{},v==null?'':String(v)));
const st=el('select');for(const[k,v]of Object.entries(meta.statuses)){const o=el('option',{value:k},v);if(k===P.status)o.selected=true;st.append(o)}
const note=el('textarea',{rows:'3',placeholder:'Ghi chú nội bộ'});note.value=P.note||'';const msg=el('p',{role:'status'},flash||'');
const save=el('button',{onclick:async()=>{const r=await api('/api/admin/prospects/'+id,{method:'PATCH',body:JSON.stringify({status:st.value,note:note.value})});if(r.ok){loadProspects();openProspect(id,'Đã lưu')}else msg.textContent='Lỗi '+r.status}},'Lưu');
const dnc=el('button',{onclick:async()=>{if(!confirm('Đánh dấu không liên hệ nữa và xóa SĐT/email của doanh nghiệp này?'))return;await api('/api/admin/prospects/'+id,{method:'PATCH',body:JSON.stringify({status:'DO_NOT_CONTACT'})});loadProspects();openProspect(id,'Đã đánh dấu không liên hệ')}},'Không liên hệ nữa');
box.replaceChildren(el('button',{onclick:()=>{box.hidden=true}},'Đóng'),el('h2',{},P.name),dl,el('h3',{},'Cập nhật'),el('label',{},'Trạng thái ',st),note,save,' ',dnc,msg,el('h3',{},'Tin chào hàng soạn sẵn'),drafts(d.drafts))}
$('#pfilters').addEventListener('submit',e=>{e.preventDefault();ppage=1;loadProspects()});$('#pprev').onclick=()=>{ppage--;loadProspects()};$('#pnext').onclick=()=>{ppage++;loadProspects()};
$('#pimport').onclick=async()=>{const r=await api('/api/admin/prospects/import',{method:'POST',body:JSON.stringify({csv:$('#pcsv').value})});const d=await r.json();$('#pimportmsg').textContent=r.ok?(' Đã nhập '+d.imported+', bỏ qua '+d.skipped):(' Lỗi: '+Object.values(d.errors||{}).join('; '));if(r.ok){$('#pcsv').value='';loadProspects()}};
async function loadPosts(){const st=$('#wfilters').status.value;const r=await api('/api/admin/watch/posts?status='+st);const d=await r.json();const tb=$('#posts tbody');tb.replaceChildren();
for(const x of d.items)tb.append(el('tr',{'data-id':x.id,onclick:()=>openPost(x.id)},el('td',{},fmt(x.found_at)),el('td',{},scoreEl(x.score)),el('td',{},x.route||''),el('td',{},x.title||'',el('div',{class:'muted'},(x.snippet||'').slice(0,160))),el('td',{},x.source||'Bạn dán'),el('td',{},el('span',{class:'badge'},d.statuses[x.status]||x.status))));
if(!d.items.length)tb.append(el('tr',{},el('td',{colspan:'6'},'Chưa có tin nào đạt. Xem mục "Tin bị loại" bên dưới để biết nguồn đang trả về gì, hoặc dán tin bạn thấy.')));
const sb=$('#wsources tbody');sb.replaceChildren();for(const s of d.sources){const tog=el('button',{type:'button',onclick:async e=>{e.stopPropagation();await api('/api/admin/watch/sources/'+s.id,{method:'PATCH',body:JSON.stringify({enabled:!s.enabled})});loadPosts()}},s.enabled?'Tạm dừng':'Bật lại');
const del=el('button',{type:'button',onclick:async()=>{if(!confirm('Xóa nguồn này?'))return;await api('/api/admin/watch/sources/'+s.id,{method:'DELETE'});loadPosts()}},'Xóa');
sb.append(el('tr',{},el('td',{},s.name,el('div',{class:'muted'},s.url.slice(0,70))),el('td',{},fmt(s.last_checked_at)),el('td',{},s.enabled?(s.last_status||'chưa quét'):'đang tạm dừng'),el('td',{},role==='admin'?tog:'',' ',role==='admin'?del:'')))}
if(!d.sources.length)sb.append(el('tr',{},el('td',{colspan:'4'},'Chưa có nguồn nào.')));
const rb=$('#wruns tbody');rb.replaceChildren();for(const x of d.runs)rb.append(el('tr',{},el('td',{},fmt(x.started_at)),el('td',{},String(x.checked)),el('td',{},String(x.found)),el('td',{},String(x.alerted)),el('td',{},x.error||'')));loadRejects()}
async function loadRejects(){const r=await api('/api/admin/watch/rejects');if(!r.ok)return;const d=await r.json();$('#wrejsum').textContent=d.summary.length?('Theo lý do: '+d.summary.map(x=>x.reason+' '+x.n).join(' · ')):'';const tb=$('#wrejects tbody');tb.replaceChildren();
for(const x of d.items){const keep=el('button',{type:'button',onclick:async()=>{const k=await api('/api/admin/watch/rejects/'+x.id+'/keep',{method:'POST'});if(k.ok){const j=await k.json();loadPosts();if(j.id)openPost(j.id,'Đã đưa vào danh sách')}}},'Đưa vào danh sách');
tb.append(el('tr',{},el('td',{},fmt(x.found_at)),el('td',{},ext(x.url,x.title||x.url),el('div',{class:'muted'},(x.snippet||'').slice(0,160))),el('td',{},x.reason||''),el('td',{},x.source||''),el('td',{},keep)))}
if(!d.items.length)tb.append(el('tr',{},el('td',{colspan:'5'},'Chưa có tin nào bị loại.')))}
async function openPost(id,flash){const r=await api('/api/admin/watch/posts/'+id);const d=await r.json();const P=d.post;const box=$('#wdetail');box.hidden=false;
const dl=el('dl');for(const[k,v]of[['Điểm',P.score],['Lý do',P.reasons],['Tuyến',P.route],['Tìm thấy',fmt(P.found_at)],['Đăng lúc',P.published_at]])dl.append(el('dt',{},k),el('dd',{},v==null?'':String(v)));
if(P.source_key){let D={};try{D=JSON.parse(P.details||'{}')}catch{}const L={origin_province:'Đi (tỉnh)',origin_district:'Đi (quận/huyện)',origin_address:'Địa chỉ lấy',destination_province:'Đến (tỉnh)',destination_district:'Đến (quận/huyện)',destination_address:'Địa chỉ giao',cargo_type:'Loại hàng',cargo_weight_kg:'Khối lượng (kg)',cargo_volume_m3:'Thể tích (m³)',vehicle_type:'Loại xe',vehicle_capacity_tons:'Tải trọng xe (tấn)',vehicle_quantity:'Số xe',transport_date:'Ngày chở',pickup_time:'Giờ lấy',expected_price:'Giá đưa ra',contact_name:'Người liên hệ',contact_phone:'SĐT',contact_channel:'Kênh',contact_url:'Link liên hệ',group_name:'Nhóm'};
for(const[k,v]of[['Nguồn crawler',P.source_key],['Loại tin',P.lead_type],['Thuộc tính',P.flags],['Báo Telegram',P.notify_state]])dl.append(el('dt',{},k),el('dd',{},v==null?'':String(v)));
for(const k of Object.keys(L))if(D[k]!=null)dl.append(el('dt',{},L[k]),el('dd',{},String(D[k])))}
const mk=(s,t)=>el('button',{onclick:async()=>{await api('/api/admin/watch/posts/'+id,{method:'PATCH',body:JSON.stringify({status:s})});loadPosts();openPost(id,'Đã lưu')}},t);
box.replaceChildren(el('button',{onclick:()=>{box.hidden=true}},'Đóng'),el('h2',{},P.title||'Tin cần xe'),P.url?el('p',{},ext(P.url,'Mở bài gốc ↗')):'',el('p',{},P.snippet||''),dl,mk('REPLIED','Đã trả lời'),' ',mk('IGNORED','Bỏ qua'),el('p',{role:'status'},flash||''),el('h3',{},'Trả lời soạn sẵn'),drafts(d.drafts))}
$('#wfilters').addEventListener('submit',e=>{e.preventDefault();loadPosts()});
const ws=$('#wscan');if(ws)ws.onclick=async()=>{$('#wscanmsg').textContent=' Đang quét…';const r=await api('/api/admin/watch/scan',{method:'POST'});const d=await r.json();$('#wscanmsg').textContent=r.ok?(' Đã xem '+d.checked+' tin, '+d.found+' tin mới, loại '+(d.rejected||0)+', báo '+d.alerted+' tin'+(d.error?' · lỗi: '+d.error:'')):' Lỗi '+r.status;loadPosts()};
async function analyze(save){const r=await api('/api/admin/watch/analyze',{method:'POST',body:JSON.stringify({text:$('#wtext').value,url:$('#wurl').value,save})});const d=await r.json();const out=$('#wresult');
if(!r.ok){out.replaceChildren(el('p',{class:'err'},Object.values(d.errors||{}).join('; ')||'Lỗi'));return}
out.replaceChildren(el('p',{},'Điểm ',scoreEl(d.score),' · ',d.route?('Tuyến: '+d.route):'Chưa nhận ra tuyến công ty chạy',' · ',d.reasons.join('; ')||'không có dấu hiệu cần xe'),d.offer?el('p',{class:'err'},'Tin này giống quảng cáo của bên vận tải khác, có thể không phải khách.'):'',save&&d.id?el('p',{},'Đã lưu vào danh sách.'):'',drafts(d.drafts));if(save)loadPosts()}
$('#wanalyze').onclick=()=>analyze(false);$('#wsave').onclick=()=>analyze(true);
$('#wsrcform').addEventListener('submit',async e=>{e.preventDefault();const body=Object.fromEntries(new FormData(e.target));const r=await api('/api/admin/watch/sources',{method:'POST',body:JSON.stringify(body)});const d=await r.json();$('#wsrcmsg').textContent=r.ok?' Đã thêm':(' Lỗi: '+Object.values(d.errors||{}).join('; '));if(r.ok){e.target.reset();loadPosts()}});
async function loadTenders(){const f=$('#tfilters');const p=new URLSearchParams();if(f.status.value)p.set('status',f.status.value);if(f.all.checked)p.set('all','1');const r=await api('/api/admin/tenders?'+p);const d=await r.json();const tb=$('#tenders tbody');tb.replaceChildren();
for(const x of d.items){const st=el('select',{onchange:async()=>{await api('/api/admin/tenders/'+x.id,{method:'PATCH',body:JSON.stringify({status:st.value})})}});for(const[k,v]of Object.entries(d.statuses)){const o=el('option',{value:k},v);if(k===x.status)o.selected=true;st.append(o)}
tb.append(el('tr',{},el('td',{},fmt(x.found_at),el('div',{class:'muted'},x.published_at||'')),el('td',{},ext(x.url,x.title||x.url),el('div',{class:'muted'},(x.snippet||'').slice(0,240))),el('td',{},x.deadline||''),el('td',{},x.matched?(x.keywords||''):'không liên quan'),el('td',{},st)))}
if(!d.items.length)tb.append(el('tr',{},el('td',{colspan:'5'},'Chưa có gói thầu vận chuyển nào. Gói vận chuyển không nhiều, có tuần không có gói nào.')));
$('#tnext').textContent=d.next_at?('Lượt quét kế tiếp khoảng '+fmt(d.next_at)+' (chỉ trong 7:00–21:00).'):'';
const rb=$('#truns tbody');rb.replaceChildren();for(const x of d.runs)rb.append(el('tr',{},el('td',{},fmt(x.started_at)),el('td',{},String(x.checked)),el('td',{},String(x.found)),el('td',{},x.error||'')))}
$('#tfilters').addEventListener('submit',e=>{e.preventDefault();loadTenders()});
const ts=$('#tscan');if(ts)ts.onclick=async()=>{$('#tscanmsg').textContent=' Đang quét…';const r=await api('/api/admin/tenders/scan',{method:'POST'});const d=await r.json();$('#tscanmsg').textContent=r.ok?(' Đã xem '+d.checked+' bài, '+d.found+' gói liên quan mới'+(d.error?' · lỗi: '+d.error:'')):' Lỗi '+r.status;loadTenders()};
document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>{if(b.dataset.view==='prospects')loadProspects();if(b.dataset.view==='posts')loadPosts();if(b.dataset.view==='tenders')loadTenders()}));
})();`;

const shell = (title: string, body: string, extraHead = '') => `<!doctype html><html lang="vi"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>${title}</title><link rel="stylesheet" href="/admin/app.css">${extraHead}</head><body>${body}</body></html>`;

export const loginPage = (err = '', disabled = false) => shell('Đăng nhập quản trị', `
<main class="login"><h1>Quản trị yêu cầu báo giá</h1>
${disabled ? '<p class="err">Trang quản trị chưa được cấu hình xác thực (ADMIN_USERS/SESSION_SECRET hoặc Cloudflare Access). Xem docs/RUNBOOK.md.</p>' : `
${err ? `<p class="err">${err}</p>` : ''}
<form method="post" action="/admin/login"><label>Tên đăng nhập<input name="u" autocomplete="username" required maxlength="64"></label>
<label>Mật khẩu<input name="p" type="password" autocomplete="current-password" required maxlength="256"></label>
<button type="submit">Đăng nhập</button></form>`}</main>`);

export const appPage = (csrf: string, user: string, role: string) => shell('Quản trị lead', `
<header class="top"><strong>Lead báo giá</strong><span class="who">${user.replace(/[<>&"]/g, '')} · ${role}</span>
<nav><button data-view="list" class="on">Danh sách</button><button data-view="stats">Nguồn marketing</button><button data-view="new">+ Nhập lead</button><button data-view="prospects">Khách tiềm năng</button><button data-view="posts">Tin cần xe</button><button data-view="tenders">Gói thầu</button><button data-view="ctv">Cộng tác viên</button><button data-view="media">Hình ảnh &amp; video</button></nav>
<form method="post" action="/admin/logout"><input type="hidden" name="csrf" value="${csrf}"><button>Đăng xuất</button></form></header>
<section id="view-list">
 <form id="filters" class="filters">
  <input name="q" placeholder="Tìm mã, công ty, tên, tuyến, SĐT">
  <select name="status"><option value="">Mọi trạng thái</option>${Object.entries(STATUS_VN).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
  <select name="channel"><option value="">Mọi nguồn</option>${['organic_search','paid_search','social','paid_social','referral','email','other_campaign','direct_unknown','offline_hotline','offline_zalo','referral_offline','offline_email','offline_walk_in','offline_other'].map((s) => `<option>${s}</option>`).join('')}</select>
  <label>Từ <input type="date" name="from"></label><label>Đến <input type="date" name="to"></label>
  <label class="chk"><input type="checkbox" name="hide_test" value="1"> Ẩn lead test</label>
  <button>Lọc</button>${role === 'admin' ? '<button type="button" id="export-xlsx">Xuất Excel</button><button type="button" id="export">Xuất CSV</button>' : ''}
 </form>
 <div class="tablewrap"><table id="leads"><thead><tr><th>Mã</th><th>Ngày (giờ VN)</th><th>Tuyến</th><th>Hàng</th><th>Liên hệ</th><th>Nguồn</th><th>Trạng thái</th></tr></thead><tbody></tbody></table></div>
 <div class="pager"><button id="prev">‹ Trước</button><span id="pageinfo"></span><button id="next">Sau ›</button></div>
 <aside id="detail" hidden></aside>
</section>
<section id="view-stats" hidden><p>Thống kê theo bộ lọc thời gian ở tab Danh sách. Nguồn sự thật cho lead là D1, không phải GA4.</p><div id="stats"></div></section>
<section id="view-new" hidden>
 <h2>Nhập lead từ hotline / Zalo / giới thiệu</h2>
 <form id="newlead" class="grid">
  <label>Kênh tiếp nhận*<select name="entry_channel" required><option value="hotline">Hotline</option><option value="zalo">Zalo</option><option value="referral">Người giới thiệu</option><option value="email">Email</option><option value="walk_in">Trực tiếp</option><option value="other">Khác</option></select></label>
  <label>Khách hàng<select name="customer_type"><option value="unknown">Chưa rõ</option><option value="new">Khách mới</option><option value="returning">Khách quay lại</option></select></label>
  <label>Người giới thiệu<input name="referred_by" maxlength="120"></label>
  <label>Khách tự khai biết qua<select name="self_reported_source"><option value="">—</option><option value="google">Google</option><option value="facebook-zalo">Facebook/Zalo</option><option value="gioi-thieu">Người quen giới thiệu</option><option value="khach-cu">Khách cũ</option><option value="khac">Khác</option></select></label>
  <label>Điểm lấy*<input name="pickup" required maxlength="200"></label>
  <label>Điểm giao*<input name="dropoff" required maxlength="200"></label>
  <label>Loại hàng*<select name="cargo_type" required><option value="hang-tieu-dung">Hàng tiêu dùng</option><option value="noi-that">Nội thất</option><option value="may-moc">Máy móc</option><option value="vat-lieu">Vật liệu</option><option value="bao-bi">Bao bì</option><option value="nong-san">Nông sản</option><option value="dien-tu">Điện tử</option><option value="khac">Khác</option></select></label>
  <label>SĐT*<input name="phone" required inputmode="tel" maxlength="20"></label>
  <label>Tên liên hệ<input name="contact_name" maxlength="100"></label>
  <label>Công ty<input name="company" maxlength="150"></label>
  <label>Khối lượng (kg)<input name="weight_kg" inputmode="decimal"></label>
  <label>Ghi chú<textarea name="notes" maxlength="1000"></textarea></label>
  <button>Lưu lead</button><p id="newmsg" role="status"></p>
 </form>
</section>
<section id="view-prospects" hidden>
 <p class="hint">Doanh nghiệp có thông tin liên hệ công khai (dữ liệu mở OpenStreetMap, tự cập nhật sáng thứ Hai) và danh sách bạn tự nhập. Điểm càng cao càng hợp với tuyến và loại hàng của công ty; doanh nghiệp mới thành lập/mới mở được cộng thêm. <strong>Hệ thống không tự gửi tin.</strong> Bạn mở từng doanh nghiệp, sửa tin soạn sẵn rồi tự gửi. Gọi 8:00 – 17:00, nhắn 7:00 – 22:00, mỗi nơi một lần; khách từ chối thì bấm "Không liên hệ nữa".</p>
 <form id="pfilters" class="filters">
  <input name="q" placeholder="Tìm tên, địa chỉ, SĐT">
  <select name="status"><option value="">Đang mở (bỏ "không phù hợp")</option></select>
  <select name="industry"><option value="">Mọi ngành</option></select>
  <select name="province"><option value="">Mọi tỉnh</option></select>
  <select name="min_score"><option value="">Mọi điểm</option><option value="50">Từ 50 điểm</option><option value="60">Từ 60 điểm</option><option value="70">Từ 70 điểm</option></select>
  <label class="chk"><input type="checkbox" name="new_week" value="1"> Mới trong 7 ngày</label>
  <button>Lọc</button>
 </form>
 <p id="plast" class="muted"></p>
 <div class="tablewrap"><table id="prospects"><thead><tr><th>Điểm</th><th>Doanh nghiệp</th><th>Ngành</th><th>Tỉnh</th><th>Liên hệ</th><th>Trạng thái</th></tr></thead><tbody></tbody></table></div>
 <div class="pager"><button id="pprev">‹ Trước</button><span id="ppageinfo"></span><button id="pnext">Sau ›</button></div>
 <details class="box adminonly"><summary>Nhập danh sách của bạn (CSV)</summary>
  <p class="muted">Dòng đầu là tiêu đề, có cột: Tên công ty, SĐT, Website, Email, Ngành, Tỉnh, Địa chỉ, Ngày thành lập (chỉ "Tên công ty" là bắt buộc). Chỉ nhập thông tin liên hệ công khai của doanh nghiệp. Mở file Excel → Lưu thành CSV → mở bằng Notepad → dán vào đây.</p>
  <textarea id="pcsv" rows="6" placeholder="Tên công ty,SĐT,Website,Ngành,Tỉnh"></textarea><button type="button" id="pimport">Nhập</button><span id="pimportmsg" role="status"></span>
 </details>
 <p class="muted">Dữ liệu doanh nghiệp: © OpenStreetMap contributors (ODbL).</p>
 <aside id="pdetail" class="side" hidden></aside>
</section>
<section id="view-posts" hidden>
 <p class="hint">Tin công khai có người cần xe, quét 9 lần/ngày lúc 6, 8, 10, 12, 14, 16, 18, 20, 22 giờ từ các nguồn RSS bên dưới (ví dụ Google Alerts). Tin đúng tuyến được báo qua Telegram. Tin bạn thấy trong nhóm Facebook/Zalo: dán vào ô "Dán tin" để chấm điểm và lấy câu trả lời soạn sẵn.</p>
 <form id="wfilters" class="filters"><select name="status"><option value="NEW">Mới</option><option value="REPLIED">Đã trả lời</option><option value="IGNORED">Bỏ qua</option><option value="ALL">Tất cả</option></select><button>Lọc</button><button type="button" id="wscan" class="adminonly">Quét ngay</button><span id="wscanmsg" role="status"></span></form>
 <div class="tablewrap"><table id="posts"><thead><tr><th>Tìm thấy</th><th>Điểm</th><th>Tuyến</th><th>Tin</th><th>Nguồn</th><th>Trạng thái</th></tr></thead><tbody></tbody></table></div>
 <details class="box" open><summary>Dán tin (từ nhóm Facebook, Zalo, chợ xe…)</summary>
  <textarea id="wtext" rows="4" placeholder="Dán nội dung bài đăng, ví dụ: Cần xe 5 tấn chở máy móc từ Bình Dương ra Hà Nội ngày mai"></textarea>
  <input id="wurl" placeholder="Link bài đăng (không bắt buộc)"><button type="button" id="wanalyze">Phân tích</button><button type="button" id="wsave">Lưu vào danh sách</button>
  <div id="wresult"></div>
 </details>
 <details class="box"><summary>Tin bị loại (14 ngày gần nhất)</summary>
  <p class="muted">Các tin nguồn RSS trả về nhưng bộ lọc cho là không phải khách cần xe (bài báo, quảng cáo của bên vận tải khác…). Nếu thấy tin bị loại nhầm, bấm "Đưa vào danh sách".</p>
  <p id="wrejsum" class="muted"></p>
  <div class="tablewrap"><table id="wrejects"><thead><tr><th>Tìm thấy</th><th>Tin</th><th>Lý do loại</th><th>Nguồn</th><th></th></tr></thead><tbody></tbody></table></div>
 </details>
 <details class="box"><summary>Nguồn đang theo dõi</summary>
  <div class="tablewrap"><table id="wsources"><thead><tr><th>Tên</th><th>Lần quét gần nhất</th><th>Kết quả</th><th></th></tr></thead><tbody></tbody></table></div>
  <form id="wsrcform" class="filters adminonly"><input name="name" placeholder="Tên, ví dụ: Google Alerts – cần xe HCM Hà Nội" maxlength="100"><input name="url" placeholder="https://www.google.com/alerts/feeds/..." required><button>Thêm nguồn</button><span id="wsrcmsg" role="status"></span></form>
  <p class="muted">Cách lấy link: xem docs/TIM-KHACH.md (Google Alerts → Hiển thị tùy chọn → Gửi tới: Nguồn cấp RSS).</p>
 </details>
 <details class="box"><summary>Các lần quét gần đây</summary><div class="tablewrap"><table id="wruns"><thead><tr><th>Bắt đầu</th><th>Đã xem</th><th>Tin mới</th><th>Đã báo</th><th>Lỗi</th></tr></thead><tbody></tbody></table></div></details>
 <aside id="wdetail" class="side" hidden></aside>
</section>
<section id="view-tenders" hidden>
 <p class="hint">Gói thầu có liên quan vận chuyển, chở hàng, thuê xe tải, lấy từ mục Thông báo mời thầu của Báo Đấu thầu (baodauthau.vn, công khai). Hệ thống quét từ 7:00 đến 21:00, mỗi lần cách nhau ngẫu nhiên 30 đến 60 phút. Muasamcong chặn đọc tự động nên không quét trực tiếp được; muốn dự thầu, mở bài gốc rồi tra mã gói trên muasamcong.</p>
 <form id="tfilters" class="filters"><select name="status"><option value="">Mọi trạng thái</option><option value="NEW">Mới</option><option value="FOLLOW">Đang theo</option><option value="IGNORED">Bỏ qua</option></select><label class="chk"><input type="checkbox" name="all" value="1"> Hiện cả gói không liên quan</label><button>Lọc</button><button type="button" id="tscan" class="adminonly">Quét ngay</button><span id="tscanmsg" role="status"></span></form>
 <p id="tnext" class="muted"></p>
 <div class="tablewrap"><table id="tenders"><thead><tr><th>Tìm thấy</th><th>Gói thầu</th><th>Đóng thầu</th><th>Từ khóa</th><th>Trạng thái</th></tr></thead><tbody></tbody></table></div>
 <details class="box"><summary>Các lần quét gần đây</summary><div class="tablewrap"><table id="truns"><thead><tr><th>Bắt đầu</th><th>Bài trên trang</th><th>Gói liên quan mới</th><th>Lỗi</th></tr></thead><tbody></tbody></table></div></details>
</section>
${CTV_ADMIN_HTML}
${MEDIA_ADMIN_HTML}
<script src="/admin/app.js" defer></script>`, `<meta name="csrf" content="${csrf}"><meta name="role" content="${role}">`);

export const ADMIN_CSS = `*{box-sizing:border-box}body{font:14px/1.45 system-ui,sans-serif;margin:0;color:#0f1f3d;background:#f5f7fb}
.top{display:flex;gap:12px;align-items:center;flex-wrap:wrap;padding:10px 16px;background:#0f2a5c;color:#fff}.top nav{display:flex;gap:6px;flex:1}
.top button{background:#ffffff22;color:#fff;border:0;padding:6px 10px;border-radius:6px;cursor:pointer}.top button.on{background:#f97316}
.who{opacity:.8}section{padding:16px}.filters{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px}.filters input,.filters select{padding:6px}
button{padding:6px 12px;border-radius:6px;border:1px solid #0f2a5c;background:#0f2a5c;color:#fff;cursor:pointer}
.tablewrap{overflow:auto;background:#fff;border-radius:8px}table{border-collapse:collapse;width:100%}th,td{padding:8px;border-bottom:1px solid #e5e9f2;text-align:left;vertical-align:top}
tr[data-id]{cursor:pointer}tr[data-id]:hover{background:#fff7ed}.badge{padding:2px 6px;border-radius:4px;background:#e5e9f2;font-size:12px}.b-NEW{background:#fde68a}.b-WON{background:#bbf7d0}.b-SPAM,.b-LOST{background:#fecaca}
.test{color:#b45309;font-size:11px}.pager{display:flex;gap:8px;align-items:center;margin-top:8px}
#detail,.side{position:fixed;right:0;top:0;bottom:0;width:min(520px,100%);background:#fff;box-shadow:-4px 0 20px #0003;padding:16px;overflow:auto}
#detail dl,.side dl{display:grid;grid-template-columns:140px 1fr;gap:4px 8px}#detail dt,.side dt{color:#5b6b8c}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:10px;max-width:960px}
.grid label,.login label{display:flex;flex-direction:column;gap:4px}input,select,textarea{font:inherit;padding:6px;border:1px solid #c5cde0;border-radius:6px}
.login{max-width:360px;margin:10vh auto;background:#fff;padding:24px;border-radius:12px;display:flex;flex-direction:column;gap:12px}.login form{display:flex;flex-direction:column;gap:12px}
.err{color:#b91c1c}.hint{background:#eef4ff;border-left:4px solid #1f6fd1;padding:8px 12px;max-width:960px}.muted{color:#5b6b8c;font-size:13px}.box{background:#fff;border-radius:8px;padding:10px 12px;margin:12px 0}.box summary{cursor:pointer;font-weight:600}.box textarea,.side textarea,.wide{width:100%}.draft{border:1px solid #e5e9f2;border-radius:8px;padding:8px;margin:8px 0}.draft h4{margin:0 0 4px}.sc{font-weight:700}.sc-hi{color:#1d8139}.sc-mid{color:#b45309}.stat{background:#fff;border-radius:8px;padding:12px;margin-bottom:12px}` + CTV_ADMIN_CSS + MEDIA_ADMIN_CSS;

export const ADMIN_JS = `(()=>{'use strict';const STATUS_VN=${JSON.stringify(STATUS_VN)};
const csrf=document.querySelector('meta[name=csrf]').content;const role=document.querySelector('meta[name=role]').content;
const $=s=>document.querySelector(s);let page=1;
const el=(t,props={},...kids)=>{const e=document.createElement(t);for(const[k,v]of Object.entries(props)){if(k==='class')e.className=v;else if(k.startsWith('on'))e.addEventListener(k.slice(2),v);else e.setAttribute(k,v)}for(const c of kids)e.append(c instanceof Node?c:document.createTextNode(c??''));return e};
const fmt=iso=>iso?new Date(iso).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}):'';
const api=async(url,opt={})=>{const r=await fetch(url,{...opt,headers:{'Content-Type':'application/json','X-CSRF-Token':csrf,...(opt.headers||{})},credentials:'same-origin'});if(r.status===401){location.href='/admin/login';throw new Error('auth')}return r};
const qs=()=>{const p=new URLSearchParams(new FormData($('#filters')));for(const[k,v]of[...p])if(!v)p.delete(k);return p};
async function load(){const p=qs();p.set('page',page);const r=await api('/api/admin/leads?'+p);const d=await r.json();const tb=$('#leads tbody');tb.replaceChildren();
for(const l of d.items){tb.append(el('tr',{'data-id':l.id,onclick:()=>openLead(l.id)},el('td',{},l.public_ref,l.is_test?el('div',{class:'test'},'TEST'):''),el('td',{},fmt(l.created_at)),el('td',{},l.pickup+' → '+l.dropoff),el('td',{},l.cargo_type),el('td',{},(l.contact_name||'')+' ',l.phone?el('a',{href:'tel:'+l.phone,onclick:e=>e.stopPropagation()},l.phone):'',el('div',{},l.company||'')),el('td',{},l.acquisition_channel,el('div',{},l.self_reported_source?('tự khai: '+l.self_reported_source):'')),el('td',{},el('span',{class:'badge b-'+l.status},STATUS_VN[l.status]||l.status))))}
const pages=Math.max(1,Math.ceil(d.total/d.page_size));$('#pageinfo').textContent='Trang '+d.page+'/'+pages+' · '+d.total+' lead';$('#prev').disabled=page<=1;$('#next').disabled=page>=pages}
async function openLead(id,flash){const r=await api('/api/admin/leads/'+id);const d=await r.json();const L=d.lead;const box=$('#detail');box.hidden=false;
const dl=el('dl');const rows=[['Mã',L.public_ref],['Tạo lúc',fmt(L.created_at)],['Điểm lấy',L.pickup],['Điểm giao',L.dropoff],['Loại hàng',L.cargo_type],['Hình thức',L.load_type],['Khối lượng (kg)',L.weight_kg],['Số kiện',L.pieces],['Kích thước',L.dimensions],['Ngày lấy',L.pickup_date],['VAT',L.vat],['Bốc xếp',L.loading_help],['Nhiều điểm giao',L.multi_drop],['SĐT',L.phone],['Tên',L.contact_name],['Công ty',L.company],['Ghi chú khách',L.notes],['Kênh tiếp nhận',L.entry_channel],['Nguồn (tự động)',L.acquisition_channel],['UTM',[L.utm_source,L.utm_medium,L.utm_campaign].filter(Boolean).join(' / ')],['Trang đích',L.landing_path],['Khách tự khai',L.self_reported_source],['Người giới thiệu',L.referred_by],['Loại khách',L.customer_type],['Phiên bản thông báo dữ liệu',L.privacy_notice_version]];
for(const[k,v]of rows){dl.append(el('dt',{},k),el('dd',{},v==null?'':String(v)))}
const st=el('select',{name:'status'});for(const [s,t] of Object.entries(STATUS_VN)){const o=el('option',{value:s},t);if(s===L.status)o.selected=true;st.append(o)}
const ct=el('select',{name:'customer_type'});for(const[v,t]of[['unknown','Chưa rõ'],['new','Khách mới'],['returning','Khách quay lại']]){const o=el('option',{value:v},t);if(v===L.customer_type)o.selected=true;ct.append(o)}
const note=el('textarea',{name:'note',placeholder:'Ghi chú nội bộ',maxlength:'2000'});const msg=el('p',{role:'status'},flash||'');
const save=el('button',{onclick:async()=>{const r=await api('/api/admin/leads/'+id,{method:'PATCH',body:JSON.stringify({status:st.value,customer_type:ct.value,note:note.value})});if(r.ok){load();await openLead(id,'Đã lưu')}else msg.textContent='Lỗi '+r.status;}},'Lưu thay đổi');
const hist=el('ul');for(const h of d.history)hist.append(el('li',{},fmt(h.created_at)+': '+(h.old_status||'∅')+' → '+h.new_status+' ('+h.changed_by+')'));
const notes=el('ul');for(const n of d.notes)notes.append(el('li',{},fmt(n.created_at)+' · '+n.author+': '+n.body));
const kids=[el('button',{onclick:()=>{box.hidden=true}},'Đóng'),el('h2',{},'Lead '+L.public_ref),dl,el('h3',{},'Cập nhật'),el('label',{},'Trạng thái ',st),el('label',{},' Loại khách ',ct),note,save,msg,el('h3',{},'Lịch sử trạng thái'),hist,el('h3',{},'Ghi chú'),notes];
if(role==='admin')kids.push(el('h3',{},'Xóa theo yêu cầu của khách'),el('button',{onclick:async()=>{if(prompt('Gõ XOA để xóa vĩnh viễn lead này')!=='XOA')return;const r=await api('/api/admin/leads/'+id,{method:'DELETE'});if(r.ok){box.hidden=true;load()}}},'Xóa vĩnh viễn'));
box.replaceChildren(...kids)}
async function stats(){const r=await api('/api/admin/stats?'+qs());const d=await r.json();const box=$('#stats');box.replaceChildren();
const block=(title,rows)=>{const t=el('table',{},el('thead',{},el('tr',{},el('th',{},title),el('th',{},'Lead'),el('th',{},'Đủ điều kiện+'),el('th',{},'Chốt (WON)'),el('th',{},'Spam'))));const tb=el('tbody');for(const x of rows)tb.append(el('tr',{},el('td',{},x.k),el('td',{},String(x.total)),el('td',{},String(x.qualified)),el('td',{},String(x.won)),el('td',{},String(x.spam))));t.append(tb);box.append(el('div',{class:'stat'},t))};
const ck=d.clicks||{byEvent:[],byLocation:[],byDay:[]};const lbl={click_call:'Bấm Gọi',click_zalo:'Bấm Zalo'};const simple=(title,cols,rows,map)=>{const t=el('table',{},el('thead',{},el('tr',{},...cols.map(c=>el('th',{},c)))));const tb=el('tbody');for(const x of rows)tb.append(el('tr',{},...map(x).map(v=>el('td',{},String(v??0)))));if(!rows.length)tb.append(el('tr',{},el('td',{colspan:String(cols.length)},'Chưa có lượt bấm')));t.append(tb);box.append(el('div',{class:'stat'},t))};
simple('',['Lượt bấm Gọi / Zalo','Số lượt'],ck.byEvent,x=>[lbl[x.k]||x.k,x.total]);simple('',['Ngày','Gọi','Zalo'],ck.byDay,x=>[x.k,x.calls,x.zalo]);simple('',['Vị trí nút','Số lượt'],ck.byLocation,x=>[x.k,x.total]);
block('Nguồn tự động (UTM/referrer)',d.byChannel);block('Kênh tiếp nhận',d.byEntry);block('Khách tự khai',d.bySelf);block('Chiến dịch (utm_source / campaign)',d.byCampaign);block('Trạng thái',d.byStatus)}
$('#filters').addEventListener('submit',e=>{e.preventDefault();page=1;load()});$('#prev').onclick=()=>{page--;load()};$('#next').onclick=()=>{page++;load()};
const ex=$('#export');if(ex)ex.onclick=()=>{location.href='/api/admin/leads/export?'+qs()};const xx=$('#export-xlsx');if(xx)xx.onclick=()=>{location.href='/api/admin/leads/export.xlsx?'+qs()};
document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>{document.querySelectorAll('[data-view]').forEach(x=>x.classList.toggle('on',x===b));for(const v of['list','stats','new','prospects','posts','tenders','ctv','media'])$('#view-'+v).hidden=v!==b.dataset.view;if(b.dataset.view==='stats')stats()}));
$('#newlead').addEventListener('submit',async e=>{e.preventDefault();const body=Object.fromEntries(new FormData(e.target));const r=await api('/api/admin/leads',{method:'POST',body:JSON.stringify(body)});const d=await r.json();$('#newmsg').textContent=r.ok?('Đã lưu '+d.ref):('Lỗi: '+Object.values(d.errors||{}).join('; '));if(r.ok)e.target.reset()});
load()})();` + PROSPECT_JS + CTV_ADMIN_JS + MEDIA_ADMIN_JS;
