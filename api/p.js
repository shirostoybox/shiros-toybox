// 商品分享連結：/p/商品編號　專區分享連結：/z/專區編號　精選商品連結：/s/商品1.商品2…　選物圖鑑：/g/圖鑑編號/角色
// LINE、Threads 來讀這個網址時，回傳商品名稱和照片（不放價格）當作預覽；
// 客人點開後，自動轉到 LINE 裡的四郎玩具箱，並打開這個商品。
const SUPABASE_URL = 'https://dqimojivpeennporcbwv.supabase.co';
const SUPABASE_KEY = 'sb_publishable_eHAca3rAtH_a8cQz6ggtaA_fxgCEPK6';
const LIFF_ID = '2011208900-FRP3QI9Q';
// 省 Supabase 流量：預覽照片改從 Cloudflare 讀（跟網站一樣）；Cloudflare 沒有那張圖時才用 Supabase
const CDN_IMG = 'https://shiro-img.odelia16209.workers.dev/';
// 商品照片已經改成只存 Cloudflare：檢查封面、預覽圖都看 Cloudflare
const SUPA_IMG = CDN_IMG;
// 封面圖：先確認 Cloudflare 有這張，有就用 Cloudflare，沒有就照舊用 Supabase
async function coverUrl(file, tag) {
  try {
    const h = await fetch(CDN_IMG + file + '?check=' + Date.now(), { method: 'HEAD' });
    if (h.ok) return CDN_IMG + file + '?v=' + tag;
  } catch (e) { /* 讀不到 Cloudflare 就用 Supabase */ }
  return SUPA_IMG + file + '?v=' + tag;
}

// LINE 預覽框是橫的（約 1.9：1）：正方形照片會被放在中間、兩邊補灰色模糊；直的照片會被裁掉。
// 一律做成 1200×630 的橫圖、商品完整放中間、兩邊補白色 → 整個框都填滿、每件都長一樣（縮圖服務做，不用 Supabase）
function squareImg(u) {
  return 'https://wsrv.nl/?url=' + encodeURIComponent(u) + '&w=1200&h=630&fit=contain&cbg=ffffff&output=jpg&q=85';
}

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

async function zonePage(req, res) {
  const zoneId = String(req.query.zone || '').trim();
  let note = String(req.query.n || '').trim().slice(0, 40);
  // 短網址（沒有 n=）：專區名稱從 Cloudflare 上的「開放中專區」清單拿（不吃 Supabase 流量）
  if (!note && /^[A-Za-z0-9_\-]+$/.test(zoneId)) {
    try {
      const tr = await fetch(CDN_IMG + 'catalog/trips.json?t=' + Date.now(), { signal: AbortSignal.timeout(5000) });
      if (tr.ok) { const td = await tr.json(); const z = (td && Array.isArray(td.trips) ? td.trips : []).find((x) => x && x.id === zoneId); if (z) note = String(z.note || '').trim().slice(0, 40); }
    } catch (e) { /* 拿不到名稱就只顯示「限時連線專區」 */ }
  }
  let image = '';
  let count = 0;
  if (/^[A-Za-z0-9_\-]+$/.test(zoneId)) {
    try {
      const r = await fetch(
        SUPABASE_URL + '/rest/v1/products?live_zone_id=eq.' + encodeURIComponent(zoneId) + '&stock_status=eq.live_limited&is_hidden=is.false&select=id,image_version,is_private',
        { headers: { apikey: SUPABASE_KEY } }
      );
      if (r.ok) {
        const rows = await r.json();
        if (Array.isArray(rows) && rows.length) {
          count = rows.length;
          const pub = rows.filter((x) => !x.is_private);
          const last = pub.length ? pub[pub.length - 1] : null;
          if (last) image = CDN_IMG + last.id + '.jpg' + (last.image_version ? '?v=' + last.image_version : '');
        }
      }
    } catch (e) { /* 讀不到就用一般的預覽 */ }
  }
  // 後台有上傳「分享封面圖」就優先用封面圖，沒有才用最新上架的商品照片
  if (/^[A-Za-z0-9_\-]+$/.test(zoneId)) {
    try {
      const coverFile = 'zonecover-' + encodeURIComponent(zoneId) + '.jpg';
      const coverBase = SUPA_IMG + coverFile;
      const h = await fetch(coverBase + '?check=' + Date.now(), { method: 'HEAD' });
      if (h.ok) {
        const tag = String(h.headers.get('etag') || h.headers.get('last-modified') || Date.now()).replace(/[^A-Za-z0-9]/g, '').slice(0, 16);
        image = await coverUrl(coverFile, tag);
      }
    } catch (e) { /* 沒有封面圖就用商品照片 */ }
  }
  const host = (req.headers && req.headers.host) || 'shiros-toybox.vercel.app';
  const zver = String(req.query.v || '').replace(/[^0-9a-z]/gi, '').slice(0, 16);
  const zqs = [];
  if (req.query.n) zqs.push('n=' + encodeURIComponent(note));
  if (zver) zqs.push('v=' + zver);
  const pageUrl = 'https://' + host + '/z/' + encodeURIComponent(zoneId) + (zqs.length ? '?' + zqs.join('&') : '');
  const goUrl = 'https://liff.line.me/' + LIFF_ID + '?view=live&zone=' + encodeURIComponent(zoneId);
  const title = '限時連線專區' + (note ? '｜' + note : '') + '｜四郎玩具箱';
  const desc = (count ? count + ' 件限時商品開放喊單中・' : '') + '日本連線代購，點進來看看 ♡';
  sendPage(res, { title, desc, image, pageUrl, goUrl, heading: '限時連線專區' + (note ? '｜' + note : '') });
}

