import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import { compact, LineChart } from './Chart';

function useLoad<T>(path: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(() => {
    if (!path) return;
    api<T>(path).then(setData).catch((e) => setError(e.message));
  }, [path]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(reload, [reload, ...deps]);
  return { data, error, reload };
}

const km = (m: number) => `${(m / 1000).toFixed(1)} km`;
const date = (s: string | null) => (s ? new Date(s).toLocaleString() : '–');

async function act(fn: () => Promise<unknown>, after?: () => void) {
  try {
    await fn();
    after?.();
  } catch (e: any) {
    alert(e.message);
  }
}

// ───────────────────────── Overview ─────────────────────────
export function Overview() {
  const { data: o } = useLoad<any>('/admin/overview');
  const [days, setDays] = useState(30);
  const { data: a } = useLoad<any[]>(`/admin/analytics?days=${days}`);
  const series = (k: string) => (a ?? []).map((r) => ({ x: r.day.slice(0, 10), y: Number(r[k]) }));
  const tiles: [string, string, string?][] = o ? [
    ['Players', compact(o.users)], ['New (7d)', compact(o.new_users_7d)], ['Daily active', compact(o.dau)], ['Monthly active', compact(o.mau)],
    ['Groups', compact(o.groups)], ['Cells claimed', compact(o.cells_claimed)], ['Verified distance', km(o.total_distance_m)],
    ['Pending reviews', compact(o.pending_reviews), o.pending_reviews ? 'status-warning' : undefined],
    ['Rejected (7d)', compact(o.rejected_7d)], ['Open reports', compact(o.open_reports), o.open_reports ? 'status-warning' : undefined], ['Banned', compact(o.banned)],
  ] : [];
  return (
    <>
      <h1>Platform overview</h1>
      <div className="grid">
        {tiles.map(([l, v, cls]) => <div key={l} className="card tile"><div className="label">{l}</div><div className={`value ${cls ?? ''}`}>{v}</div></div>)}
      </div>
      <div className="toolbar" style={{ marginTop: 24 }}>
        <span className="muted">Range</span>
        {[7, 30, 90].map((d) => <button key={d} className={`btn ${days === d ? 'solid' : ''}`} onClick={() => setDays(d)}>{d} days</button>)}
      </div>
      <div className="charts">
        <LineChart title="Active players" data={series('active_users')} />
        <LineChart title="Verified sessions" data={series('sessions')} />
        <LineChart title="Distance walked" data={series('distance_m')} format={km} />
        <LineChart title="New territory cells" data={series('new_cells')} />
        <LineChart title="Sign-ups" data={series('signups')} />
        <LineChart title="Suspicious sessions" data={series('suspicious')} />
      </div>
    </>
  );
}

// ───────────────────────── Cities ─────────────────────────
export function Cities() {
  const { data } = useLoad<any[]>('/admin/cities/stats');
  return (
    <>
      <h1>City statistics</h1>
      <div className="card"><table>
        <thead><tr><th>City</th><th>Country</th><th>Players</th><th>Groups</th><th>Cells</th><th>Distance (30d)</th></tr></thead>
        <tbody>{data?.map((c) => <tr key={c.id}><td>{c.name}</td><td>{c.country}</td><td>{c.users}</td><td>{c.groups}</td><td>{compact(c.cells)}</td><td>{km(c.distance_30d_m)}</td></tr>)}</tbody>
      </table></div>
    </>
  );
}

// ───────────────────────── Users ─────────────────────────
export function Users() {
  const [q, setQ] = useState('');
  const [banned, setBanned] = useState('');
  const qs = new URLSearchParams({ limit: '100', ...(q ? { q } : {}), ...(banned ? { banned } : {}) });
  const { data, reload } = useLoad<any[]>(`/admin/users?${qs}`);
  return (
    <>
      <h1>Users</h1>
      <div className="toolbar">
        <input placeholder="Search username, email, phone" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 280 }} />
        <select value={banned} onChange={(e) => setBanned(e.target.value)}>
          <option value="">All</option><option value="false">Active</option><option value="true">Banned</option>
        </select>
      </div>
      <div className="card"><table>
        <thead><tr><th>Player</th><th>Contact</th><th>Level</th><th>Cells</th><th>Distance</th><th>Flags</th><th>Joined</th><th /></tr></thead>
        <tbody>{data?.map((u) => (
          <tr key={u.id}>
            <td><b>{u.username}</b><div className="muted">{u.empire_name}</div>{u.role === 'admin' && <span className="pill">admin</span>}</td>
            <td className="muted">{u.email ?? u.phone ?? 'Google'}</td>
            <td>{u.level}</td><td>{u.cells_owned}</td><td>{km(u.total_distance_m)}</td>
            <td>{u.suspicious_sessions > 0 && <span className="status-warning">{u.suspicious_sessions} suspicious </span>}{u.reports > 0 && <span className="status-critical">{u.reports} reports</span>}</td>
            <td className="muted">{new Date(u.created_at).toLocaleDateString()}</td>
            <td><div className="row">
              {u.banned_at ? (
                <button className="btn good" onClick={() => act(() => api(`/admin/users/${u.id}`, 'PATCH', { ban: false }), reload)}>Unban</button>
              ) : (
                <button className="btn danger" onClick={() => {
                  const reason = prompt(`Ban ${u.username}? Reason:`);
                  if (reason != null) act(() => api(`/admin/users/${u.id}`, 'PATCH', { ban: true, banReason: reason }), reload);
                }}>Ban</button>
              )}
              <button className="btn danger" disabled={!u.cells_owned} onClick={() => confirm(`Remove all ${u.cells_owned} territory cells from ${u.username}?`) &&
                act(() => api(`/admin/users/${u.id}`, 'PATCH', { wipeTerritory: true }), reload)}>Wipe land</button>
            </div></td>
          </tr>
        ))}</tbody>
      </table></div>
    </>
  );
}

