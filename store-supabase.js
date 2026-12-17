/* หมูหยองแอป: ระบบสมาชิกจริงบน Supabase. ใช้ชื่อฟังก์ชันเดียวกับ store.js
   ข้อมูลถูกคุมด้วย Row Level Security ใน supabase/schema.sql
   ยังไม่มีการเก็บเงิน: checkout ปิดไว้ แอดมินต่ออายุให้เอง */
window.Store = (function () {
  var DAY = 86400000, FREE_LOOKUPS = 3;
  var PLANS = { free: { name: 'ฟรี', price: 0, days: 0 }, m1: { name: 'รายเดือน', price: 249, days: 30 }, m6: { name: '6 เดือน', price: 1290, days: 182 }, y1: { name: 'รายปี', price: 2390, days: 365 } };
  var sb = supabase.createClient(MOO_CONFIG.supabaseUrl, MOO_CONFIG.supabaseAnonKey);
  var db = { users: [], payments: [], log: [], settings: { safeWords: true, trialDays: 14, aiDailyCap: 150 }, session: null };
  var pendingEmail = null, used = 0, back = location.origin + location.pathname;
  sb.auth.onAuthStateChange(function (ev) { if (ev === 'PASSWORD_RECOVERY') { db.recovery = true; location.hash = 'login'; } });
  function thErr(e) {
    var m = (e && e.message) || '';
    if (/Invalid login credentials/i.test(m)) return 'อีเมลหรือรหัสผ่านไม่ถูกต้อง';
    if (/Email not confirmed/i.test(m)) return 'ยังไม่ได้ยืนยันอีเมล กดลิงก์ในอีเมลที่หมูหยองส่งไปก่อนนะ';
    if (/already registered|already exists/i.test(m)) return 'อีเมลนี้สมัครแล้ว ลองเข้าสู่ระบบ หรือกดลืมรหัสผ่าน';
    if (/Password should be|weak/i.test(m)) return 'รหัสผ่านสั้นไป ใช้อย่างน้อย 8 ตัว';
    if (/rate limit|too many|seconds/i.test(m)) return 'ส่งถี่เกินไป รอสักครู่แล้วลองใหม่';
    if (/provider is not enabled|Unsupported provider/i.test(m)) return 'ช่องทางนี้ยังไม่เปิด ใช้อีเมลไปก่อนนะ';
    return 'ไม่สำเร็จ ลองใหม่อีกครั้ง';
  }

  function t(x) { return x ? new Date(x).getTime() : 0; }
  function row(p) { return { id: p.id, name: p.name, email: p.email, role: p.role, plan: p.plan, trialEnd: t(p.trial_end), expires: t(p.expires), created: t(p.created), status: p.status }; }
  function me() { return db.users.find(function (u) { return u.id === db.session; }) || null; }
  function access(u) {
    u = u || me(); if (!u) return 'guest'; if (u.status === 'banned') return 'banned';
    var n = Date.now();
    if (u.plan !== 'free' && u.expires > n) return 'paid';
    if (u.trialEnd > n) return 'trial';
    if (u.plan !== 'free' && u.expires) return 'expired';
    return 'free';
  }
  function isAdmin(u) { u = u || me(); return !!u && (u.role === 'owner' || u.role === 'admin'); }
  function full(u) { var a = access(u); return a === 'paid' || a === 'trial' || isAdmin(u); }

  async function load() {
    var s = (await sb.auth.getSession()).data.session;
    db.session = s ? s.user.id : null;
    var st = await sb.from('settings').select('k,v');
    (st.data || []).forEach(function (r) { db.settings[r.k] = r.v; });
    if (!db.session) { db.users = []; return; }
    var pr = await sb.from('profiles').select('*').order('created');
    db.users = (pr.data || []).map(row);
    if (isAdmin()) {
      var pay = await sb.from('payments').select('*').order('at', { ascending: false }).limit(200);
      db.payments = (pay.data || []).map(function (p) { return { id: p.id, user: p.user_id, plan: p.plan, amount: p.amount, method: p.method, at: t(p.at), status: p.status }; });
      var lg = await sb.from('audit_log').select('*').order('at', { ascending: false }).limit(30);
      db.log = (lg.data || []).map(function (l) { return { at: t(l.at), what: l.what }; });
    }
    var lk = await sb.from('lookups').select('n').eq('user_id', db.session).eq('day', new Date().toISOString().slice(0, 10)).maybeSingle();
    used = lk.data ? lk.data.n : 0;
  }
  async function log(what) { await sb.from('audit_log').insert({ who: db.session, what: what }); }

  return {
    mode: 'real', PLANS: PLANS, FREE_LOOKUPS: FREE_LOOKUPS, DAY: DAY,
    init: load,
    db: function () { return db; }, me: me, access: access, isAdmin: isAdmin, full: full,
    lookupsLeft: function () { return !me() ? 0 : full() ? Infinity : Math.max(0, FREE_LOOKUPS - used); },
    useLookup: function () { if (!me() || full()) return; used++; sb.rpc('use_lookup'); },
    requestCode: async function (email) {
      pendingEmail = email.trim().toLowerCase();
      var r = await sb.auth.signInWithOtp({ email: pendingEmail, options: { shouldCreateUser: true, emailRedirectTo: location.origin + location.pathname } });
      return r.error ? { error: thErr(r.error) } : 'sent';
    },
    verifyCode: async function (code, name) {
      var r = await sb.auth.verifyOtp({ email: pendingEmail, token: code.trim(), type: 'email' });
      if (r.error) return { ok: false, msg: 'รหัสไม่ถูกต้องหรือหมดอายุ' };
      if (name) await sb.rpc('set_my_name', { n: name });
      await load(); return { ok: true, user: me() };
    },
    signUp: async function (email, pass, name) {
      var r = await sb.auth.signUp({ email: email.trim().toLowerCase(), password: pass, options: { data: { name: name || '' }, emailRedirectTo: back } });
      if (r.error) return { error: thErr(r.error) };
      if (r.data && r.data.user && r.data.user.identities && !r.data.user.identities.length) return { error: thErr({ message: 'already registered' }) };
      if (!r.data.session) return { confirm: true };
      await load(); return { ok: true, user: me() };
    },
    signIn: async function (email, pass) {
      var r = await sb.auth.signInWithPassword({ email: email.trim().toLowerCase(), password: pass });
      if (r.error) return { error: thErr(r.error) };
      await load(); return { ok: true, user: me() };
    },
    resetPass: async function (email) {
      var r = await sb.auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo: back });
      return r.error ? { error: thErr(r.error) } : { ok: true };
    },
    setPass: async function (pass) {
      var r = await sb.auth.updateUser({ password: pass });
      if (r.error) return { error: thErr(r.error) };
      db.recovery = false; return { ok: true };
    },
    oauth: async function (provider) {
      var r = await sb.auth.signInWithOAuth({ provider: ({ line: 'custom:line' })[provider] || provider, options: { redirectTo: back } });
      return r.error ? { error: thErr(r.error) } : { ok: true };
    },
    providers: (MOO_CONFIG.providers || []),
    demoLogin: function () {},
    logout: async function () { await sb.auth.signOut(); db.session = null; db.users = []; },
    deleteMe: async function () { var r = await sb.rpc('delete_me'); if (!r.error) { await sb.auth.signOut(); db.session = null; } return !r.error; },
    checkout: async function () { return null; },
    adminSet: async function (id, patch, why) {
      var m = {}; Object.keys(patch).forEach(function (k) { m[{ trialEnd: 'trial_end' }[k] || k] = k === 'expires' || k === 'trialEnd' ? new Date(patch[k]).toISOString() : patch[k]; });
      var r = await sb.from('profiles').update(m).eq('id', id);
      if (!r.error) { var u = db.users.find(function (x) { return x.id === id; }); await log(why + ': ' + (u ? u.email : id)); }
      await load();
    },
    extend: async function (id, days) {
      var u = db.users.find(function (x) { return x.id === id; }); if (!u) return;
      await this.adminSet(id, { plan: u.plan === 'free' ? 'm1' : u.plan, expires: Math.max(Date.now(), u.expires || 0) + days * DAY }, 'ต่ออายุ ' + days + ' วัน');
    },
    setting: async function (k, v) { await sb.from('settings').upsert({ k: k, v: v }); await log('ตั้งค่า ' + k + ' = ' + v); db.settings[k] = v; },
    stats: function () {
      var n = Date.now(), c = { all: 0, paid: 0, trial: 0, free: 0, expired: 0 };
      db.users.forEach(function (u) { if (u.role === 'owner') return; c.all++; var a = access(u); if (c[a] != null) c[a]++; });
      c.revenue30 = db.payments.filter(function (p) { return p.at > n - 30 * DAY && p.status === 'paid'; }).reduce(function (s, p) { return s + p.amount; }, 0);
      c.expSoon = db.users.filter(function (u) { return u.expires > n && u.expires < n + 7 * DAY; }).length;
      return c;
    },
    reset: function () {}
  };
})();