function sendPage(res, o) {
  const html = '<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8">'
    + '<meta name="viewport" content="width=device-width,initial-scale=1">'
    + '<title>' + esc(o.title) + '</title>'
    + (o.bare ? '' : '<meta name="description" content="' + esc(o.desc) + '">')
    + '<meta property="og:type" content="website">'
    + '<meta property="og:site_name" content="四郎玩具箱">'
    + '<meta property="og:title" content="' + (o.bare ? '\u200b' : esc(o.title)) + '">'
    + (o.bare ? '' : '<meta property="og:description" content="' + esc(o.desc) + '">')
    + '<meta property="og:url" content="' + esc(o.pageUrl) + '">'
    + (o.image ? '<meta property="og:image" content="' + esc(o.image) + '">' : '')
    + '<meta name="twitter:card" content="summary_large_image">'
    + '<meta name="twitter:title" content="' + (o.bare ? '\u200b' : esc(o.title)) + '">'
    + (o.bare ? '' : '<meta name="twitter:description" content="' + esc(o.desc) + '">')
    + (o.image ? '<meta name="twitter:image" content="' + esc(o.image) + '">' : '')
    + '<style>body{margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:#171A24;color:#F3F4F8;font-family:-apple-system,"PingFang TC","Noto Sans TC",sans-serif;text-align:center;padding:24px;box-sizing:border-box}'
    + 'img{width:160px;height:160px;object-fit:cover;border-radius:18px;background:#fff}a{color:#2FD8C9;font-weight:700}</style>'
    + '</head><body>'
    + (o.image ? '<img src="' + esc(o.image) + '" alt="">' : '')
    + '<p style="margin:0;font-weight:700;">' + esc(o.heading) + '</p>'
    + '<p style="margin:0;font-size:13px;color:#9AA0B4;">正在前往四郎玩具箱⋯</p>'
    + '<a href="' + esc(o.goUrl) + '">沒有自動跳轉，請點這裡</a>'
    + '<script>setTimeout(function(){location.replace(' + JSON.stringify(o.goUrl) + ');},300);</script>'
    + '</body></html>';
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
  res.status(200).send(html);
}

