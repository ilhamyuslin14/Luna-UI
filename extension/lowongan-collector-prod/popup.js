import { SUPABASE_URL, TABLE_NAME, ENV_LABEL } from './config.js';

// Popup: saklar on/off, email pengirim (submitted_by), dan penanda tujuan data. Tanpa login.
const $ = (id) => document.getElementById(id);
const getEnabled = async () => (await chrome.storage.local.get('enabled')).enabled !== false; // default: aktif

function renderSwitch(enabled) {
  $('toggle-enabled').checked = enabled;
  $('switch-state').textContent = enabled ? 'Aktif: panel muncul di JobStreet, Glints, dan KitaLulus' : 'Nonaktif';
}

$('env').textContent = ENV_LABEL;
$('ver').textContent = 'v' + chrome.runtime.getManifest().version;
$('target').textContent = `Data disimpan ke: ${SUPABASE_URL.replace(/^https?:\/\//, '')} · tabel ${TABLE_NAME}`;
$('toggle-enabled').addEventListener('change', async (e) => {
  await chrome.storage.local.set({ enabled: e.target.checked });
  renderSwitch(e.target.checked);
});
getEnabled().then(renderSwitch);

// Email pengirim: wajib sebelum menyimpan lowongan.
const EMAIL_VALID = /^[^s@]+@[^s@]+.[^s@]+$/;
function pesanEmail(teks, jenis) {
  $('email-msg').textContent = teks;
  $('email-msg').className = `msg ${jenis}`;
}
chrome.storage.local.get('submitterEmail').then(({ submitterEmail }) => {
  if (submitterEmail) { $('email').value = submitterEmail; pesanEmail('Tersimpan.', 'ok'); }
  else pesanEmail('Belum diisi: lowongan belum bisa disimpan.', 'err');
});
$('email-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = $('email').value.trim().toLowerCase();
  if (!EMAIL_VALID.test(email)) { pesanEmail('Format email tidak valid.', 'err'); $('email').focus(); return; }
  await chrome.storage.local.set({ submitterEmail: email });
  pesanEmail('Tersimpan.', 'ok');
});
