// Everything the Workspace reads from or writes to the database goes through this file.
// It uses the same Supabase project, and so the same sign-in, as Griffin Academy.
import { createClient } from '../academy/assets/vendor/supabase.js';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from '../academy/assets/js/config.js';

const db = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
const ok = ({ data, error }) => { if (error) throw new Error(error.message); return data; };

// The API returns at most 1,000 rows at a time
async function all(table, order) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const page = ok(await db.from(table).select('*').order(order).order('id').range(from, from + 999));
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

export const api = {
  demo: false,
  gmailSettings: (key) => `const SETTINGS = ${JSON.stringify({ url: SUPABASE_URL, apikey: SUPABASE_PUBLISHABLE_KEY, key })};`,
  async user() { return (await db.auth.getSession()).data.session?.user || null; },
  async signIn(email, password) { ok(await db.auth.signInWithPassword({ email, password })); },
  async signOut() { await db.auth.signOut(); },
  async forgot(email) { ok(await db.auth.resetPasswordForEmail(email, { redirectTo: new URL('../academy/reset.html', location.href).href })); },
  onSignedOut(fn) { db.auth.onAuthStateChange((e) => { if (e === 'SIGNED_OUT') fn(); }); },

  async load() {
    const staff = ok(await db.from('crm_staff').select('*').order('name'));
    const user = await this.user();
    if (!staff.some((s) => s.user_id === user?.id && s.active)) return { staff: [] };   // signed in, but not on the staff list
    const [companies, contacts, links, outbox, leads, mailboxes, recent, rates, proposals, plines, deliverables, invoices, ilines, payments, events, access,
      engagements, steps, forms, items, time, snapshots, agreements, signers, overrides, reviews, requests, files, flinks, doctypes, fsends, fapprovals] = await Promise.all([
      all('crm_companies', 'name'), all('crm_contacts', 'first_name'), all('crm_affiliations', 'created_at'),
      db.from('crm_outbox').select('*').neq('status', 'sent').order('created_at', { ascending: false }).then(ok),
      db.from('crm_web_leads').select('*').eq('status', 'new').order('received_at', { ascending: false }).then(ok),
      db.from('crm_mailboxes').select('user_id, created_at, last_sync').then(ok),
      db.from('crm_activities').select('*').order('occurred_at', { ascending: false }).limit(12).then(ok),
      db.from('crm_rate_card').select('*').eq('active', true).order('sort').then(ok),
      all('crm_proposals', 'created_at'), all('crm_proposal_lines', 'sort'), all('crm_deliverables', 'created_at'),
      all('crm_invoices', 'created_at'), all('crm_invoice_lines', 'sort'), all('crm_payments', 'created_at'),
      all('crm_doc_events', 'at'), all('crm_portal_access', 'created_at'),
      all('crm_engagements', 'created_at'), all('crm_eng_steps', 'sort'), all('crm_eng_forms', 'code'), all('crm_eng_items', 'sort'), all('crm_eng_time', 'worked_on'),
      db.from('crm_eng_snapshots').select('id, engagement_id, label, taken_at, taken_by, data').order('taken_at').then(ok),
      all('crm_agreements', 'created_at'), all('crm_agreement_signers', 'seq'), all('crm_overrides', 'at'), all('crm_item_reviews', 'created_at'), all('crm_access_requests', 'created_at'),
      all('crm_files', 'created_at'), all('crm_file_links', 'created_at'), db.from('crm_doc_types').select('*').order('sort').then(ok), all('crm_file_sends', 'created_at'), all('crm_file_approvals', 'requested_at'),
    ]);
    return { staff, companies, contacts, links, outbox, leads, mailboxes, recent, rates, proposals, plines, deliverables, invoices, ilines, payments, events, access, engagements, steps, forms, items, time, snapshots, agreements, signers, overrides, reviews, requests: requests.slice().reverse(), files, flinks, doctypes, fsends, fapprovals };
  },
  async timeline(kind, id, limit) {
    return ok(await db.from('crm_activities').select('*').eq(kind === 'company' ? 'company_id' : 'contact_id', id)
      .order('occurred_at', { ascending: false }).order('created_at', { ascending: false }).limit(limit));
  },
  async audit(id) { return ok(await db.from('crm_audit').select('*').eq('record_id', id).order('at', { ascending: false }).limit(100)); },
  async allActivities() { return all('crm_activities', 'occurred_at'); },

  async insert(table, row) { return ok(await db.from(table).insert(row).select().single()); },
  async insertMany(table, rows) { return ok(await db.from(table).insert(rows).select()); },
  async update(table, id, row) {
    const rows = ok(await db.from(table).update(row).eq('id', id).select());
    if (!rows.length) throw new Error('That change was not allowed.');
    return rows[0];
  },
  async updateWhere(table, col, value, row) {
    const rows = ok(await db.from(table).update(row).eq(col, value).select());
    if (!rows.length) throw new Error('That change was not allowed.');
    return rows[0];
  },
  async remove(table, col, id) { ok(await db.from(table).delete().eq(col, id)); },
  async formVersions(formId) { return ok(await db.from('crm_eng_form_versions').select('*').eq('form_id', formId).order('version', { ascending: false })); },
  async rpc(fn, args) { return ok(await db.rpc(fn, args)); },
  async mailboxKey() { return ok(await db.rpc('crm_new_mailbox_key')); },

  async upload(file, folder) {
    const path = `${folder ? folder + '/' : ''}${crypto.randomUUID()}/${file.name.replace(/[^A-Za-z0-9._-]/g, '_')}`;
    ok(await db.storage.from('crm-files').upload(path, file, { contentType: file.type }));
    return path;
  },
  async fileUrl(path, seconds = 300, download) {
    return ok(await db.storage.from('crm-files').createSignedUrl(path, seconds, download ? { download } : undefined)).signedUrl;
  },
  async removeFile(path) { ok(await db.storage.from('crm-files').remove([path])); },
};