// 分類分享頁：/c/分類?z=專區編號（或 regular＝現貨・預購）&n=分類名稱&zn=專區備註&v=版本
function shortHash(str) {
  let h = 0; str = String(str || '');
  for (let i = 0; i < str.length; i++) { h = ((h << 5) - h + str.charCodeAt(i)) | 0; }
  return (h >>> 0).toString(36);
}
async function catPage(req, res) {
  const cat = String(req.query.cat || '').trim().slice(0, 60);
  // 短網址 /c/分類/版本 沒帶專區：自動判斷（這個分類有限時連線商品就用它的專區，沒有就是現貨・預購）
  let zoneKey = String(req.query.z || '').replace(/[^A-Za-z0-9_\-]/g, '').slice(0, 40);
  if (!zoneKey && cat) {
    try {
      const zr = await fetch(
        SUPABASE_URL + '/rest/v1/products?cat=eq.' + encodeURIComponent(cat) + '&stock_status=eq.live_limited&select=live_zone_id&limit=1',
        { headers: { apikey: SUPABASE_KEY } }
      );
      if (zr.ok) { const zrows = await zr.json(); if (Array.isArray(zrows) && zrows.length && zrows[0].live_zone_id) zoneKey = String(zrows[0].live_zone_id); }
    } catch (e) { /* 判斷不到就當現貨・預購 */ }
  }
  if (!zoneKey) zoneKey = 'regular';
  let label = String(req.query.n || '').trim().slice(0, 40);
  const ver = String(req.query.v || '').replace(/[^0-9a-z]/gi, '').slice(0, 16);
  const isLive = zoneKey !== 'regular';
  let image = '';
  let count = 0;
  if (cat) {
    try {
      const filter = isLive
        ? '&live_zone_id=eq.' + encodeURIComponent(zoneKey) + '&stock_status=eq.live_limited'
        : '&stock_status=in.(in,preorder)';
      const r = await fetch(
        SUPABASE_URL + '/rest/v1/products?cat=eq.' + encodeURIComponent(cat) + filter + '&is_hidden=is.false&select=id,image_version,cat_label,is_private',
        { headers: { apikey: SUPABASE_KEY } }
      );
      if (r.ok) {
        const rows = await r.json();
        if (Array.isArray(rows) && rows.length) {
          count = rows.length;
          if (!label) label = String(rows[0].cat_label || '').trim();
          const pub = rows.filter((x) => !x.is_private);
          const last = pub.length ? pub[pub.length - 1] : null;
          if (last) image = CDN_IMG + last.id + '.jpg' + (last.image_version ? '?v=' + last.image_version : '');
        }
      }
    } catch (e) { /* 讀不到就用一般的預覽 */ }
    // 有拼好的分類預覽圖就用它
    try {
      const coverFile = 'catcover-' + zoneKey + '-' + shortHash(cat) + '.jpg';
      const coverBase = SUPA_IMG + coverFile;
      const h = await fetch(coverBase + '?check=' + Date.now(), { method: 'HEAD' });
      if (h.ok) {
        const tag = String(h.headers.get('etag') || h.headers.get('last-modified') || Date.now()).replace(/[^A-Za-z0-9]/g, '').slice(0, 16);
        image = await coverUrl(coverFile, tag);
      }
    } catch (e) { /* 沒有預覽圖就用商品照片 */ }
  }
  const host = (req.headers && req.headers.host) || 'shiros-toybox.vercel.app';
  if (!label) label = '商品分類';
  // og:url 照原本分享的網址格式：有帶 z= 就保留，才不會被判斷到別的專區
  const pageUrl = 'https://' + host + '/c/' + encodeURIComponent(cat) + (req.query.z
    ? '?z=' + encodeURIComponent(zoneKey) + (ver ? '&v=' + ver : '')
    : (ver ? '/' + ver : ''));
  const goUrl = 'https://liff.line.me/' + LIFF_ID + (isLive
    ? '?view=live&zone=' + encodeURIComponent(zoneKey) + '&cat=' + encodeURIComponent(cat)
    : '?view=shop&cat=' + encodeURIComponent(cat));
  const where = isLive ? '限時連線專區' : '現貨・預購';
  const title = label + '｜' + where + '｜四郎玩具箱';
  const desc = (count ? count + ' 件商品開放喊單中・' : '') + '日本連線代購，點進來看看 ♡';
  sendPage(res, { title, desc, image, pageUrl, goUrl, heading: label + '｜' + where });
}

