'use strict';
// Meridian login / setup flow. Loaded under a strict CSP (no inline script).

(function () {
  const $ = (id) => document.getElementById(id);
  const STEPS = ['step-loading', 'step-login', 'step-totp', 'step-recover', 'step-setup', 'step-setup-totp', 'step-codes', 'step-recovered'];
  const { startRegistration, startAuthentication } = window.SimpleWebAuthnBrowser;

  function show(step) {
    STEPS.forEach(s => { $(s).hidden = s !== step; });
    const input = $(step).querySelector('input');
    if (input) setTimeout(() => input.focus(), 50);
  }
  function showError(msg) {
    const el = $('error');
    el.textContent = msg || '';
    el.hidden = !msg;
  }
  async function api(path, body, method = 'POST') {
    const resp = await fetch(path, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: method === 'GET' ? undefined : JSON.stringify(body || {}),
      credentials: 'same-origin'
    });
    let data = {};
    try { data = await resp.json(); } catch (e) {}
    if (!resp.ok) throw new Error(data.error || ('Fout ' + resp.status));
    return data;
  }
  // Disable a button while an async action runs
  function busy(btn, fn) {
    return async (e) => {
      if (e) e.preventDefault();
      showError('');
      const b = btn instanceof HTMLFormElement ? btn.querySelector('button[type="submit"]') : btn;
      if (b) b.disabled = true;
      try { await fn(); }
      catch (err) {
        const msg = err && err.name === 'NotAllowedError'
          ? 'Passkey-verzoek geannuleerd of verlopen.'
          : (err && err.message) || 'Er ging iets mis.';
        showError(msg);
      }
      finally { if (b) b.disabled = false; }
    };
  }
  function goApp() { window.location.replace('/'); }

  function renderCodes(codes) {
    const ol = $('codes');
    ol.replaceChildren(...codes.map(c => { const li = document.createElement('li'); li.textContent = c; return li; }));
    $('codes-saved').checked = false;
    $('btn-codes-done').disabled = true;
    $('btn-copy-codes').onclick = async () => {
      try { await navigator.clipboard.writeText(codes.join('\n')); $('btn-copy-codes').textContent = 'Gekopieerd'; }
      catch (e) { showError('Kopiëren mislukt; selecteer de codes handmatig.'); }
    };
    show('step-codes');
  }
  function renderQr(uri, secret) {
    const qr = window.qrcode(0, 'M');
    qr.addData(uri);
    qr.make();
    // createSvgTag output is generated locally from our own data
    $('qr').innerHTML = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
    $('totp-secret').textContent = secret.replace(/(.{4})/g, '$1 ').trim();
  }

  // ---------- login ----------
  $('btn-login').addEventListener('click', busy($('btn-login'), async () => {
    const { options } = await api('/api/auth/login/options');
    const response = await startAuthentication({ optionsJSON: options });
    await api('/api/auth/login/verify', { response });
    show('step-totp');
  }));

  $('form-totp').addEventListener('submit', busy($('form-totp'), async () => {
    await api('/api/auth/totp', { code: $('totp-code').value });
    goApp();
  }));

  $('link-use-recovery').addEventListener('click', () => {
    $('form-totp-recovery').hidden = false;
    $('totp-recovery-code').focus();
  });
  $('form-totp-recovery').addEventListener('submit', busy($('form-totp-recovery'), async () => {
    await api('/api/auth/totp', { recoveryCode: $('totp-recovery-code').value });
    const acct = await api('/api/account', null, 'GET');
    $('codes-left').textContent = acct.recoveryCodesLeft;
    show('step-recovered');
  }));

  // ---------- lost passkey ----------
  $('link-recover').addEventListener('click', () => { showError(''); show('step-recover'); });
  $('link-back').addEventListener('click', () => { showError(''); show('step-login'); });
  $('form-recover').addEventListener('submit', busy($('form-recover'), async () => {
    const { options } = await api('/api/auth/recover', { recoveryCode: $('recover-code').value, code: $('recover-totp').value });
    const response = await startRegistration({ optionsJSON: options });
    await api('/api/auth/recover/passkey', { response });
    goApp();
  }));

  // ---------- first-time setup ----------
  $('form-setup').addEventListener('submit', busy($('form-setup'), async () => {
    const { options } = await api('/api/setup/start', { token: $('setup-token').value });
    $('setup-token').value = '';
    const response = await startRegistration({ optionsJSON: options });
    const { otpauth, secret } = await api('/api/setup/passkey', { response, name: 'Eerste passkey' });
    renderQr(otpauth, secret);
    show('step-setup-totp');
  }));
  $('form-setup-totp').addEventListener('submit', busy($('form-setup-totp'), async () => {
    const { recoveryCodes } = await api('/api/setup/totp', { code: $('setup-totp-code').value });
    renderCodes(recoveryCodes);
  }));
  $('codes-saved').addEventListener('change', (e) => { $('btn-codes-done').disabled = !e.target.checked; });
  $('btn-codes-done').addEventListener('click', goApp);

  // ---------- initial state ----------
  (async () => {
    if (!window.PublicKeyCredential) {
      show('step-login');
      showError('Deze browser ondersteunt geen passkeys.');
      return;
    }
    try {
      const st = await api('/api/auth/status', null, 'GET');
      if (st.stage === 'full') return goApp();
      if (!st.setupComplete) {
        show('step-setup');
        if (st.missing && st.missing.length) {
          showError('Stel eerst in Cloudflare (Worker → Settings → Variables and Secrets) deze secrets in: ' + st.missing.join(', ') + '.');
        }
        return;
      }
      show(st.stage === 'mfa' ? 'step-totp' : 'step-login');
    } catch (e) {
      show('step-login');
      showError('Server niet bereikbaar.');
    }
  })();
})();
