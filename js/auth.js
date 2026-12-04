/* =========================================================
   auth.js  -  Login, logout and the current session.
   The session stores only the user id and role (never the password).
   ========================================================= */

const Auth = (() => {
  const SESSION_KEY = 'sms_session';

  async function login(username, password) {
    const user = DB.all('users').find(u => u.username === username.trim());
    if (!user) return { ok: false, msg: 'Invalid username or password' };
    const hash = await DB.hashPassword(password, user.salt);
    if (hash !== user.hash) return { ok: false, msg: 'Invalid username or password' };
    localStorage.setItem(SESSION_KEY, JSON.stringify({ userId: user.id, at: Date.now() }));
    return { ok: true, user };
  }

  function current() {
    const s = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
    if (!s) return null;
    return DB.all('users').find(u => u.id === s.userId) || null;
  }

  function logout() { localStorage.removeItem(SESSION_KEY); }

  return { login, current, logout };
})();