// 精選商品分享頁：/s/代碼（舊的 /s/商品1.商品2… 也可以）
// 預覽：圖片＝老闆分享時拼好的 pickcover-代碼.jpg；標題＝商品名稱（不放其他字）
async function pickPage(req, res) {
  const raw = String(req.query.pick || '').trim().slice(0, 600);
  let ids = [];
  let code = '';
  let t = '';
  if (raw.indexOf('.') !== -1) {
    ids = raw.split('.').filter((x) => /^[A-Za-z0-9_\-]+$/.test(x)).slice(0, 12);
    t = String(req.query.t || '').trim().slice(0, 40);
  } else {
    code = raw.replace(/[^A-Za-z0-9]/g, '').slice(0, 12);
    if (code) {
      try {
        const r = await fetch(SUPABASE_URL + '/functions/v1/member-api', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, Authorization: 'Bearer ' + SUPABASE_KEY },
          body: JSON.stringify({ action: 'get-pick', code }),
        });
        if (r.ok) { const d = await r.json(); ids = (d.ids || []).filter((x) => /^[A-Za-z0-9_\-]+$/.test(x)).slice(0, 60); t = String(d.t || ''); }
      } catch (e) { /* 查不到就用一般的預覽 */ }
    }
  }
  let rows = [];
  if (ids.length) {
    try {
      const r = await fetch(
        SUPABASE_URL + '/rest/v1/products?id=in.(' + ids.slice(0, 12).map(encodeURIComponent).join(',') + ')&is_hidden=is.false&select=id,name,image_version,is_private',
        { headers: { apikey: SUPABASE_KEY } }
      );
      if (r.ok) { const d = await r.json(); if (Array.isArray(d)) rows = d.filter((x) => !x.is_private); }
    } catch (e) { /* 讀不到就用一般的預覽 */ }
  }
  const byId = {}; rows.forEach((x) => { byId[x.id] = x; });
  const list = ids.map((id) => byId[id]).filter(Boolean);
  let image = '';
  if (list.length) image = CDN_IMG + list[0].id + '.jpg' + (list[0].image_version ? '?v=' + list[0].image_version : '');
  try {
    const coverFile = 'pickcover-' + (code || shortHash(ids.join('.'))) + '.jpg';
    const coverBase = SUPA_IMG + coverFile;
    const h = await fetch(coverBase + '?check=' + Date.now(), { method: 'HEAD' });
    if (h.ok) {
      const tag = String(h.headers.get('etag') || h.headers.get('last-modified') || Date.now()).replace(/[^A-Za-z0-9]/g, '').slice(0, 16);
      image = await coverUrl(coverFile, tag);
    }
  } catch (e) { /* 沒有預覽圖就用商品照片 */ }
  const host = (req.headers && req.headers.host) || 'shiros-toybox.vercel.app';
  const pageUrl = 'https://' + host + '/s/' + (code || ids.join('.'));
  const goUrl = 'https://liff.line.me/' + LIFF_ID + '?view=pick' + (code ? '&k=' + code : '&ids=' + ids.join('.') + (t ? '&t=' + encodeURIComponent(t) : ''));
  const names = list.slice(0, 4).map((x) => x.name);
  const title = names.length ? names.join('、') + (ids.length > 4 ? ' 等 ' + ids.length + ' 件' : '') : '四郎玩具箱';
  sendPage(res, { title, desc: '', image, pageUrl, goUrl, heading: title });
}