// ───────────────────────── Groups ─────────────────────────
export function Groups() {
  const [q, setQ] = useState('');
  const { data, reload } = useLoad<any[]>(`/admin/groups?limit=100${q ? `&q=${encodeURIComponent(q)}` : ''}`);
  return (
    <>
      <h1>Groups</h1>
      <div className="toolbar"><input placeholder="Search groups" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      <div className="card"><table>
        <thead><tr><th>Group</th><th>Leader</th><th>Members</th><th>Cells</th><th>Distance</th><th>Visibility</th><th /></tr></thead>
        <tbody>{data?.map((g) => (
          <tr key={g.id}>
            <td><span style={{ color: g.color }}>■</span> <b>{g.name}</b><div className="muted">{g.description}</div></td>
            <td>{g.leader}</td><td>{g.members}/{g.max_members}</td><td>{g.cells_owned}</td><td>{km(g.total_distance_m)}</td>
            <td>{g.is_public ? 'Public' : 'Invite only'}</td>
            <td><button className="btn danger" onClick={() => confirm(`Delete group ${g.name}? Members keep their own territory.`) && act(() => api(`/admin/groups/${g.id}`, 'DELETE'), reload)}>Delete</button></td>
          </tr>
        ))}</tbody>
      </table></div>
    </>
  );
}

