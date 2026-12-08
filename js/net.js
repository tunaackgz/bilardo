// Online bağlantı: PeerJS (WebRTC, tarayıcıdan tarayıcıya) + oda kodu.
// Test için ?net=local → aynı tarayıcıdaki sekmeler arasında BroadcastChannel.
const PREFIX = 'bilardo-salonu-v1-';
const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const genCode = () => { let s = ''; for (let i = 0; i < 5; i++) s += ABC[Math.floor(Math.random() * ABC.length)]; return s; };
export const normCode = c => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
export const LOCAL = /[?&]net=local/.test(location.search);

function mkConn(sendFn, closeFn) {
  const c = { _d: [], _c: [], closed: false,
    send(o) { if (!c.closed) try { sendFn(o); } catch (e) { } },
    onData(f) { c._d.push(f); }, onClose(f) { c._c.push(f); },
    close() { if (c.closed) return; try { closeFn(); } catch (e) { } c._fireClose(); },
    _fireData(d) { c._d.forEach(f => { try { f(d); } catch (e) { console.error(e); } }); },
    _fireClose() { if (c.closed) return; c.closed = true; c._c.forEach(f => f()); } };
  return c;
}

// h: { onReady(code), onConn(conn), onError(msg) }
function peerHost(code, h) {
  if (!window.Peer) { h.onError('Ağ kütüphanesi yüklenemedi (internet bağlantını kontrol et).'); return null; }
  let peer;
  try { peer = new window.Peer(PREFIX + code, { debug: 1 }); } catch (e) { h.onError('Bu sayfada doğrudan bağlantı açılamıyor.'); return null; }
  peer.on('open', () => h.onReady(code));
  peer.on('connection', dc => {
    const c = mkConn(o => { if (dc.open) dc.send(o); }, () => dc.close());
    dc.on('data', d => c._fireData(d)); dc.on('close', () => c._fireClose()); dc.on('error', () => c._fireClose());
    dc.on('open', () => h.onConn(c));
  });
  peer.on('error', err => h.onError(err.type === 'unavailable-id' ? 'Bu oda kodu kullanımda, tekrar dene.' : 'Ağ hatası: ' + (err.type || err)));
  peer.on('disconnected', () => { try { if (!peer.destroyed) peer.reconnect(); } catch (e) { } });
  return { close() { try { peer.destroy(); } catch (e) { } } };
}
// h: { onOpen(conn), onError(msg) }
function peerJoin(code, h) {
  if (!window.Peer) { h.onError('Ağ kütüphanesi yüklenemedi (internet bağlantını kontrol et).'); return null; }
  let peer, opened = false, failed = false;
  try { peer = new window.Peer({ debug: 1 }); } catch (e) { h.onError('Bu sayfada doğrudan bağlantı açılamıyor.'); return null; }
  const fail = m => { if (failed || opened) return; failed = true; h.onError(m); try { peer.destroy(); } catch (e) { } };
  peer.on('open', () => {
    const dc = peer.connect(PREFIX + code, { reliable: true });
    const c = mkConn(o => { if (dc.open) dc.send(o); }, () => dc.close());
    dc.on('data', d => c._fireData(d)); dc.on('close', () => c._fireClose()); dc.on('error', () => c._fireClose());
    dc.on('open', () => { opened = true; h.onOpen(c); });
    setTimeout(() => fail('Bağlantı kurulamadı (zaman aşımı). Kodu kontrol et ya da tekrar dene.'), 20000);
  });
  peer.on('error', err => fail(err.type === 'peer-unavailable' ? 'Bu kodla açık bir oda bulunamadı.' : 'Bağlantı hatası: ' + (err.type || err)));
  return { close() { try { peer.destroy(); } catch (e) { } } };
}

function localHost(code, h) {
  const bc = new BroadcastChannel('bs-' + code); let conn = null;
  bc.onmessage = ev => {
    const m = ev.data; if (m.to !== 'host') return;
    if (m.k === 'open' && !conn) { conn = mkConn(o => bc.postMessage({ to: m.from, k: 'data', d: o }), () => bc.postMessage({ to: m.from, k: 'close' })); bc.postMessage({ to: m.from, k: 'opened' }); h.onConn(conn); }
    else if (m.k === 'data' && conn) conn._fireData(m.d);
    else if (m.k === 'close' && conn) { const c = conn; conn = null; c._fireClose(); }
  };
  setTimeout(() => h.onReady(code), 30);
  return { close() { if (conn) conn.close(); bc.close(); } };
}
function localJoin(code, h) {
  const id = 'c' + Math.random().toString(36).slice(2, 8), bc = new BroadcastChannel('bs-' + code); let opened = false;
  const c = mkConn(o => bc.postMessage({ to: 'host', from: id, k: 'data', d: o }), () => bc.postMessage({ to: 'host', from: id, k: 'close' }));
  bc.onmessage = ev => { const m = ev.data; if (m.to !== id) return; if (m.k === 'opened') { opened = true; h.onOpen(c); } else if (m.k === 'data') c._fireData(m.d); else if (m.k === 'close') c._fireClose(); };
  bc.postMessage({ to: 'host', from: id, k: 'open' });
  setTimeout(() => { if (!opened) h.onError('Bu kodla açık bir oda bulunamadı.'); }, 2500);
  return { close() { c.close(); bc.close(); } };
}

export const host = LOCAL ? localHost : peerHost;
export const join = LOCAL ? localJoin : peerJoin;