// 角色人氣投票分享頁：/vote/版本
async function votePage(req, res) {
  let image = '';
  try {
    const coverFile = 'votecover.jpg';
    const coverBase = SUPA_IMG + coverFile;
    const h = await fetch(coverBase + '?check=' + Date.now(), { method: 'HEAD' });
    if (h.ok) {
      const tag = String(h.headers.get('etag') || h.headers.get('last-modified') || Date.now()).replace(/[^A-Za-z0-9]/g, '').slice(0, 16);
      image = await coverUrl(coverFile, tag);
    }
  } catch (e) { /* 沒有預覽圖就不放 */ }
  const host = (req.headers && req.headers.host) || 'shiros-toybox.vercel.app';
  const ver = String(req.query.v || '').replace(/[^0-9a-z]/gi, '').slice(0, 16);
  const pageUrl = 'https://' + host + '/vote' + (ver ? '/' + ver : '');
  const goUrl = 'https://liff.line.me/' + LIFF_ID + '?view=vote';
  sendPage(res, { title: '💗 角色人氣投票｜四郎玩具箱', desc: '每人可以投 3 個角色，來幫你最愛的角色衝第一名 ♡', image, pageUrl, goUrl, heading: '💗 角色人氣投票' });
}

// ❤️ 選物圖鑑分享頁：/g/圖鑑編號 或 /g/圖鑑編號/角色
// 預覽資料全部從 Cloudflare 讀（不用 Supabase），點開後轉到 LINE 裡的圖鑑頁
async function catalogPage(req, res) {
  // 連結可以是 /g/編號 或 /g/英文名-編號（例如 /g/frieren-bmxq6ins0a8t7）：編號永遠是最後一段
  const bookRaw = String(req.query.book || '').toLowerCase().replace(/[^a-z0-9-]/g, '').replace(/^-+|-+$/g, '').slice(0, 60);
  const bookId = (bookRaw.split('-').pop() || '').slice(0, 24);
  const ck = String(req.query.ch || '').replace(/[^a-z0-9]/g, '').slice(0, 12);
  let title = '❤️ 選物圖鑑｜四郎玩具箱';
  let image = '';
  if (bookId) {
    try {
      const r = await fetch(CDN_IMG + 'catalog/book-' + bookId + '.json?t=' + Date.now());
      if (r.ok) {
        const b = await r.json();
        const chars = Array.isArray(b.chars) ? b.chars : [];
        const items = Array.isArray(b.items) ? b.items : [];
        // c 開頭＝分頁（系列），r 開頭＝角色
        const roles = Array.isArray(b.roles) ? b.roles : [];
        const isRole = ck.charAt(0) === 'r';
        const ch = ck ? (isRole ? roles : chars).find((c) => c && c.k === ck) : null;
        const list = ch ? items.filter((it) => (isRole ? (Array.isArray(it.r) && it.r.indexOf(ck) !== -1) : it.c === ck)) : items;
        const upd = parseInt(String((req.query && req.query.u) || ''), 10);
        title = (upd > 0 && upd < 1000 && !ch)
          ? '🆕 ' + (b.title || '選物圖鑑') + '｜更新新品 ' + upd + ' 款'
          : '❤️ ' + (ch ? ch.name + '｜' : '') + (b.title || '選物圖鑑') + '｜' + list.length + ' 款';
        const key = ch ? ck : '_';
        const cv = b.covers && b.covers[key];
        if (cv) image = CDN_IMG + 'catalog/cover/' + bookId + (ch ? '-' + ck : '') + '.jpg?v=' + cv;
        else {
          const first = list.find((it) => it.v);
          if (first) image = CDN_IMG + 'catalog/img/' + bookId + '/' + first.id + '.jpg?v=' + first.v;
        }
      }
    } catch (e) { /* 讀不到就用一般的預覽 */ }
  }
  const host = (req.headers && req.headers.host) || 'shiros-toybox.vercel.app';
  const ver = String((req.query && req.query.v) || '').replace(/[^0-9a-z]/gi, '').slice(0, 16);
  const updQ = String((req.query && req.query.u) || '').replace(/[^0-9]/g, '').slice(0, 3);
  const pq = []; if (ver) pq.push('v=' + ver); if (updQ) pq.push('u=' + updQ);
  const pageUrl = 'https://' + host + '/g/' + (bookRaw || bookId) + (ck ? '/' + ck : '') + (pq.length ? '?' + pq.join('&') : '');
  const goUrl = 'https://liff.line.me/' + LIFF_ID + '?view=catalog&b=' + bookId + (ck ? '&c=' + ck : '');
  // 貼網址時 LINE 一定會在圖片下面放標題（拿掉標題它會改抓網頁裡的字，更亂），所以保留簡短的標題＋說明；
  // 想要整張都是圖片，從圖鑑管理按分享（用 LINE 的分享選單送圖片卡片）
  sendPage(res, { title, desc: '看到喜歡的按 ❤️ 收藏，會優先找尋商品＋開放喊單', image, pageUrl, goUrl, heading: title });
}