// ───────────────────────── Suspicious GPS ─────────────────────────
function RouteSketch({ route }: { route: { coordinates: [number, number][] } | null }) {
  if (!route?.coordinates?.length) return <span className="muted">no route</span>;
  const xs = route.coordinates.map((c) => c[0]);
  const ys = route.coordinates.map((c) => c[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const s = Math.max(x1 - x0, y1 - y0) || 1e-6;
  const pts = route.coordinates.map(([x, y]) => `${(5 + ((x - x0) / s) * 90).toFixed(1)},${(95 - ((y - y0) / s) * 90).toFixed(1)}`).join(' ');
  return <svg viewBox="0 0 100 100" width={90} height={90} style={{ background: 'var(--bg)', borderRadius: 8 }}><polyline points={pts} fill="none" stroke="var(--series-1)" strokeWidth={2} /></svg>;
}

export function Suspicious() {
  const [status, setStatus] = useState('flagged');
  const { data, reload } = useLoad<any[]>(`/admin/sessions/suspicious?status=${status}&limit=100`);
  const { data: suspects } = useLoad<any[]>('/admin/suspects');
  const review = (id: string, decision: 'approve' | 'reject') => {
    const note = prompt(decision === 'approve' ? 'Note (optional)' : 'Reason shown to player') ?? undefined;
    act(() => api(`/admin/sessions/${id}/review`, 'POST', { decision, note: note || undefined }), reload);
  };
  return (
    <>
      <h1>Suspicious GPS activity</h1>
      <p className="muted">Flagged sessions have fitness credited but territory held. Rejected sessions earned nothing. Approving applies territory and rewards.</p>
      <div className="toolbar">
        {['flagged', 'rejected', 'all'].map((s) => <button key={s} className={`btn ${status === s ? 'solid' : ''}`} onClick={() => setStatus(s)}>{s}</button>)}
      </div>
      <div className="card"><table>
        <thead><tr><th>Route</th><th>Player</th><th>When</th><th>Distance</th><th>Speed</th><th>Steps</th><th>Score</th><th>Flags</th><th /></tr></thead>
        <tbody>{data?.map((s) => (
          <tr key={s.id}>
            <td><RouteSketch route={s.route} /></td>
            <td><b>{s.username}</b><div className="muted">{s.activity_type}</div></td>
            <td className="muted">{date(s.ended_at)}</td>
            <td>{km(s.distance_m)}{s.discarded_m > 0 && <div className="muted">−{km(s.discarded_m)} discarded</div>}</td>
            <td>{(s.avg_speed_mps * 3.6).toFixed(1)} km/h</td>
            <td>{s.steps}</td>
            <td className={s.fraud_score >= 60 ? 'status-critical' : 'status-warning'}>{s.fraud_score}</td>
            <td>{s.flags.map((f: string) => <div key={f}><span className="pill">{f}</span></div>)}</td>
            <td>{s.reviewed_at ? <span className="muted">Reviewed {s.review_note ?? ''}</span> : (
              <div className="row">
                <button className="btn good" onClick={() => review(s.id, 'approve')}>Approve</button>
                <button className="btn danger" onClick={() => review(s.id, 'reject')}>Reject</button>
              </div>
            )}</td>
          </tr>
        ))}</tbody>
      </table>{data?.length === 0 && <p className="muted">Nothing to review.</p>}</div>
      <h2 style={{ marginTop: 24 }}>Repeat suspects (30 days)</h2>
      <div className="card"><table>
        <thead><tr><th>Player</th><th>Suspicious sessions</th><th>Max score</th><th>Flags</th><th>Status</th></tr></thead>
        <tbody>{suspects?.map((u) => <tr key={u.id}><td>{u.username}</td><td>{u.suspicious}</td><td>{u.max_score}</td><td>{u.flags.join(', ')}</td><td>{u.banned_at ? 'Banned' : 'Active'}</td></tr>)}</tbody>
      </table></div>
    </>
  );
}

// ───────────────────────── Reports & complaints ─────────────────────────
export function Reports() {
  const [status, setStatus] = useState('open');
  const [kind, setKind] = useState('');
  const { data, reload } = useLoad<any[]>(`/admin/reports?limit=100&status=${status}${kind ? `&kind=${kind}` : ''}`);
  const update = (id: string, s: string, hidePost = false) => {
    const resolution = s === 'resolved' || s === 'dismissed' ? prompt('Resolution message to the reporter') ?? undefined : undefined;
    act(() => api(`/admin/reports/${id}`, 'PATCH', { status: s, resolution: resolution || undefined, hidePost }), reload);
  };
  return (
    <>
      <h1>Reports & complaints</h1>
      <div className="toolbar">
        {['open', 'in_review', 'resolved', 'dismissed'].map((s) => <button key={s} className={`btn ${status === s ? 'solid' : ''}`} onClick={() => setStatus(s)}>{s.replace('_', ' ')}</button>)}
        <select value={kind} onChange={(e) => setKind(e.target.value)}><option value="">Reports & complaints</option><option value="report">Reports</option><option value="complaint">Complaints</option></select>
      </div>
      <div className="card"><table>
        <thead><tr><th>Type</th><th>From</th><th>About</th><th>Reason</th><th>Details</th><th>When</th><th /></tr></thead>
        <tbody>{data?.map((r) => (
          <tr key={r.id}>
            <td><span className="pill">{r.kind}</span></td>
            <td>{r.reporter ?? '–'}</td>
            <td>{r.target_username ? `Player ${r.target_username}` : r.target_group_name ? `Group ${r.target_group_name}` : r.target_post_body ? `Post: “${r.target_post_body.slice(0, 60)}”` : '–'}</td>
            <td>{r.reason}</td>
            <td className="muted" style={{ maxWidth: 280 }}>{r.details}{r.resolution && <div>→ {r.resolution}</div>}</td>
            <td className="muted">{date(r.created_at)}</td>
            <td><div className="row">
              {r.status === 'open' && <button className="btn" onClick={() => update(r.id, 'in_review')}>Take</button>}
              {r.target_post_id && <button className="btn danger" onClick={() => update(r.id, 'resolved', true)}>Hide post</button>}
              {!['resolved', 'dismissed'].includes(r.status) && <>
                <button className="btn good" onClick={() => update(r.id, 'resolved')}>Resolve</button>
                <button className="btn" onClick={() => update(r.id, 'dismissed')}>Dismiss</button>
              </>}
            </div></td>
          </tr>
        ))}</tbody>
      </table>{data?.length === 0 && <p className="muted">Inbox zero.</p>}</div>
    </>
  );
}

// ───────────────────────── Challenges & battles ─────────────────────────
const METRICS = ['distance_m', 'new_cells', 'foreign_cells_visited', 'sessions', 'streak_days', 'group_distance_m', 'landmarks'];
const blank = { title: '', description: '', period: 'daily', scope: 'user', metric: 'distance_m', target: 1000, rewardXp: 100, rewardCoins: 10, active: true };

export function Challenges() {
  const { data, reload } = useLoad<any[]>('/admin/challenges');
  const { data: cities } = useLoad<any[]>('/cities');
  const [form, setForm] = useState<any>(blank);
  const [editing, setEditing] = useState<string | null>(null);
  const [battle, setBattle] = useState({ title: '', cityId: '', metric: 'new_cells', startsAt: '', endsAt: '', rewardXp: 2000 });
  const f = (k: string) => (e: any) => setForm({ ...form, [k]: e.target.type === 'number' ? Number(e.target.value) : e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  const save = () => act(() => api(editing ? `/admin/challenges/${editing}` : '/admin/challenges', editing ? 'PUT' : 'POST', form), () => { setForm(blank); setEditing(null); reload(); });

  return (
    <>
      <h1>Challenges & rewards</h1>
      <div className="card">
        <h2>{editing ? 'Edit challenge' : 'New challenge'}</h2>
        <div className="form">
          <label>Title<input value={form.title} onChange={f('title')} /></label>
          <label>Description<input value={form.description} onChange={f('description')} /></label>
          <label>Period<select value={form.period} onChange={f('period')}><option>daily</option><option>weekly</option><option>special</option></select></label>
          <label>Scope<select value={form.scope} onChange={f('scope')}><option>user</option><option>group</option></select></label>
          <label>Metric<select value={form.metric} onChange={f('metric')}>{METRICS.map((m) => <option key={m}>{m}</option>)}</select></label>
          <label>Target<input type="number" value={form.target} onChange={f('target')} /></label>
          <label>XP reward<input type="number" value={form.rewardXp} onChange={f('rewardXp')} /></label>
          <label>Coin reward<input type="number" value={form.rewardCoins} onChange={f('rewardCoins')} /></label>
          <label className="row"><input type="checkbox" checked={form.active} onChange={f('active')} /> Active</label>
          <div className="row"><button className="btn solid" onClick={save}>{editing ? 'Save' : 'Create'}</button>{editing && <button className="btn" onClick={() => { setEditing(null); setForm(blank); }}>Cancel</button>}</div>
        </div>
      </div>
      <div className="card" style={{ marginTop: 14 }}><table>
        <thead><tr><th>Challenge</th><th>Period</th><th>Scope</th><th>Goal</th><th>Reward</th><th>Active</th><th /></tr></thead>
        <tbody>{data?.map((c) => (
          <tr key={c.id}>
            <td><b>{c.title}</b><div className="muted">{c.description}</div></td><td>{c.period}</td><td>{c.scope}</td>
            <td>{c.target} {c.metric}</td><td>{c.reward_xp} XP · {c.reward_coins} coins{c.reward_badge ? ` · ${c.reward_badge}` : ''}</td>
            <td>{c.active ? <span className="status-good">● on</span> : <span className="muted">off</span>}</td>
            <td><div className="row">
              <button className="btn" onClick={() => { setEditing(c.id); setForm({ title: c.title, description: c.description, period: c.period, scope: c.scope, metric: c.metric, target: c.target, rewardXp: c.reward_xp, rewardCoins: c.reward_coins, rewardBadge: c.reward_badge, active: c.active }); }}>Edit</button>
              <button className="btn danger" onClick={() => confirm('Delete challenge?') && act(() => api(`/admin/challenges/${c.id}`, 'DELETE'), reload)}>Delete</button>
            </div></td>
          </tr>
        ))}</tbody>
      </table></div>

      <div className="card" style={{ marginTop: 24 }}>
        <h2>City conquest competition</h2>
        <p className="muted">All groups in the city compete; the group with the most new territory (or distance) in the window wins.</p>
        <div className="form">
          <label>Title<input value={battle.title} onChange={(e) => setBattle({ ...battle, title: e.target.value })} /></label>
          <label>City<select value={battle.cityId} onChange={(e) => setBattle({ ...battle, cityId: e.target.value })}><option value="">Choose…</option>{cities?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label>Metric<select value={battle.metric} onChange={(e) => setBattle({ ...battle, metric: e.target.value })}><option value="new_cells">New territory</option><option value="distance_m">Distance</option></select></label>
          <label>Starts<input type="datetime-local" value={battle.startsAt} onChange={(e) => setBattle({ ...battle, startsAt: e.target.value })} /></label>
          <label>Ends<input type="datetime-local" value={battle.endsAt} onChange={(e) => setBattle({ ...battle, endsAt: e.target.value })} /></label>
          <label>XP prize<input type="number" value={battle.rewardXp} onChange={(e) => setBattle({ ...battle, rewardXp: Number(e.target.value) })} /></label>
          <button className="btn solid" onClick={() => act(() => api('/admin/battles', 'POST', {
            ...battle, startsAt: new Date(battle.startsAt).toISOString(), endsAt: new Date(battle.endsAt).toISOString(),
          }), () => alert('Competition scheduled'))}>Schedule</button>
        </div>
      </div>
    </>
  );
}

// ───────────────────────── Territory rules, zones, landmarks ─────────────────────────
export function Territory() {
  const { data: rules, reload: reloadRules } = useLoad<any[]>('/admin/rules');
  const { data: zones, reload: reloadZones } = useLoad<any[]>('/admin/restricted-zones');
  const { data: landmarks, reload: reloadLm } = useLoad<any[]>('/admin/landmarks');
  const [edits, setEdits] = useState<Record<string, number>>({});
  const [zone, setZone] = useState({ name: '', reason: 'private', geojson: '' });
  const [lm, setLm] = useState({ name: '', description: '', lat: '', lng: '', radiusM: 60, bonusXp: 250 });

  return (
    <>
      <h1>Territory rules</h1>
      <div className="card"><table>
        <thead><tr><th>Rule</th><th>Value</th><th>Meaning</th></tr></thead>
        <tbody>{rules?.map((r) => (
          <tr key={r.key}><td><b>{r.key}</b></td>
            <td><input type="number" style={{ width: 110 }} value={edits[r.key] ?? r.value} onChange={(e) => setEdits({ ...edits, [r.key]: Number(e.target.value) })} /></td>
            <td className="muted">{r.description}</td></tr>
        ))}</tbody>
      </table>
        <button className="btn solid" style={{ marginTop: 10 }} disabled={!Object.keys(edits).length} onClick={() => act(() => api('/admin/rules', 'PUT', edits), () => { setEdits({}); reloadRules(); })}>Save rules</button>
      </div>

      <h2 style={{ marginTop: 24 }}>Restricted zones (no claiming)</h2>
      <div className="card">
        <p className="muted">Paste a GeoJSON Polygon/MultiPolygon geometry (e.g. drawn on geojson.io). Existing territory inside the zone is released.</p>
        <div className="form">
          <label>Name<input value={zone.name} onChange={(e) => setZone({ ...zone, name: e.target.value })} /></label>
          <label>Reason<select value={zone.reason} onChange={(e) => setZone({ ...zone, reason: e.target.value })}>
            {['private', 'military', 'school', 'hospital', 'railway', 'airport', 'hazard', 'other'].map((r) => <option key={r}>{r}</option>)}
          </select></label>
        </div>
        <textarea placeholder='{"type":"Polygon","coordinates":[[[73.85,18.52],[73.86,18.52],[73.86,18.53],[73.85,18.52]]]}' value={zone.geojson} onChange={(e) => setZone({ ...zone, geojson: e.target.value })} />
        <button className="btn solid" onClick={() => act(async () => {
          const parsed = JSON.parse(zone.geojson);
          const geometry = parsed.type === 'Feature' ? parsed.geometry : parsed;
          const r = await api('/admin/restricted-zones', 'POST', { name: zone.name, reason: zone.reason, geometry });
          alert(`Zone created; ${r.releasedCells} cells released`);
        }, () => { setZone({ name: '', reason: 'private', geojson: '' }); reloadZones(); })}>Add zone</button>
        <table style={{ marginTop: 12 }}><tbody>{zones?.map((z) => (
          <tr key={z.id}><td>{z.name}</td><td><span className="pill">{z.reason}</span></td><td className="muted">{date(z.created_at)}</td>
            <td><button className="btn danger" onClick={() => confirm('Remove zone?') && act(() => api(`/admin/restricted-zones/${z.id}`, 'DELETE'), reloadZones)}>Remove</button></td></tr>
        ))}</tbody></table>
      </div>

      <h2 style={{ marginTop: 24 }}>Landmarks</h2>
      <div className="card">
        <p className="muted">Public landmarks give bonus XP when a verified route passes within the radius. Only add publicly accessible places.</p>
        <div className="form">
          <label>Name<input value={lm.name} onChange={(e) => setLm({ ...lm, name: e.target.value })} /></label>
          <label>Description<input value={lm.description} onChange={(e) => setLm({ ...lm, description: e.target.value })} /></label>
          <label>Latitude<input value={lm.lat} onChange={(e) => setLm({ ...lm, lat: e.target.value })} /></label>
          <label>Longitude<input value={lm.lng} onChange={(e) => setLm({ ...lm, lng: e.target.value })} /></label>
          <label>Radius (m)<input type="number" value={lm.radiusM} onChange={(e) => setLm({ ...lm, radiusM: Number(e.target.value) })} /></label>
          <label>Bonus XP<input type="number" value={lm.bonusXp} onChange={(e) => setLm({ ...lm, bonusXp: Number(e.target.value) })} /></label>
          <button className="btn solid" onClick={() => act(() => api('/admin/landmarks', 'POST', { ...lm, lat: Number(lm.lat), lng: Number(lm.lng), description: lm.description || undefined }), () => { setLm({ ...lm, name: '', description: '', lat: '', lng: '' }); reloadLm(); })}>Add landmark</button>
        </div>
        <table style={{ marginTop: 12 }}><thead><tr><th>Landmark</th><th>Location</th><th>Radius</th><th>Bonus</th><th>Visits</th><th /></tr></thead>
          <tbody>{landmarks?.map((l) => (
            <tr key={l.id}><td><b>{l.name}</b><div className="muted">{l.description}</div></td><td className="muted">{l.lat.toFixed(4)}, {l.lng.toFixed(4)}</td><td>{l.radius_m} m</td><td>{l.bonus_xp} XP</td><td>{l.visits}</td>
              <td><button className="btn" onClick={() => act(() => api(`/admin/landmarks/${l.id}`, 'PATCH', { active: !l.active }), reloadLm)}>{l.active ? 'Disable' : 'Enable'}</button></td></tr>
          ))}</tbody></table>
      </div>
    </>
  );
}

// ───────────────────────── Audit ─────────────────────────
export function Audit() {
  const { data } = useLoad<any[]>('/admin/audit?limit=100');
  return (
    <>
      <h1>Audit log</h1>
      <div className="card"><table>
        <thead><tr><th>When</th><th>Admin</th><th>Action</th><th>Target</th><th>Details</th></tr></thead>
        <tbody>{data?.map((a) => <tr key={a.id}><td className="muted">{date(a.created_at)}</td><td>{a.admin}</td><td>{a.action}</td><td className="muted">{a.target}</td><td className="muted"><code>{JSON.stringify(a.details)}</code></td></tr>)}</tbody>
      </table></div>
    </>
  );
}
