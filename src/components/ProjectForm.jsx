import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { Message, Modal, PROJECT_STATUS, dbError } from './ui';

const STANDAARD_CHECKLIST = [
  
].join('\n');

const LEEG = {
  code: '', name: '', customer_id: '', address: '', status: 'gepland', manager_id: '',
  start_date: '', deadline: '', budget: '', budget_currency: 'SRD', notes: '',
};

// Nieuw project (project = null) of bestaand project bewerken.
export default function ProjectForm({ project, onClose, onSaved }) {
  const { access } = useAuth();
  const nieuw = !project;
  const [form, setForm] = useState(() => (project ? { ...LEEG, ...nullsToEmpty(project) } : LEEG));
  const [checklist, setChecklist] = useState(STANDAARD_CHECKLIST);
  const [customers, setCustomers] = useState([]);
  const [people, setPeople] = useState([]);
  const [newCustomer, setNewCustomer] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    (async () => {
      const [{ data: c }, { data: p }] = await Promise.all([
        supabase.from('customers').select('id, name').order('name'),
        supabase.from('profiles').select('id, full_name, email, role').eq('active', true).order('full_name'),
      ]);
      setCustomers(c ?? []);
      setPeople(p ?? []);
      if (nieuw) {
        // Volgend projectnummer voorstellen: GG-PROJ-001, -002, ...
        const { data: last } = await supabase.from('projects').select('code').like('code', 'GG-PROJ-%')
          .order('code', { ascending: false }).limit(1);
        const n = last?.[0] ? parseInt(last[0].code.replace(/\D/g, ''), 10) + 1 : 1;
        setForm((f) => ({ ...f, code: f.code || `GG-PROJ-${String(n).padStart(3, '0')}`, manager_id: f.manager_id || access.user_id }));
      }
    })();
  }, [nieuw, access.user_id]);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function save(e) {
    e.preventDefault();
    if (!form.code.trim() || !form.name.trim()) return setMsg({ kind: 'err', text: 'Vul een projectnummer en een naam in.' });
    if (form.start_date && form.deadline && form.deadline < form.start_date) {
      return setMsg({ kind: 'err', text: 'De deadline ligt voor de startdatum.' });
    }
    setBusy(true);
    setMsg(null);

    let customerId = form.customer_id || null;
    if (form.customer_id === '__nieuw__') {
      if (!newCustomer.trim()) { setBusy(false); return setMsg({ kind: 'err', text: 'Vul de naam van de nieuwe klant in.' }); }
      const { data, error } = await supabase.from('customers').insert({ name: newCustomer.trim() }).select('id').single();
      if (error) { setBusy(false); return setMsg({ kind: 'err', text: dbError(error) }); }
      customerId = data.id;
    }

    const row = {
      code: form.code.trim(),
      name: form.name.trim(),
      customer_id: customerId,
      address: form.address.trim(),
      status: form.status,
      manager_id: form.manager_id || null,
      start_date: form.start_date || null,
      deadline: form.deadline || null,
      budget: form.budget === '' ? null : Number(form.budget),
      budget_currency: form.budget_currency,
      notes: form.notes,
    };

    const { data, error } = nieuw
      ? await supabase.from('projects').insert(row).select('id').single()
      : await supabase.from('projects').update(row).eq('id', project.id).select('id').single();
    if (error) { setBusy(false); return setMsg({ kind: 'err', text: dbError(error) }); }

    if (nieuw) {
      const taken = checklist.split('\n').map((t) => t.trim()).filter(Boolean)
        .map((description, position) => ({ project_id: data.id, description, position }));
      if (taken.length) {
        const { error: tErr } = await supabase.from('project_tasks').insert(taken);
        if (tErr) { setBusy(false); return setMsg({ kind: 'err', text: `Project opgeslagen, maar de checklist niet: ${dbError(tErr)}` }); }
      }
    }
    setBusy(false);
    onSaved(data.id);
  }

  return (
    <Modal title={nieuw ? 'Nieuw project' : `Project bewerken · ${project.code}`} onClose={onClose} wide>
      <form onSubmit={save}>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="p-code">Projectnummer</label>
            <input id="p-code" value={form.code} onChange={set('code')} required />
          </div>
          <div className="field">
            <label htmlFor="p-status">Status</label>
            <select id="p-status" value={form.status} onChange={set('status')}>
              {Object.entries(PROJECT_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </div>
          <div className="field full">
            <label htmlFor="p-name">Projectnaam</label>
            <input id="p-name" value={form.name} onChange={set('name')} required placeholder="Bijv. Campus Zanderij" />
          </div>
          <div className="field">
            <label htmlFor="p-customer">Klant</label>
            <select id="p-customer" value={form.customer_id} onChange={set('customer_id')}>
              <option value="">Geen klant</option>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              <option value="__nieuw__">+ Nieuwe klant…</option>
            </select>
          </div>
          {form.customer_id === '__nieuw__' ? (
            <div className="field">
              <label htmlFor="p-newcust">Naam nieuwe klant</label>
              <input id="p-newcust" value={newCustomer} onChange={(e) => setNewCustomer(e.target.value)} autoFocus />
            </div>
          ) : (
            <div className="field">
              <label htmlFor="p-manager">Projectleider</label>
              <select id="p-manager" value={form.manager_id} onChange={set('manager_id')}>
                <option value="">Geen</option>
                {people.map((p) => <option key={p.id} value={p.id}>{p.full_name || p.email}</option>)}
              </select>
            </div>
          )}
          {form.customer_id === '__nieuw__' && (
            <div className="field">
              <label htmlFor="p-manager2">Projectleider</label>
              <select id="p-manager2" value={form.manager_id} onChange={set('manager_id')}>
                <option value="">Geen</option>
                {people.map((p) => <option key={p.id} value={p.id}>{p.full_name || p.email}</option>)}
              </select>
            </div>
          )}
          <div className="field full">
            <label htmlFor="p-address">Adres van het project</label>
            <input id="p-address" value={form.address} onChange={set('address')} />
          </div>
          <div className="field">
            <label htmlFor="p-start">Startdatum</label>
            <input id="p-start" type="date" value={form.start_date} onChange={set('start_date')} />
          </div>
          <div className="field">
            <label htmlFor="p-deadline">Deadline</label>
            <input id="p-deadline" type="date" value={form.deadline} onChange={set('deadline')} />
          </div>
          <div className="field">
            <label htmlFor="p-budget">Budget</label>
            <input id="p-budget" type="number" min="0" step="0.01" value={form.budget} onChange={set('budget')} />
          </div>
          <div className="field">
            <label htmlFor="p-cur">Valuta budget</label>
            <select id="p-cur" value={form.budget_currency} onChange={set('budget_currency')}>
              <option>SRD</option><option>USD</option><option>EUR</option>
            </select>
          </div>
          {nieuw && (
            <div className="field full">
              <label htmlFor="p-tasks">Checklist: één taak per regel</label>
              <textarea id="p-tasks" rows={7} value={checklist} onChange={(e) => setChecklist(e.target.value)} />
            </div>
          )}
          <div className="field full">
            <label htmlFor="p-notes">Opmerkingen</label>
            <textarea id="p-notes" value={form.notes} onChange={set('notes')} />
          </div>
        </div>
        <Message msg={msg} />
        <div className="actions modal-actions">
          <button className="btn" type="submit" disabled={busy}>{busy ? 'Opslaan…' : nieuw ? 'Project aanmaken' : 'Wijzigingen opslaan'}</button>
          <button className="btn secondary" type="button" onClick={onClose}>Annuleren</button>
        </div>
      </form>
    </Modal>
  );
}

function nullsToEmpty(obj) {
  return Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, v ?? '']));
}