// 分享預覽圖從自己的網址給（/og/商品.jpg）：LINE、Threads、FB 的抓圖機器人都只跟 shiros-toybox 拿，
// 不會因為外面的縮圖服務擋機器人或太慢而變成沒有圖。做好的圖 Vercel 會存起來，同一張不會重做。
async function ogImage(req, res) {
  const file = String(req.query.og || '');
  if (!/^[A-Za-z0-9_\-]{1,60}\.jpg$/.test(file)) { res.statusCode = 404; return res.end('not found'); }
  const v = String(req.query.v || '').replace(/[^0-9a-z]/gi, '').slice(0, 24);
  const src = CDN_IMG + file + (v ? '?v=' + v : '');
  let buf = null;
  try {
    const r = await fetch(squareImg(src), { signal: AbortSignal.timeout(8000) });
    if (r.ok && /image/.test(r.headers.get('content-type') || '')) buf = Buffer.from(await r.arrayBuffer());
  } catch (e) { /* 縮圖服務失敗就給原圖 */ }
  if (!buf) {
    try {
      const r2 = await fetch(src, { signal: AbortSignal.timeout(8000) });
      if (r2.ok) buf = Buffer.from(await r2.arrayBuffer());
    } catch (e) { /* 也失敗就 404 */ }
    if (!buf) { res.statusCode = 404; return res.end('not found'); }
    res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=300');
  } else {
    res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=31536000, immutable');
  }
  res.setHeader('Content-Type', 'image/jpeg');
  res.setHeader('Content-Length', String(buf.length));
  return res.end(buf);
}

