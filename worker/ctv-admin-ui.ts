// Tab "Cộng tác viên" trong trang quản trị. Không dùng innerHTML với dữ liệu (chống XSS).
export const CTV_ADMIN_HTML = `
<section id="view-ctv" hidden>
 <nav class="subnav"><button type="button" data-ctv="refs" class="on">Đơn giới thiệu</button><button type="button" data-ctv="affs">Cộng tác viên</button><button type="button" data-ctv="tiers" class="adminonly">Mức thưởng &amp; cấu hình</button><button type="button" data-ctv="pays" class="adminonly">Thanh toán</button><button type="button" data-ctv="known">Khách cũ</button></nav>
 <div id="ctv-refs">
  <p class="hint">Đơn CTV gửi về được báo ngay qua Telegram. Gọi khách trong 5 phút, mở lời theo ghi chú "Cách mở lời". CTV thấy trạng thái và lý do hủy của từng đơn. Khách không biết người giới thiệu hoặc không liên lạc được: chọn đúng lý do, hệ thống tự khóa CTV khi hơn một nửa số đơn như vậy.</p>
  <form id="crfilters" class="filters"><input name="q" placeholder="Mã đơn, SĐT khách, tuyến, tên/mã CTV"><select name="status"><option value="OPEN">Đang xử lý</option><option value="">Tất cả</option></select><input type="hidden" name="affiliate_id"><button>Lọc</button><span id="crinfo" class="muted"></span></form>
  <div class="tablewrap"><table id="crtable"><thead><tr><th>Mã</th><th>Gửi lúc</th><th>Khách</th><th>Tuyến / hàng</th><th>CTV</th><th>Trạng thái</th></tr></thead><tbody></tbody></table></div>
  <aside id="crdetail" class="side" hidden></aside>
 </div>
 <div id="ctv-affs" hidden>
  <form id="cafilters" class="filters"><input name="q" placeholder="Tên, mã, SĐT"><select name="status"><option value="">Mọi trạng thái</option><option value="ACTIVE">Đang hoạt động</option><option value="LOCKED">Bị khóa</option><option value="CLOSED">Đã nghỉ</option></select><button>Lọc</button></form>
  <div class="tablewrap"><table id="catable"><thead><tr><th>CTV</th><th>SĐT</th><th>Đơn / hoàn thành</th><th>Tạm tính</th><th>Được rút</th><th>CCCD</th><th>Trạng thái</th></tr></thead><tbody></tbody></table></div>
  <aside id="cadetail" class="side" hidden></aside>
 </div>
 <div id="ctv-tiers" hidden>
  <p class="hint">Mức thưởng do bạn tự đặt theo loại xe và tuyến, nên vào khoảng 20–30% lãi gộp bình thường của loại chuyến đó để chuyến thuê thêm xe vẫn còn lãi. Bảng này hiện công khai trên trang /ctv/. Chưa có dòng nào thì trang ghi "mức thưởng đang cập nhật".</p>
  <div class="tablewrap"><table id="cttable"><thead><tr><th>Loại xe</th><th>Tuyến</th><th>Thưởng (đồng)</th><th></th></tr></thead><tbody></tbody></table></div>
  <form id="ctnew" class="filters"><input name="vehicle_label" placeholder="Loại xe, ví dụ: Xe 5 – 8 tấn" maxlength="80"><input name="route_label" placeholder="Tuyến, ví dụ: HCM – miền Tây" maxlength="80"><input name="amount_vnd" placeholder="Số tiền thưởng, ví dụ 300000" inputmode="numeric"><button>Thêm mức thưởng</button><span id="ctnewmsg" role="status"></span></form>
  <h3>Cấu hình</h3>
  <form id="ctsettings" class="grid">
   <label>Thưởng thêm mỗi chuyến tiếp theo của khách doanh nghiệp (đồng, 0 = tắt)<input name="recurring_bonus_vnd" inputmode="numeric"></label>
   <label>Số tháng được thưởng chuyến tiếp theo<input name="recurring_months" inputmode="numeric"></label>
   <label>Số tiền tối thiểu để chi trả trong tháng (đồng)<input name="min_payout_vnd" inputmode="numeric"></label>
   <label>Lịch đối soát và chuyển khoản (hiện cho CTV)<input name="payout_note" maxlength="300" placeholder="Ví dụ: chốt ngày cuối tháng, chuyển khoản trước ngày 5 tháng sau"></label>
   <label>Đơn tối đa mỗi ngày, CTV mới<input name="daily_limit_new" inputmode="numeric"></label>
   <label>Đơn tối đa mỗi ngày, CTV đã có đơn hoàn thành<input name="daily_limit" inputmode="numeric"></label>
   <label>Số đơn hoàn thành để hết là "CTV mới"<input name="new_until_completed" inputmode="numeric"></label>
   <label>Chặn trùng SĐT trong (ngày)<input name="dup_days" inputmode="numeric"></label>
   <label>Ngưỡng khấu trừ thuế TNCN mỗi lần chi (đồng)<input name="pit_threshold_vnd" inputmode="numeric"></label>
   <label>Thuế suất khấu trừ (0.1 = 10%)<input name="pit_rate" inputmode="decimal"></label>
   <button>Lưu cấu hình</button><p id="ctsetmsg" role="status"></p>
  </form>
  <p class="muted">Thuế TNCN: từ 01/7/2026 (Nghị định 253/2026/NĐ-CP), khoản trả cho cá nhân không ký hợp đồng lao động từ 5 triệu đồng/lần trở lên phải khấu trừ 10%. Nên hỏi lại kế toán trước kỳ chi đầu tiên.</p>
 </div>
 <div id="ctv-pays" hidden>
  <p class="hint">Chỉ CTV đã được duyệt CCCD và có tiền "được rút" (khách đã trả cước) từ mức tối thiểu trở lên mới vào kỳ thanh toán. Thuế TNCN tự tính theo cấu hình. Xuất Excel để chuyển khoản, chuyển xong bấm "Đã chuyển".</p>
  <h3>Đang có tiền được rút, chưa vào kỳ</h3>
  <div class="tablewrap"><table id="cpready"><thead><tr><th>CTV</th><th>Được rút</th><th>CCCD</th></tr></thead><tbody></tbody></table></div>
  <form id="cpform" class="filters"><label>Kỳ thanh toán <input type="month" name="period" required></label><button>Tạo danh sách thanh toán</button><button type="button" id="cpexport">Xuất Excel kỳ này</button><span id="cpmsg" role="status"></span></form>
  <div class="tablewrap"><table id="cptable"><thead><tr><th>Kỳ</th><th>CTV</th><th>Tài khoản</th><th>Tổng</th><th>Thuế TNCN</th><th>Thực chuyển</th><th>Trạng thái</th><th></th></tr></thead><tbody></tbody></table></div>
 </div>
 <div id="ctv-known" hidden>
  <p class="hint">Khách đang làm với công ty: CTV không được nhận làm khách mình giới thiệu. Khách đã chốt đơn trên web (trạng thái "Chốt đơn") được chặn tự động.</p>
  <div class="adminonly"><textarea id="ckimport" rows="5" class="wide" placeholder="Mỗi dòng một khách: SĐT, mã số thuế (không bắt buộc), ghi chú"></textarea><button type="button" id="ckbtn">Thêm khách cũ</button><span id="ckmsg" role="status"></span></div>
  <div class="tablewrap"><table id="cktable"><thead><tr><th>SĐT</th><th>MST</th><th>Ghi chú</th><th></th></tr></thead><tbody></tbody></table></div>
 </div>
</section>`;

