/**
 * Griffin Consulting Workspace: Gmail connection.
 * Runs inside your own Gmail, on Google Apps Script (free). Every 10 minutes it:
 *   1. sends the emails you wrote in the Workspace, from this Gmail account
 *   2. copies in emails to or from people and companies in the CRM. All other mail is ignored.
 *   3. picks up website contact form submissions as leads
 *   4. picks up Google Voice texts from CRM contacts, if Voice forwards messages to this Gmail
 *
 * Setup: paste your settings line from Workspace > Settings below, choose "setup" above, press Run.
 * To stop: run "disconnect".
 */
const SETTINGS = { url: 'PASTE', apikey: 'PASTE', key: 'PASTE' };

const FIRST_LOOK_BACK_DAYS = 90;
const MAX_MESSAGES = 80;          // per run; the rest are picked up next time

function setup() {
  if (SETTINGS.key === 'PASTE') throw new Error('Paste your settings line from Workspace > Settings first.');
  disconnect();
  sync();
  ScriptApp.newTrigger('sync').timeBased().everyMinutes(10).create();
  console.log('Connected. Your Gmail will sync every 10 minutes.');
}

function disconnect() {
  ScriptApp.getProjectTriggers().filter((t) => t.getHandlerFunction() === 'sync').forEach((t) => ScriptApp.deleteTrigger(t));
}

function sync() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    const started = new Date();
    const job = call_('crm_sync_pull', { p_key: SETTINGS.key });
    const me = Session.getEffectiveUser().getEmail().toLowerCase();

    job.outbox.forEach((mail) => {
      const result = { id: mail.id };
      try {
        const sent = GmailApp.createDraft(mail.to_email, mail.subject, mail.body, { name: 'Griffin Consulting' }).send();
        try { result.message_id = messageId_(sent); } catch (e) { /* sent; the sync still records it */ }
      } catch (e) { result.error = String(e.message || e); }
      call_('crm_sync_push', { p_key: SETTINGS.key, p_sent: [result] });
    });

    // ten minutes of overlap; the database ignores anything it already has
    const since = job.last_sync ? new Date(new Date(job.last_sync).getTime() - 600000) : daysAgo_(FIRST_LOOK_BACK_DAYS);
    const fresh = new Set(job.new_addresses);
    const found = [];
    collect_(job.addresses.filter((a) => !fresh.has(a)), since, job, me, found);
    collect_(job.new_addresses, daysAgo_(FIRST_LOOK_BACK_DAYS), job, me, found);
    voice_(since, found);
    found.sort((a, b) => (a.at < b.at ? -1 : 1));

    const batch = found.slice(0, MAX_MESSAGES);
    for (let i = 0; i < batch.length; i += 20) call_('crm_sync_push', { p_key: SETTINGS.key, p_messages: batch.slice(i, i + 20).map(fill_) });

    call_('crm_sync_push', { p_key: SETTINGS.key, p_leads: leads_(since) });
    // If there was more than one run can hold, last_sync stays put and the next run carries on.
    if (found.length <= MAX_MESSAGES) call_('crm_sync_push', { p_key: SETTINGS.key, p_done: started.toISOString() });
  } finally { lock.releaseLock(); }
}

function collect_(addresses, since, job, me, found) {
  const known = new Set(job.addresses), staff = new Set(job.staff.concat([me], GmailApp.getAliases().map((a) => a.toLowerCase())));  // aliases: addresses this Gmail can send as
  const cache = CacheService.getScriptCache();
  const have = new Set(found.map((f) => f.gmail_id));
  for (let i = 0; i < addresses.length; i += 20) {
    const any = addresses.slice(i, i + 20).map((a) => 'from:' + a + ' OR to:' + a + ' OR cc:' + a).join(' OR ');
    const query = '(' + any + ') after:' + Math.floor(since.getTime() / 1000) + ' -in:chats -in:drafts -in:spam -in:trash';
    for (let start = 0; start < 500; start += 100) {
      const threads = GmailApp.search(query, start, 100);
      GmailApp.getMessagesForThreads(threads).forEach((list) => list.forEach((msg) => {
        if (msg.isDraft() || msg.getDate() < since || have.has(msg.getId()) || cache.get('m' + msg.getId())) return;
        const from = emails_(msg.getFrom())[0] || '';
        const others = [from].concat(emails_(msg.getTo()), emails_(msg.getCc())).filter((a) => known.has(a));
        if (!others.length) return;                       // another message in the same thread
        have.add(msg.getId());
        found.push({ gmail_id: msg.getId(), type: 'email', direction: staff.has(from) ? 'out' : 'in', from: from,
          addresses: others, subject: msg.getSubject(), at: msg.getDate().toISOString() });
      }));
      if (threads.length < 100) break;
    }
  }
}

