import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download, Eye, FileImage, FileText, FolderOpen, Pencil, Search, Trash2, Upload } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { Badge, DOC_KIND, Message, Modal, dbError, fileSize, fmtDate } from '../components/ui';

const BUCKET = 'documenten';

function veiligeNaam(name) {
  return name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/_+/g, '_').slice(-120) || 'bestand';
}
function zonderExtensie(name) {
  return name.replace(/\.[^.]+$/, '');
}
const isImage = (d) => /^image\//.test(d.mime_type) || /\.(jpe?g|png|webp|gif|heic)$/i.test(d.file_name);
const isPdf = (d) => d.mime_type === 'application/pdf' || /\.pdf$/i.test(d.file_name);

export default function Documenten() {
  const { canEdit, canView, role, access } = useAuth();
  const mag = canEdit('documenten');
  const alleenTekeningen = role === 'tekenaar';
  const zietWagenpark = canView('wagenpark');
  const soorten = alleenTekeningen ? ['technische_tekening'] : Object.keys(DOC_KIND);
  const [params, setParams] = useSearchParams();
  const project = params.get('project') || '';
  const voertuig = params.get('voertuig') || '';
  const [kind, setKind] = useState('');
  const [q, setQ] = useState('');
  const [rows, setRows] = useState([]);
  const [projects, setProjects] = useState([]);
  const [customers, setCustomers] = useState({});
  const [vehicles, setVehicles] = useState([]);
  const [people, setPeople] = useState({});
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState(null);
  const [upload, setUpload] = useState(false);
  const [edit, setEdit] = useState(null);
  const [preview, setPreview] = useState(null);
  const [weg, setWeg] = useState(null);

  useEffect(() => {
    (async () => {
      const [p, c, v, pe] = await Promise.all([
        supabase.from('projects').select('id, code, name, customer_id, status').order('code'),
        supabase.from('customers').select('id, name'),
        zietWagenpark ? supabase.from('vehicles').select('id, plate, make_model').order('plate') : Promise.resolve({ data: [] }),
        supabase.from('profiles').select('id, full_name, email'),
      ]);
      setProjects(p.data ?? []);
      setCustomers(Object.fromEntries((c.data ?? []).map((x) => [x.id, x.name])));
      setVehicles(v.data ?? []);
      setPeople(Object.fromEntries((pe.data ?? []).map((x) => [x.id, x.full_name || x.email])));
    })();
  }, [zietWagenpark]);

  const load = useCallback(async () => {
    setLoading(true);
    let qr = supabase.from('documents').select('*').order('created_at', { ascending: false });
    if (kind) qr = qr.eq('kind', kind);
    if (project) qr = qr.eq('project_id', project);
    if (voertuig) qr = qr.eq('vehicle_id', voertuig);
    const { data, error } = await qr.limit(1000);
    if (error) setMsg({ kind: 'err', text: 'Documenten konden niet worden geladen.' });
    setRows(data ?? []);
    setLoading(false);
  }, [kind, project, voertuig]);

  useEffect(() => { load(); }, [load]);

  const projById = useMemo(() => Object.fromEntries(projects.map((p) => [p.id, p])), [projects]);
  const vehById = useMemo(() => Object.fromEntries(vehicles.map((v) => [v.id, v])), [vehicles]);

  const visible = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return rows;
    return rows.filter((d) => {
      const p = projById[d.project_id];
      return [d.title, d.file_name, d.document_number, d.notes, p?.code, p?.name, customers[p?.customer_id], vehById[d.vehicle_id]?.plate]
        .some((v) => (v || '').toLowerCase().includes(s));
    });
  }, [rows, q, projById, customers, vehById]);

  async function openUrl(d, download = false) {
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(d.storage_path, 600, download ? { download: d.file_name } : undefined);
    if (error) { setMsg({ kind: 'err', text: 'Het bestand kon niet worden geopend.' }); return null; }
    return data.signedUrl;
  }

  async function bekijken(d) {
    const url = await openUrl(d);
    if (!url) return;
    if (isImage(d) || isPdf(d)) setPreview({ doc: d, url });
    else window.open(url, '_blank', 'noopener');
  }

  async function downloaden(d) {
    const url = await openUrl(d, true);
    if (url) window.location.href = url;
  }

  async function remove(d) {
    setWeg(null);
    const { error } = await supabase.from('documents').delete().eq('id', d.id);
    if (error) { setMsg({ kind: 'err', text: dbError(error) }); return; }
    await supabase.storage.from(BUCKET).remove([d.storage_path]);
    setMsg({ kind: 'ok', text: `"${d.title}" is verwijderd.` });
    load();
  }

  const magVerwijderen = (d) => role === 'directeur' || (mag && d.uploaded_by === access?.user_id);
  const filterProject = projById[project];
  const filterVoertuig = vehById[voertuig];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{alleenTekeningen ? 'Technische tekeningen' : 'Documenten'}</h1>
          <p className="sub"></p>
        </div>
        {mag && <button className="btn" onClick={() => setUpload(true)}><Upload size={16} /> Uploaden</button>}
      </div>

      <div className="toolbar">
        <label className="search">
          <Search size={16} aria-hidden="true" />
          <input type="search" placeholder="Zoek op naam, nummer, project of klant" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Zoek document" />
        </label>
        {!alleenTekeningen && (
          <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Soort">
            <option value="">Alle soorten</option>
            {soorten.map((k) => <option key={k} value={k}>{DOC_KIND[k]}</option>)}
          </select>
        )}
        <select value={project} onChange={(e) => setParams(e.target.value ? { project: e.target.value } : {})} aria-label="Project">
          <option value="">Alle projecten</option>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}
        </select>
      </div>

      {filterVoertuig && (
        <p className="note-box">Alleen documenten van voertuig {filterVoertuig.plate}. <button className="btn secondary small" onClick={() => setParams({})}>Toon alles</button></p>
      )}
      {filterProject && <p className="small muted">Klant: {customers[filterProject.customer_id] ?? '—'}</p>}

      <Message msg={msg} />

      {loading ? <p className="muted">Laden…</p> : visible.length === 0 ? (
        <div className="card empty-state">
          <FolderOpen size={28} aria-hidden="true" />
          <p>{rows.length === 0 ? 'Hier staan nog geen documenten.' : 'Niets gevonden met deze zoekopdracht.'}</p>
        
        </div>
      ) : (
        <div className="doc-list">
          {visible.map((d) => {
            const p = projById[d.project_id];
            const Icon = isImage(d) ? FileImage : FileText;
            return (
              <div key={d.id} className="card doc-item">
                <button className="doc-main" onClick={() => bekijken(d)} title="Bekijken">
                  <span className="doc-icon"><Icon size={20} aria-hidden="true" /></span>
                  <span className="doc-txt">
                    <strong>{d.title}</strong>
                    <span className="small muted">
                      {[d.document_number && `nr. ${d.document_number}`, p && `${p.code} · ${p.name}`, vehById[d.vehicle_id]?.plate, fileSize(d.size_bytes), fmtDate(d.created_at), people[d.uploaded_by]]
                        .filter(Boolean).join(' · ')}
                    </span>
                  </span>
                </button>
                <div className="doc-actions">
                  <Badge tone={d.kind === 'technische_tekening' ? 'blue' : 'grey'}>{DOC_KIND[d.kind]}</Badge>
                  <button className="icon-btn" onClick={() => bekijken(d)} aria-label="Bekijken" title="Bekijken"><Eye size={16} /></button>
                  <button className="icon-btn" onClick={() => downloaden(d)} aria-label="Downloaden" title="Downloaden"><Download size={16} /></button>
                  {mag && <button className="icon-btn" onClick={() => setEdit(d)} aria-label="Gegevens wijzigen" title="Gegevens wijzigen"><Pencil size={15} /></button>}
                  {magVerwijderen(d) && (weg === d.id ? (
                    <span className="actions"><button className="btn danger small" onClick={() => remove(d)}>Verwijderen</button><button className="btn secondary small" onClick={() => setWeg(null)}>Nee</button></span>
                  ) : (
                    <button className="icon-btn" onClick={() => setWeg(d.id)} aria-label="Verwijderen" title="Verwijderen"><Trash2 size={15} /></button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {upload && (
        <UploadModal
          soorten={soorten}
          projects={projects}
          vehicles={vehicles}
          defaults={{ project_id: project, vehicle_id: voertuig, kind: voertuig ? 'keuringsrapport' : soorten[0] }}
          onClose={() => setUpload(false)}
          onDone={(n) => { setUpload(false); setMsg({ kind: 'ok', text: `${n} ${n === 1 ? 'bestand' : 'bestanden'} opgeslagen.` }); load(); }}
        />
      )}
      {edit && (
        <EditModal doc={edit} projects={projects} vehicles={vehicles} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); }} />
      )}
      {preview && (
        <Modal title={preview.doc.title} onClose={() => setPreview(null)} wide>
          <div className="doc-preview">
            {isImage(preview.doc)
              ? <img src={preview.url} alt={preview.doc.title} />
              : <iframe src={preview.url} title={preview.doc.title} />}
          </div>
          <div className="actions modal-actions">
            <a className="btn" href={preview.url} target="_blank" rel="noopener noreferrer"><Eye size={15} /> Openen in nieuw tabblad</a>
            <button className="btn secondary" onClick={() => downloaden(preview.doc)}><Download size={15} /> Downloaden</button>
          </div>
        </Modal>
      )}
    </>
  );
}

function ProjectVoertuigVelden({ form, set, projects, vehicles }) {
  return (
    <>
      <div className="field">
        <label htmlFor="d-proj">Project</label>
        <select id="d-proj" value={form.project_id} onChange={set('project_id')}>
          <option value="">Geen project</option>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}
        </select>
      </div>
      {vehicles.length > 0 && (
        <div className="field">
          <label htmlFor="d-veh">Voertuig</label>
          <select id="d-veh" value={form.vehicle_id} onChange={set('vehicle_id')}>
            <option value="">Geen voertuig</option>
            {vehicles.map((v) => <option key={v.id} value={v.id}>{v.plate}{v.make_model ? ` · ${v.make_model}` : ''}</option>)}
          </select>
        </div>
      )}
    </>
  );
}

function UploadModal({ soorten, projects, vehicles, defaults, onClose, onDone }) {
  const [files, setFiles] = useState([]);
  const [form, setForm] = useState({ kind: defaults.kind, project_id: defaults.project_id, vehicle_id: defaults.vehicle_id, title: '', document_number: '', notes: '' });
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [msg, setMsg] = useState(null);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  function kies(e) {
    const list = [...e.target.files];
    const teGroot = list.filter((f) => f.size > 50 * 1024 * 1024);
    if (teGroot.length) { setMsg({ kind: 'err', text: `Te groot (max. 50 MB): ${teGroot.map((f) => f.name).join(', ')}` }); }
    else setMsg(null);
    const ok = list.filter((f) => f.size <= 50 * 1024 * 1024);
    setFiles(ok);
    if (ok.length === 1 && !form.title) setForm((f) => ({ ...f, title: zonderExtensie(ok[0].name) }));
  }

  async function save(e) {
    e.preventDefault();
    if (files.length === 0) { setMsg({ kind: 'err', text: 'Kies eerst een of meer bestanden.' }); return; }
    setBusy(true); setMsg(null);
    let gelukt = 0;
    const fouten = [];
    for (const [i, file] of files.entries()) {
      setProgress(`Bezig met ${i + 1} van ${files.length}: ${file.name}`);
      const path = `${form.kind}/${window.crypto.randomUUID()}/${veiligeNaam(file.name)}`;
      const up = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type || 'application/octet-stream' });
      if (up.error) { fouten.push(`${file.name}: uploaden mislukt`); continue; }
      const { error } = await supabase.from('documents').insert({
        kind: form.kind,
        title: files.length === 1 && form.title.trim() ? form.title.trim() : zonderExtensie(file.name),
        file_name: file.name,
        storage_path: path,
        size_bytes: file.size,
        mime_type: file.type || '',
        document_number: form.document_number.trim(),
        project_id: form.project_id || null,
        vehicle_id: form.vehicle_id || null,
        notes: form.notes.trim(),
      });
      if (error) {
        await supabase.storage.from(BUCKET).remove([path]);
        fouten.push(`${file.name}: ${dbError(error)}`);
        continue;
      }
      gelukt += 1;
    }
    setBusy(false); setProgress('');
    if (fouten.length) { setMsg({ kind: 'err', text: `${gelukt} opgeslagen. Niet gelukt: ${fouten.join('; ')}` }); return; }
    onDone(gelukt);
  }

  return (
    <Modal title="Documenten uploaden" onClose={busy ? () => {} : onClose} wide>
      <form onSubmit={save}>
        <div className="form-grid">
          <div className="field full">
            <label htmlFor="d-file">Bestand(en) *</label>
            <input id="d-file" type="file" multiple onChange={kies} />
            <span className="small muted">PDF, foto's, tekeningen (DWG/DXF) en andere bestanden tot 50 MB. Op de iPhone kunt u ook direct een foto maken.</span>
          </div>
          <div className="field">
            <label htmlFor="d-kind">Soort</label>
            <select id="d-kind" value={form.kind} onChange={set('kind')} disabled={soorten.length === 1}>
              {soorten.map((k) => <option key={k} value={k}>{DOC_KIND[k]}</option>)}
            </select>
          </div>
          <div className="field"><label htmlFor="d-nr">Nummer (optioneel)</label><input id="d-nr" value={form.document_number} onChange={set('document_number')} placeholder="Bijv. tekeningnummer of ordernummer" /></div>
          {files.length <= 1 && (
            <div className="field full"><label htmlFor="d-title">Titel</label><input id="d-title" value={form.title} onChange={set('title')} placeholder="Wordt de bestandsnaam als u niets invult" /></div>
          )}
          <ProjectVoertuigVelden form={form} set={set} projects={projects} vehicles={vehicles} />
          <div className="field full"><label htmlFor="d-notes">Notitie</label><input id="d-notes" value={form.notes} onChange={set('notes')} /></div>
        </div>
        {files.length > 1 && <p className="small muted">{files.length} bestanden gekozen; elk bestand krijgt zijn eigen naam als titel.</p>}
        {progress && <p className="small">{progress}</p>}
        <Message msg={msg} />
        <div className="actions modal-actions">
          <button className="btn" disabled={busy}><Upload size={15} /> {busy ? 'Uploaden…' : 'Uploaden'}</button>
          <button type="button" className="btn secondary" onClick={onClose} disabled={busy}>Annuleren</button>
        </div>
      </form>
    </Modal>
  );
}

function EditModal({ doc, projects, vehicles, onClose, onSaved }) {
  const [form, setForm] = useState({
    title: doc.title, document_number: doc.document_number, notes: doc.notes,
    project_id: doc.project_id ?? '', vehicle_id: doc.vehicle_id ?? '',
  });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase.from('documents').update({
      title: form.title.trim(), document_number: form.document_number.trim(), notes: form.notes.trim(),
      project_id: form.project_id || null, vehicle_id: form.vehicle_id || null,
    }).eq('id', doc.id);
    setBusy(false);
    if (error) { setMsg({ kind: 'err', text: dbError(error) }); return; }
    onSaved();
  }

  return (
    <Modal title="Documentgegevens" onClose={onClose}>
      <form onSubmit={save}>
        <div className="form-grid">
          <div className="field full"><label htmlFor="e-title">Titel *</label><input id="e-title" required value={form.title} onChange={set('title')} /></div>
          <div className="field"><label htmlFor="e-kind">Soort</label><input id="e-kind" value={DOC_KIND[doc.kind]} disabled /></div>
          <div className="field"><label htmlFor="e-nr">Nummer</label><input id="e-nr" value={form.document_number} onChange={set('document_number')} /></div>
          <ProjectVoertuigVelden form={form} set={set} projects={projects} vehicles={vehicles} />
          <div className="field full"><label htmlFor="e-notes">Notitie</label><input id="e-notes" value={form.notes} onChange={set('notes')} /></div>
        </div>
        <p className="small muted">Bestand: {doc.file_name} ({fileSize(doc.size_bytes)})</p>
        <Message msg={msg} />
        <div className="actions modal-actions">
          <button className="btn" disabled={busy}>{busy ? 'Opslaan…' : 'Opslaan'}</button>
          <button type="button" className="btn secondary" onClick={onClose}>Annuleren</button>
        </div>
      </form>
    </Modal>
  );
}