module.exports = async (req, res) => {
  if (req.query && req.query.og) return ogImage(req, res);
  if (req.query && req.query.book) return catalogPage(req, res);
  if (req.query && req.query.vote) return votePage(req, res);
  if (req.query && req.query.pick) return pickPage(req, res);
  if (req.query && req.query.cat) return catPage(req, res);
  if (req.query && req.query.zone) return zonePage(req, res);
  const id = String((req.query && req.query.id) || '').trim();
  let product = null;
  if (id && /^[A-Za-z0-9_\-]+$/.test(id)) {
    try {
      const r = await fetch(
        SUPABASE_URL + '/rest/v1/products?id=eq.' + encodeURIComponent(id) + '&select=id,name,sub,image_version,options,option_photos,is_private,is_hidden',
        { headers: { apikey: SUPABASE_KEY } }
      );
      if (r.ok) {
        const rows = await r.json();
        // 隱藏中的商品：預覽不顯示名稱和照片，當作找不到
        if (Array.isArray(rows) && rows.length && !rows[0].is_hidden) product = rows[0];
      }
    } catch (e) { /* 讀不到就用一般的預覽 */ }
  }

  const host = (req.headers && req.headers.host) || 'shiros-toybox.vercel.app';
  // 分享連結帶的 ?v= 版本號也放進 og:url，LINE 等 App 才會把它當成新網址重新抓預覽
  const ver = String((req.query && req.query.v) || '').replace(/[^0-9a-z]/gi, '').slice(0, 16);
  // ?o=選項（例如角色）：只接受這件商品規格一裡有的選項
  let opt = String((req.query && req.query.o) || '').trim().slice(0, 40);
  const optList = product ? String(product.options || '').split(/[,，、\n]/).map((x) => x.trim()).filter(Boolean) : [];
  if (!optList.includes(opt) || (product && product.is_private)) opt = '';
  let optPhotos = {};
  try { optPhotos = product && product.option_photos ? JSON.parse(product.option_photos) : {}; } catch (e) { optPhotos = {}; }
  const optSlot = opt ? parseInt(optPhotos[opt], 10) : 0;
  const qs = [];
  if (ver) qs.push('v=' + ver);
  if (opt) qs.push('o=' + encodeURIComponent(opt));
  const pageUrl = 'https://' + host + '/p/' + encodeURIComponent(id) + (qs.length ? '?' + qs.join('&') : '');
  const goUrl = product
    ? 'https://liff.line.me/' + LIFF_ID + '?view=product&pid=' + encodeURIComponent(product.id) + (opt ? '&opt=' + encodeURIComponent(opt) : '')
      + (req.query && req.query.reset === '1' ? '&reset=1' : '')
    : 'https://liff.line.me/' + LIFF_ID;

  const title = product ? product.name + (opt ? '・' + opt : '') + '｜四郎玩具箱' : '四郎玩具箱';
  const desc = product && product.sub
    ? product.sub + '・日本連線代購，點進來看看 ♡'
    : '日本連線代購・點進來看看 ♡';
  // 客訂商品：預覽一律用網站上的客訂圖（真實照片放在不公開的空間）
  const image = product && product.is_private
    ? 'https://' + host + '/custom-cover.jpg'
    : product
    ? 'https://' + host + '/og/' + product.id + (optSlot > 1 && optSlot <= 20 ? '-' + optSlot : '') + '.jpg' + (product.image_version ? '?v=' + encodeURIComponent(product.image_version) : '')
    : '';

  const html = '<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8">'
    + '<meta name="viewport" content="width=device-width,initial-scale=1">'
    + '<title>' + esc(title) + '</title>'
    + '<meta name="description" content="' + esc(desc) + '">'
    + '<meta property="og:type" content="website">'
    + '<meta property="og:site_name" content="四郎玩具箱">'
    + '<meta property="og:title" content="' + esc(title) + '">'
    + '<meta property="og:description" content="' + esc(desc) + '">'
    + '<meta property="og:url" content="' + esc(pageUrl) + '">'
    + (image ? '<meta property="og:image" content="' + esc(image) + '">' + (product && !product.is_private ? '<meta property="og:image:type" content="image/jpeg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">' : '') + '<meta property="og:image:alt" content="' + esc(product.name) + '">' : '')
    + '<meta name="twitter:card" content="summary_large_image">'
    + '<meta name="twitter:title" content="' + esc(title) + '">'
    + '<meta name="twitter:description" content="' + esc(desc) + '">'
    + (image ? '<meta name="twitter:image" content="' + esc(image) + '">' : '')
    + '<style>body{margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:#171A24;color:#F3F4F8;font-family:-apple-system,"PingFang TC","Noto Sans TC",sans-serif;text-align:center;padding:24px;box-sizing:border-box}'
    + 'img{width:160px;height:160px;object-fit:cover;border-radius:18px;background:#fff}a{color:#2FD8C9;font-weight:700}</style>'
    + '</head><body>'
    + (image ? '<img src="' + esc(image) + '" alt="">' : '')
    + '<p style="margin:0;font-weight:700;">' + esc(product ? product.name : '四郎玩具箱') + '</p>'
    + '<p style="margin:0;font-size:13px;color:#9AA0B4;">正在前往四郎玩具箱⋯</p>'
    + '<a href="' + esc(goUrl) + '">沒有自動跳轉，請點這裡</a>'
    + '<script>setTimeout(function(){location.replace(' + JSON.stringify(goUrl) + ');},300);</script>'
    + '</body></html>';

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
  res.status(200).send(html);
};