// Google Voice forwards texts from <your number>.<their number>.<code>@txt.voice.google.com
function voice_(since, found) {
  GmailApp.search('from:txt.voice.google.com after:' + Math.floor(since.getTime() / 1000), 0, 50).forEach((t) => t.getMessages().forEach((msg) => {
    const m = /\.1?(\d{10})\.[^@]*@txt\.voice\.google\.com/i.exec(msg.getFrom());
    if (m && msg.getDate() >= since) found.push({ gmail_id: msg.getId(), type: 'text', direction: 'in', phone: m[1], subject: null, at: msg.getDate().toISOString() });
  }));
}

function fill_(item) {
  const msg = GmailApp.getMessageById(item.gmail_id);
  item.message_id = messageId_(msg);
  item.body = unquote_(msg.getPlainBody()).slice(0, 20000);
  const names = msg.getAttachments({ includeInlineImages: false }).map((a) => a.getName());
  if (names.length) item.body += '\n\n[Attachments in Gmail: ' + names.join(', ') + ']';
  CacheService.getScriptCache().put('m' + item.gmail_id, '1', 21600);
  return item;
}

function leads_(since) {
  const out = [];
  GmailApp.search('from:formspree.io subject:"Griffin Consulting" after:' + Math.floor(since.getTime() / 1000), 0, 50).forEach((t) => t.getMessages().forEach((msg) => {
    if (msg.getDate() < since || !/formspree\.io/i.test(msg.getFrom()) || !/new submission/i.test(msg.getSubject())) return;
    const raw = msg.getPlainBody();
    out.push({ message_id: messageId_(msg), subject: msg.getSubject(), raw: raw.slice(0, 20000), fields: parseForm_(raw), at: msg.getDate().toISOString() });
  }));
  return out;
}

// Reads "first_name: Pat" and "first_name:" followed by the value on the next lines
function parseForm_(text) {
  const names = ['first_name', 'last_name', 'email', 'organization', 'services', 'message'];
  const fields = {}; let current = null;
  String(text).replace(/\r/g, '').split('\n').forEach((line) => {
    const m = /^[\s*>]*([a-z_ ]+?)(?:\[\])?[\s*]*:[\s*]*(.*)$/i.exec(line);
    const name = m && m[1].trim().toLowerCase().replace(/ /g, '_');
    if (name === 'privacy_consent' || /^submitted\b/i.test(line.trim())) { current = null; return; }
    if (m && names.indexOf(name) >= 0) { current = name; fields[name] = m[2].trim(); }
    else if (current && line.trim()) {
      if (current !== 'message' && current !== 'services' && fields[current]) { current = null; return; }
      fields[current] = (fields[current] ? fields[current] + '\n' : '') + line.trim();
    }
  });
  return fields;
}

function unquote_(body) {
  return String(body || '').replace(/\r/g, '').split(/\n(?:On .{5,200}?wrote:|-{3,} ?(?:Original|Forwarded) message)/s)[0].trim();
}
function emails_(text) { return (String(text || '').toLowerCase().match(/[^\s<>",;:]+@[^\s<>",;:]+/g) || []); }
function messageId_(msg) { return msg.getHeader('Message-ID') || msg.getHeader('Message-Id') || 'gmail-' + msg.getId(); }
function daysAgo_(n) { return new Date(Date.now() - n * 86400000); }

function call_(fn, args) {
  const res = UrlFetchApp.fetch(SETTINGS.url + '/rest/v1/rpc/' + fn, { method: 'post', contentType: 'application/json',
    headers: { apikey: SETTINGS.apikey }, payload: JSON.stringify(args), muteHttpExceptions: true });
  if (res.getResponseCode() >= 300) throw new Error(fn + ' failed (' + res.getResponseCode() + '): ' + res.getContentText().slice(0, 300));
  return JSON.parse(res.getContentText() || 'null');
}
