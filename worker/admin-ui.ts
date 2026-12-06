// Giao diện quản trị tối thiểu, phục vụ từ Worker sau khi xác thực. Không dùng innerHTML với dữ liệu lead (chống XSS).
const STATUS_VN: Record<string, string> = { NEW: 'Mới', CONTACTED: 'Đã liên hệ', QUALIFIED: 'Có nhu cầu thật', QUOTED: 'Đã báo giá', WON: 'Chốt đơn', LOST: 'Không chốt', SPAM: 'Rác / spam' };
export const ADMIN_CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";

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
<nav><button data-view="list" class="on">Danh sách</button><button data-view="stats">Nguồn marketing</button><button data-view="new">+ Nhập lead</button></nav>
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
<script src="/admin/app.js" defer></script>`, `<meta name="csrf" content="${csrf}"><meta name="role" content="${role}">`);

export const ADMIN_CSS = `*{box-sizing:border-box}body{font:14px/1.45 system-ui,sans-serif;margin:0;color:#0f1f3d;background:#f5f7fb}
.top{display:flex;gap:12px;align-items:center;flex-wrap:wrap;padding:10px 16px;background:#0f2a5c;color:#fff}.top nav{display:flex;gap:6px;flex:1}
.top button{background:#ffffff22;color:#fff;border:0;padding:6px 10px;border-radius:6px;cursor:pointer}.top button.on{background:#f97316}
.who{opacity:.8}section{padding:16px}.filters{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px}.filters input,.filters select{padding:6px}
button{padding:6px 12px;border-radius:6px;border:1px solid #0f2a5c;background:#0f2a5c;color:#fff;cursor:pointer}
.tablewrap{overflow:auto;background:#fff;border-radius:8px}table{border-collapse:collapse;width:100%}th,td{padding:8px;border-bottom:1px solid #e5e9f2;text-align:left;vertical-align:top}
tr[data-id]{cursor:pointer}tr[data-id]:hover{background:#fff7ed}.badge{padding:2px 6px;border-radius:4px;background:#e5e9f2;font-size:12px}.b-NEW{background:#fde68a}.b-WON{background:#bbf7d0}.b-SPAM,.b-LOST{background:#fecaca}
.test{color:#b45309;font-size:11px}.pager{display:flex;gap:8px;align-items:center;margin-top:8px}
#detail{position:fixed;right:0;top:0;bottom:0;width:min(520px,100%);background:#fff;box-shadow:-4px 0 20px #0003;padding:16px;overflow:auto}
#detail dl{display:grid;grid-template-columns:140px 1fr;gap:4px 8px}#detail dt{color:#5b6b8c}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:10px;max-width:960px}
.grid label,.login label{display:flex;flex-direction:column;gap:4px}input,select,textarea{font:inherit;padding:6px;border:1px solid #c5cde0;border-radius:6px}
.login{max-width:360px;margin:10vh auto;background:#fff;padding:24px;border-radius:12px;display:flex;flex-direction:column;gap:12px}.login form{display:flex;flex-direction:column;gap:12px}
.err{color:#b91c1c}.stat{background:#fff;border-radius:8px;padding:12px;margin-bottom:12px}`;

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
document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>{document.querySelectorAll('[data-view]').forEach(x=>x.classList.toggle('on',x===b));for(const v of['list','stats','new'])$('#view-'+v).hidden=v!==b.dataset.view;if(b.dataset.view==='stats')stats()}));
$('#newlead').addEventListener('submit',async e=>{e.preventDefault();const body=Object.fromEntries(new FormData(e.target));const r=await api('/api/admin/leads',{method:'POST',body:JSON.stringify(body)});const d=await r.json();$('#newmsg').textContent=r.ok?('Đã lưu '+d.ref):('Lỗi: '+Object.values(d.errors||{}).join('; '));if(r.ok)e.target.reset()});
load()})();`;