export const CTV_ADMIN_CSS = `.subnav{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px}.subnav button{background:#e5e9f2;color:#0f1f3d;border:0}.subnav button.on{background:#0f2a5c;color:#fff}
.kv{display:grid;grid-template-columns:150px 1fr;gap:4px 8px}.money{font-weight:700}.kycimg{max-width:100%;border:1px solid #e5e9f2;border-radius:8px;margin:6px 0}.row{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin:6px 0}`;

export const CTV_ADMIN_JS = `
(()=>{'use strict';const csrf=document.querySelector('meta[name=csrf]').content;const role=document.querySelector('meta[name=role]').content;const isAdmin=role==='admin';
const $=s=>document.querySelector(s);let meta=null;
const el=(t,props={},...kids)=>{const e=document.createElement(t);for(const[k,v]of Object.entries(props)){if(k==='class')e.className=v;else if(k.startsWith('on'))e.addEventListener(k.slice(2),v);else e.setAttribute(k,v)}for(const c of kids)e.append(c instanceof Node?c:document.createTextNode(c??''));return e};
const fmt=iso=>iso?new Date(iso).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}):'';
const vnd=n=>(Number(n)||0).toLocaleString('vi-VN')+'đ';
const api=async(url,opt={})=>{const r=await fetch(url,{...opt,headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},credentials:'same-origin'});if(r.status===401){location.href='/admin/login';throw new Error('auth')}return r};
const errs=d=>Object.values((d&&d.errors)||{}).join('; ')||(d&&d.message)||'Lỗi';
const AFF_ST={ACTIVE:'Đang hoạt động',LOCKED:'Bị khóa',CLOSED:'Đã nghỉ'};const KYC_ST={SUBMITTED:'Chờ duyệt',VERIFIED:'Đã duyệt',REJECTED:'Bị từ chối'};const E_ST={PENDING:'Tạm tính',AVAILABLE:'Được rút',PAID:'Đã chi',VOID:'Đã hủy'};const E_KIND={trip:'Thưởng chuyến',recurring:'Chuyến tiếp theo',adjust:'Điều chỉnh'};
async function loadMeta(){const r=await api('/api/admin/ctv/meta');meta=await r.json();return meta}
function dl(rows){const d=el('dl',{class:'kv'});for(const[k,v]of rows)d.append(el('dt',{},k),el('dd',{},v==null?'':v instanceof Node?v:String(v)));return d}
// ---- Đơn giới thiệu ----
async function loadRefs(){if(!meta)await loadMeta();const p=new URLSearchParams(new FormData($('#crfilters')));for(const[k,v]of[...p])if(!v&&k!=='status')p.delete(k);const r=await api('/api/admin/ctv/referrals?'+p);const d=await r.json();const tb=$('#crtable tbody');tb.replaceChildren();
for(const x of d.items)tb.append(el('tr',{'data-id':x.id,onclick:()=>openRef(x.id)},el('td',{},x.ref,x.is_test?el('div',{class:'test'},'TEST'):''),el('td',{},fmt(x.created_at)),el('td',{},el('a',{href:'tel:'+x.customer_phone,onclick:e=>e.stopPropagation()},x.customer_phone),el('div',{},x.customer_name||'')),el('td',{},x.pickup+' → '+x.dropoff,el('div',{class:'muted'},x.cargo)),el('td',{},x.affiliate_name,el('div',{class:'muted'},x.affiliate_code)),el('td',{},el('span',{class:'badge'},meta.statuses[x.status]||x.status))));
if(!d.items.length)tb.append(el('tr',{},el('td',{colspan:'6'},'Chưa có đơn nào.')));$('#crinfo').textContent=d.total+' đơn'}
async function openRef(id,flash){const r=await api('/api/admin/ctv/referrals/'+id);const d=await r.json();const R=d.referral,A=d.affiliate;const box=$('#crdetail');box.hidden=false;
const st=el('select');for(const[k,v]of Object.entries(meta.statuses)){const o=el('option',{value:k},v);if(k===R.status)o.selected=true;st.append(o)}
const reason=el('select');reason.append(el('option',{value:''},'Lý do hủy (CTV sẽ thấy)'));for(const[k,v]of Object.entries(meta.cancel_reasons))reason.append(el('option',{value:k},v.label));
const tier=el('select');tier.append(el('option',{value:''},'Chọn mức thưởng'));for(const t of meta.tiers.filter(t=>t.active))tier.append(el('option',{value:t.id},t.vehicle_label+' · '+t.route_label+' · '+vnd(t.amount_vnd)));
const reward=el('input',{placeholder:'Hoặc nhập số tiền thưởng',inputmode:'numeric'});const trip=el('input',{placeholder:'Giá trị chuyến (nội bộ, CTV không thấy)',inputmode:'numeric'});if(R.trip_value_vnd)trip.value=R.trip_value_vnd;
const note=el('textarea',{rows:'2',placeholder:'Ghi chú (CTV thấy ghi chú khi hủy)'});const msg=el('p',{role:'status'},flash||'');
const cancelBox=el('div',{class:'row'},reason);const doneBox=el('div',{},el('div',{class:'row'},tier,reward),el('div',{class:'row'},trip),el('p',{class:'muted'},isAdmin?'Thưởng vào mục "tạm tính" của CTV. Khi khách trả đủ cước, bấm "Khách đã trả cước" để CTV được rút.':'Chỉ admin chốt hoàn thành và thưởng.'));
const sync=()=>{cancelBox.hidden=st.value!=='CANCELLED'||R.status==='CANCELLED';doneBox.hidden=st.value!=='COMPLETED'||R.status==='COMPLETED'};st.onchange=sync;sync();
const save=el('button',{onclick:async()=>{const body={status:st.value,note:note.value};if(st.value==='CANCELLED')body.cancel_reason=reason.value;if(st.value==='COMPLETED'){body.tier_id=tier.value||undefined;body.reward_vnd=reward.value||undefined}if(trip.value)body.trip_value_vnd=trip.value;
const r=await api('/api/admin/ctv/referrals/'+id,{method:'PATCH',body:JSON.stringify(body)});const x=await r.json();if(r.ok){loadRefs();openRef(id,x.affiliate_locked?'Đã lưu. CTV này đã bị tự khóa do nhiều đơn xấu.':'Đã lưu')}else msg.textContent=errs(x)}},'Lưu');
const earn=el('div');for(const e of d.earnings){const row=el('div',{class:'row'},E_KIND[e.kind]+': ',el('span',{class:'money'},vnd(e.amount_vnd)),' · '+(E_ST[e.status]||e.status)+(e.payout_id?' (đã vào kỳ thanh toán)':''));
if(isAdmin&&e.status==='PENDING')row.append(el('button',{onclick:async()=>{const r=await api('/api/admin/ctv/earnings/'+e.id+'/customer-paid',{method:'POST'});openRef(id,r.ok?'CTV đã được rút khoản này':errs(await r.json()))}},'Khách đã trả cước'));
if(isAdmin&&(e.status==='PENDING'||e.status==='AVAILABLE')&&!e.payout_id)row.append(el('button',{onclick:async()=>{if(!confirm('Hủy khoản thưởng này?'))return;const r=await api('/api/admin/ctv/earnings/'+e.id+'/void',{method:'POST'});openRef(id,r.ok?'Đã hủy khoản':errs(await r.json()))}},'Hủy khoản'));earn.append(row)}
if(!d.earnings.length)earn.append(el('p',{class:'muted'},'Chưa có khoản thưởng.'));
if(isAdmin&&R.status==='COMPLETED')earn.append(el('button',{onclick:async()=>{const n=prompt('Ghi chú chuyến tiếp theo (ngày, tuyến):');if(n===null)return;const r=await api('/api/admin/ctv/referrals/'+id+'/repeat',{method:'POST',body:JSON.stringify({note:n})});openRef(id,r.ok?'Đã cộng thưởng chuyến tiếp theo':errs(await r.json()))}},'+ Khách đi thêm chuyến (thưởng tiếp)'));
const hist=el('ul');for(const h of d.history)hist.append(el('li',{},fmt(h.created_at)+': '+(meta.statuses[h.new_status]||h.new_status)+(h.note?' · '+h.note:'')+' ('+h.changed_by+')'));
box.replaceChildren(el('button',{onclick:()=>{box.hidden=true}},'Đóng'),el('h2',{},'Đơn '+R.ref),
dl([['Khách',el('a',{href:'tel:'+R.customer_phone},R.customer_phone)],['Xưng hô',R.customer_name],['MST',R.customer_tax_id],['Cách mở lời',R.intro_note],['Bốc hàng',R.pickup],['Dỡ hàng',R.dropoff],['Hàng',R.cargo],['Loại xe',meta.vehicle_hints[R.vehicle_hint]||R.vehicle_hint],['Cần xe',(meta.needed_when[R.needed_when]||R.needed_when)+(R.needed_date?' · '+R.needed_date:'')],['Ghi chú CTV',R.notes],['Gửi lúc',fmt(R.created_at)],['Trạng thái',meta.statuses[R.status]],['Lý do hủy',R.cancel_reason?(meta.cancel_reasons[R.cancel_reason]||{}).label:''],['Thưởng',R.reward_vnd?vnd(R.reward_vnd):'']]),
el('h3',{},'Người giới thiệu'),dl([['CTV',A.full_name+' · '+A.code],['SĐT',el('a',{href:'tel:'+A.phone},A.phone)],['Uy tín',A.reputation+'/100 · '+A.counts.completed+' hoàn thành, '+A.counts.spam+' rác, '+A.counts.bad+' không liên lạc được/không biết'],['Tài khoản',AFF_ST[A.status]||A.status]]),
el('h3',{},'Cập nhật'),el('label',{},'Trạng thái ',st),cancelBox,doneBox,note,save,msg,el('h3',{},'Thưởng'),earn,el('h3',{},'Lịch sử'),hist)}
$('#crfilters').addEventListener('submit',e=>{e.preventDefault();loadRefs()});
// ---- Cộng tác viên ----
async function loadAffs(){const p=new URLSearchParams(new FormData($('#cafilters')));const r=await api('/api/admin/ctv/affiliates?'+p);const d=await r.json();const tb=$('#catable tbody');tb.replaceChildren();
for(const x of d.items)tb.append(el('tr',{'data-id':x.id,onclick:()=>openAff(x.id)},el('td',{},x.full_name,el('div',{class:'muted'},x.code+(x.is_test?' · TEST':''))),el('td',{},el('a',{href:'tel:'+x.phone,onclick:e=>e.stopPropagation()},x.phone)),el('td',{},x.referrals+' / '+x.completed),el('td',{},vnd(x.pending_vnd)),el('td',{},vnd(x.available_vnd)),el('td',{},x.kyc_status?KYC_ST[x.kyc_status]:'—'),el('td',{},el('span',{class:'badge'},AFF_ST[x.status]||x.status))));
if(!d.items.length)tb.append(el('tr',{},el('td',{colspan:'7'},'Chưa có cộng tác viên nào. Gửi link /ctv/ cho tài xế, chủ xe nhỏ, sale bán hàng nặng bạn quen.')))}
async function openAff(id,flash){const r=await api('/api/admin/ctv/affiliates/'+id);const d=await r.json();const A=d.affiliate,B=d.balances;const box=$('#cadetail');box.hidden=false;const msg=el('p',{role:'status'},flash||'');
const kids=[el('button',{onclick:()=>{box.hidden=true}},'Đóng'),el('h2',{},A.full_name+' · '+A.code),
dl([['SĐT',el('a',{href:'tel:'+A.phone},A.phone)],['Zalo',A.zalo],['Trạng thái',(AFF_ST[A.status]||A.status)+(A.lock_reason?' · '+A.lock_reason:'')],['Uy tín',d.reputation+'/100'],['Đơn',d.counts.total+' gửi · '+d.counts.completed+' hoàn thành · '+d.counts.spam+' rác · '+d.counts.bad+' không liên lạc được/không biết'],['Tạm tính',vnd(B.pending)],['Được rút',vnd(B.available)],['Đang chờ chuyển',vnd(B.processing)],['Đã nhận',vnd(B.paid)],['Đăng ký',fmt(A.created_at)],['Đồng ý dữ liệu',A.consent_version+' · '+fmt(A.consent_at)],['Đăng nhập gần nhất',fmt(A.last_login_at)]]),
el('button',{onclick:()=>{document.querySelector('[data-ctv=refs]').click();$('#crfilters').affiliate_id.value=id;$('#crfilters').status.value='';loadRefs();box.hidden=true}},'Xem đơn của CTV này'),msg];
if(isAdmin){if(A.status==='ACTIVE')kids.push(el('button',{onclick:async()=>{const why=prompt('Lý do khóa (CTV sẽ thấy):');if(why===null)return;const r=await api('/api/admin/ctv/affiliates/'+id,{method:'PATCH',body:JSON.stringify({status:'LOCKED',lock_reason:why})});loadAffs();openAff(id,r.ok?'Đã khóa':errs(await r.json()))}},'Khóa tài khoản'));
if(A.status==='LOCKED')kids.push(el('button',{onclick:async()=>{const r=await api('/api/admin/ctv/affiliates/'+id,{method:'PATCH',body:JSON.stringify({status:'ACTIVE'})});loadAffs();openAff(id,r.ok?'Đã mở khóa':errs(await r.json()))}},'Mở khóa'));
if(A.status!=='CLOSED')kids.push(' ',el('button',{onclick:async()=>{if(!confirm('Tạo mật khẩu tạm mới cho CTV này?'))return;const r=await api('/api/admin/ctv/affiliates/'+id+'/reset-password',{method:'POST'});const x=await r.json();msg.textContent=r.ok?('Mật khẩu tạm: '+x.temp_password+' (gửi riêng qua Zalo, nhắc CTV đổi sau khi đăng nhập)'):errs(x)}},'Cấp lại mật khẩu'));
kids.push(el('h3',{},'CCCD và tài khoản nhận tiền'));const K=d.kyc;
if(!K)kids.push(el('p',{class:'muted'},'CTV chưa nộp (chỉ nộp khi có khoản thưởng đầu tiên).'));
else{const kb=el('div');kids.push(dl([['Trạng thái',(KYC_ST[K.status]||K.status)+(K.reject_note?' · '+K.reject_note:'')],['Họ tên CCCD',K.full_name_on_id],['Số CCCD','••••'+K.cccd_last4],['Ngân hàng',K.bank_name],['Số tài khoản','••••'+K.bank_last4],['Chủ tài khoản',K.account_holder],['Nộp lúc',fmt(K.submitted_at)],['Duyệt',K.verified_by?(K.verified_by+' · '+fmt(K.verified_at)):'']]),
el('div',{class:'row'},el('button',{onclick:async()=>{const r=await api('/api/admin/ctv/affiliates/'+id+'/kyc');const x=await r.json();if(!r.ok){kb.replaceChildren(el('p',{class:'err'},errs(x)));return}kb.replaceChildren(dl([['Số CCCD',x.cccd],['Số tài khoản',x.bank_account]]));
for(const side of['front','back']){const ir=await fetch('/api/admin/ctv/affiliates/'+id+'/kyc/'+side,{credentials:'same-origin'});if(ir.ok){const img=el('img',{class:'kycimg',alt:'CCCD mặt '+(side==='front'?'trước':'sau')});img.src=URL.createObjectURL(await ir.blob());kb.append(img)}}}},'Xem CCCD và số tài khoản'),
el('button',{onclick:async()=>{const r=await api('/api/admin/ctv/affiliates/'+id+'/kyc',{method:'PATCH',body:JSON.stringify({status:'VERIFIED'})});loadAffs();openAff(id,r.ok?'Đã duyệt CCCD':errs(await r.json()))}},'Duyệt (ảnh khớp, tên khớp)'),
el('button',{onclick:async()=>{const why=prompt('Lý do từ chối (CTV sẽ thấy):');if(!why)return;const r=await api('/api/admin/ctv/affiliates/'+id+'/kyc',{method:'PATCH',body:JSON.stringify({status:'REJECTED',reject_note:why})});openAff(id,r.ok?'Đã từ chối':errs(await r.json()))}},'Từ chối'),
el('button',{onclick:async()=>{if(prompt('Gõ XOA để xóa vĩnh viễn CCCD, ảnh và số tài khoản của CTV này')!=='XOA')return;const r=await api('/api/admin/ctv/affiliates/'+id+'/kyc',{method:'DELETE'});loadAffs();openAff(id,r.ok?'Đã xóa dữ liệu CCCD':errs(await r.json()))}},'Xóa dữ liệu CCCD')),kb,el('p',{class:'muted'},'Mỗi lần xem CCCD/số tài khoản đều được ghi nhật ký. Xóa khi CTV nghỉ.'))}
if(d.payouts.length){const t=el('ul');for(const p of d.payouts)t.append(el('li',{},p.period+': '+vnd(p.net_vnd)+' (thuế '+vnd(p.pit_vnd)+') · '+(p.status==='PAID'?'đã chuyển '+fmt(p.paid_at):p.status==='DRAFT'?'chờ chuyển':'đã hủy')));kids.push(el('h3',{},'Thanh toán'),t)}}
box.replaceChildren(...kids)}
$('#cafilters').addEventListener('submit',e=>{e.preventDefault();loadAffs()});
// ---- Mức thưởng ----
async function loadTiers(){await loadMeta();const tb=$('#cttable tbody');tb.replaceChildren();
for(const t of meta.tiers){const amt=el('input',{value:String(t.amount_vnd),inputmode:'numeric',size:'10'});tb.append(el('tr',{},el('td',{},t.vehicle_label),el('td',{},t.route_label),el('td',{},amt,t.active?'':' (đang ẩn)'),el('td',{},el('button',{onclick:async()=>{const r=await api('/api/admin/ctv/tiers/'+t.id,{method:'PATCH',body:JSON.stringify({amount_vnd:amt.value})});if(!r.ok)alert(errs(await r.json()));loadTiers()}},'Lưu'),' ',t.active?el('button',{onclick:async()=>{await api('/api/admin/ctv/tiers/'+t.id,{method:'DELETE'});loadTiers()}},'Ẩn'):'')))}
if(!meta.tiers.length)tb.append(el('tr',{},el('td',{colspan:'4'},'Chưa có mức thưởng. Thêm ở dưới.')));
const f=$('#ctsettings');for(const[k,v]of Object.entries(meta.settings))if(f[k])f[k].value=v}
$('#ctnew').addEventListener('submit',async e=>{e.preventDefault();const r=await api('/api/admin/ctv/tiers',{method:'POST',body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});$('#ctnewmsg').textContent=r.ok?' Đã thêm':' '+errs(await r.json());if(r.ok){e.target.reset();loadTiers()}});
$('#ctsettings').addEventListener('submit',async e=>{e.preventDefault();const r=await api('/api/admin/ctv/settings',{method:'PUT',body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});$('#ctsetmsg').textContent=r.ok?'Đã lưu':errs(await r.json());if(r.ok)loadTiers()});
// ---- Thanh toán ----
async function loadPays(){const f=$('#cpform');if(!f.period.value){const d=new Date(Date.now()+7*3600e3);f.period.value=d.toISOString().slice(0,7)}const r=await api('/api/admin/ctv/payouts?period='+f.period.value);const d=await r.json();
const rb=$('#cpready tbody');rb.replaceChildren();for(const x of d.ready)rb.append(el('tr',{},el('td',{},x.full_name+' · '+x.code+(x.status!=='ACTIVE'?' ('+(AFF_ST[x.status]||x.status)+')':'')),el('td',{},vnd(x.available_vnd)+(x.available_vnd<d.settings.min_payout_vnd?' (dưới mức tối thiểu)':'')),el('td',{},x.kyc_status?KYC_ST[x.kyc_status]:'Chưa nộp')));
if(!d.ready.length)rb.append(el('tr',{},el('td',{colspan:'3'},'Không có.')));
const tb=$('#cptable tbody');tb.replaceChildren();for(const p of d.items){const acts=el('td');if(p.status==='DRAFT'){acts.append(el('button',{onclick:async()=>{if(!confirm('Xác nhận đã chuyển khoản '+vnd(p.net_vnd)+' cho '+p.full_name+'?'))return;await api('/api/admin/ctv/payouts/'+p.id+'/paid',{method:'POST'});loadPays()}},'Đã chuyển'),' ',el('button',{onclick:async()=>{if(!confirm('Hủy dòng này? Tiền quay lại mục được rút.'))return;await api('/api/admin/ctv/payouts/'+p.id+'/cancel',{method:'POST'});loadPays()}},'Hủy'))}
tb.append(el('tr',{},el('td',{},p.period),el('td',{},p.full_name+' · '+p.code),el('td',{},(p.bank_name||'')+' ••••'+(p.bank_last4||'')),el('td',{},vnd(p.gross_vnd)),el('td',{},vnd(p.pit_vnd)),el('td',{class:'money'},vnd(p.net_vnd)),el('td',{},p.status==='PAID'?'Đã chuyển '+fmt(p.paid_at):p.status==='DRAFT'?'Chờ chuyển':'Đã hủy'),acts))}
if(!d.items.length)tb.append(el('tr',{},el('td',{colspan:'8'},'Chưa có danh sách cho kỳ này.')))}
$('#cpform').addEventListener('submit',async e=>{e.preventDefault();const r=await api('/api/admin/ctv/payouts',{method:'POST',body:JSON.stringify({period:e.target.period.value})});const d=await r.json();$('#cpmsg').textContent=r.ok?(' Đã tạo '+d.created+' dòng'+(d.skipped?', bỏ qua '+d.skipped+' CTV (dưới mức tối thiểu hoặc đã có trong kỳ)':'')):' '+errs(d);loadPays()});
$('#cpexport').onclick=()=>{location.href='/api/admin/ctv/payouts/export.xlsx?period='+$('#cpform').period.value};$('#cpform').period.onchange=loadPays;
// ---- Khách cũ ----
async function loadKnown(){const r=await api('/api/admin/ctv/known-customers');const d=await r.json();const tb=$('#cktable tbody');tb.replaceChildren();for(const k of d.items)tb.append(el('tr',{},el('td',{},k.phone||''),el('td',{},k.tax_id||''),el('td',{},k.note||''),el('td',{},isAdmin?el('button',{onclick:async()=>{await api('/api/admin/ctv/known-customers/'+k.id,{method:'DELETE'});loadKnown()}},'Xóa'):'')));if(!d.items.length)tb.append(el('tr',{},el('td',{colspan:'4'},'Chưa nhập khách cũ nào.')))}
const ck=$('#ckbtn');if(ck)ck.onclick=async()=>{const r=await api('/api/admin/ctv/known-customers',{method:'POST',body:JSON.stringify({text:$('#ckimport').value})});const d=await r.json();$('#ckmsg').textContent=r.ok?(' Đã thêm '+d.added+(d.bad.length?', không đọc được: '+d.bad.join(' | '):'')):' '+errs(d);if(r.ok){$('#ckimport').value='';loadKnown()}};
const subs={refs:loadRefs,affs:loadAffs,tiers:loadTiers,pays:loadPays,known:loadKnown};
document.querySelectorAll('[data-ctv]').forEach(b=>b.addEventListener('click',()=>{document.querySelectorAll('[data-ctv]').forEach(x=>x.classList.toggle('on',x===b));for(const k of Object.keys(subs))$('#ctv-'+k).hidden=k!==b.dataset.ctv;subs[b.dataset.ctv]()}));
document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>{if(b.dataset.view==='ctv')loadRefs()}));
})();`;
