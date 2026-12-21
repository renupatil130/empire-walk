import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import { compact } from './Chart';

function useLoad<T>(path: string) {
  const [data, setData] = useState<T | null>(null);
  const reload = useCallback(() => { api<T>(path).then(setData).catch((e) => alert(e.message)); }, [path]);
  useEffect(reload, [reload]);
  return { data, reload };
}
const rupees = (paise: number) => `₹${(Number(paise) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const date = (s: string | null) => (s ? new Date(s).toLocaleString() : '–');
async function act(fn: () => Promise<unknown>, after?: () => void) {
  try { await fn(); after?.(); } catch (e: any) { alert(e.message); }
}

// ───────────── Economy overview ─────────────
export function Economy() {
  const { data: e } = useLoad<any>('/admin/economy');
  if (!e) return <h1>Treasury & economy</h1>;
  const tiles: [string, string, string?][] = [
    ['Gold in circulation', compact(e.circulating.gold)], ['Silver in circulation', compact(e.circulating.silver)], ['Bronze in circulation', compact(e.circulating.bronze)],
    ['Cash liability (if all redeemed)', rupees(e.liabilityPaise)], ['Cash-outs pending', String(e.redemptions.cash_pending), e.redemptions.cash_pending ? 'status-warning' : undefined],
    ['Owed (pending + approved)', rupees(e.redemptions.cash_owed_paise)], ['Paid out (30 days)', rupees(e.redemptions.cash_paid_30d_paise)],
    ['Offers redeemed (30 days)', String(e.redemptions.offers_30d)], ['KYC to review', String(e.kycPending), e.kycPending ? 'status-warning' : undefined],
    ['Active coin spots', `${e.spots.active} / ${e.spots.total}`], ['Ads rewarded (24 h)', String(e.adsRewarded24h)], ['Payouts via', e.payoutProvider === 'razorpayx' ? 'RazorpayX' : 'Manual UPI'],
  ];
  return (
    <>
      <h1>Treasury & economy</h1>
      <div className="grid">{tiles.map(([l, v, c]) => <div key={l} className="card tile"><div className="label">{l}</div><div className={`value ${c ?? ''}`} style={{ fontSize: 20 }}>{v}</div></div>)}</div>
      <h2 style={{ marginTop: 24 }}>Coins issued & spent (30 days)</h2>
      <div className="card"><table>
        <thead><tr><th>Coin</th><th>Source</th><th>Net amount</th></tr></thead>
        <tbody>{e.issued30d.map((r: any) => <tr key={r.kind + r.reason}><td>{r.kind}</td><td>{r.reason}</td><td className={Number(r.amount) < 0 ? 'status-critical' : ''}>{compact(Number(r.amount))}</td></tr>)}</tbody>
      </table></div>
      <p className="muted" style={{ marginTop: 12 }}>Coin values, drop sizes, limits and withholding are under Territory rules. Bronze comes from rewarded ads and can only buy in-app items and partner discounts of up to 25% (Google AdMob policy).</p>
    </>
  );
}

// ───────────── Coin spots ─────────────
export function CoinSpots() {
  const [source, setSource] = useState('');
  const { data, reload } = useLoad<any[]>(`/admin/coin-spots?limit=100${source ? `&source=${source}` : ''}`);
  const [f, setF] = useState({ name: '', lat: '', lng: '', radiusM: 40, gold: true, silver: true });
  return (
    <>
      <h1>Coin spots</h1>
      <p className="muted">Gold appears at spots every Sunday (00:00–24:00 IST); silver every two days. Only place spots at public, safely reachable places. Points inside restricted zones are refused. Automatic spots come from OpenStreetMap: <code>npm run import:spots -- --district in-27-pune</code>.</p>
      <div className="card">
        <div className="form">
          <label>Name<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
          <label>Latitude<input value={f.lat} onChange={(e) => setF({ ...f, lat: e.target.value })} /></label>
          <label>Longitude<input value={f.lng} onChange={(e) => setF({ ...f, lng: e.target.value })} /></label>
          <label>Radius (m)<input type="number" value={f.radiusM} onChange={(e) => setF({ ...f, radiusM: Number(e.target.value) })} /></label>
          <label className="row"><input type="checkbox" checked={f.gold} onChange={(e) => setF({ ...f, gold: e.target.checked })} /> Gold</label>
          <label className="row"><input type="checkbox" checked={f.silver} onChange={(e) => setF({ ...f, silver: e.target.checked })} /> Silver</label>
          <button className="btn solid" onClick={() => act(() => api('/admin/coin-spots', 'POST', {
            name: f.name, lat: Number(f.lat), lng: Number(f.lng), radiusM: f.radiusM, kinds: [f.gold && 'gold', f.silver && 'silver'].filter(Boolean),
          }), () => { setF({ ...f, name: '', lat: '', lng: '' }); reload(); })}>Add spot</button>
          <button className="btn" onClick={() => act(async () => { const r = await api('/admin/coin-spots/from-landmarks', 'POST', {}); alert(`${r.added} spots added from landmarks`); }, reload)}>Add all landmarks</button>
        </div>
      </div>
      <div className="toolbar" style={{ marginTop: 14 }}>
        {['', 'admin', 'osm', 'landmark', 'partner'].map((s) => <button key={s} className={`btn ${source === s ? 'solid' : ''}`} onClick={() => setSource(s)}>{s || 'all'}</button>)}
      </div>
      <div className="card"><table>
        <thead><tr><th>Spot</th><th>District</th><th>Coins</th><th>Radius</th><th>Source</th><th>Collections</th><th /></tr></thead>
        <tbody>{data?.map((s) => (
          <tr key={s.id} style={{ opacity: s.active ? 1 : 0.5 }}>
            <td><b>{s.name}</b><div className="muted">{s.lat.toFixed(5)}, {s.lng.toFixed(5)} · {s.category ?? ''}</div></td>
            <td>{s.district ?? '–'}</td><td>{s.kinds.join(' + ')}</td><td>{s.radius_m} m</td><td><span className="pill">{s.source}</span></td><td>{s.collections}</td>
            <td><button className="btn" onClick={() => act(() => api(`/admin/coin-spots/${s.id}`, 'PATCH', { active: !s.active }), reload)}>{s.active ? 'Disable' : 'Enable'}</button></td>
          </tr>
        ))}</tbody>
      </table></div>
    </>
  );
}

// ───────────── Cash-outs & KYC ─────────────
export function Payouts() {
  const [status, setStatus] = useState('pending');
  const { data, reload } = useLoad<any[]>(`/admin/redemptions?type=cash&status=${status}&limit=100`);
  const [kycStatus, setKycStatus] = useState('pending');
  const { data: kyc, reload: reloadKyc } = useLoad<any[]>(`/admin/kyc?status=${kycStatus}`);
  const run = (id: string, action: string, body: any = {}) => act(() => api(`/admin/redemptions/${id}/${action}`, 'POST', body), reload);
  return (
    <>
      <h1>Cash-outs</h1>
      <p className="muted">Coins are held when a player requests a cash-out and returned if you reject it. Check the risk columns before approving: recent suspicious walks and a sudden burst of coins are warning signs.</p>
      <div className="toolbar">{['pending', 'approved', 'processing', 'paid', 'rejected', 'failed'].map((s) => <button key={s} className={`btn ${status === s ? 'solid' : ''}`} onClick={() => setStatus(s)}>{s}</button>)}</div>
      <div className="card"><table>
        <thead><tr><th>Player</th><th>Coins</th><th>Amount</th><th>UPI</th><th>Risk</th><th>Requested</th><th /></tr></thead>
        <tbody>{data?.map((r) => (
          <tr key={r.id}>
            <td><b>{r.username}</b><div className="muted">{r.full_name}</div></td>
            <td>{r.gold ? `${r.gold} gold ` : ''}{r.silver ? `${r.silver} silver` : ''}</td>
            <td><b>{rupees(r.value_paise - r.withheld_paise)}</b>{r.withheld_paise > 0 && <div className="muted">{rupees(r.withheld_paise)} withheld</div>}</td>
            <td>{r.upi_id}{r.payout_ref && <div className="muted">ref {r.payout_ref}</div>}</td>
            <td>
              {r.suspicious_30d > 0 && <div className="status-critical">{r.suspicious_30d} suspicious walks</div>}
              <div className="muted">{r.coins_earned_7d} coins in 7 days</div>
              <div className="muted">joined {new Date(r.joined).toLocaleDateString()}</div>
            </td>
            <td className="muted">{date(r.created_at)}</td>
            <td><div className="row">
              {r.status === 'pending' && <button className="btn good" onClick={() => run(r.id, 'approve')}>Approve</button>}
              {['approved', 'processing'].includes(r.status) && <button className="btn good" onClick={() => { const reference = prompt('UPI reference / UTR of the payment'); if (reference) run(r.id, 'mark_paid', { reference }); }}>Mark paid</button>}
              {['pending', 'approved'].includes(r.status) && <button className="btn danger" onClick={() => { const note = prompt('Reason (shown to player)'); if (note != null) run(r.id, 'reject', { note }); }}>Reject</button>}
            </div></td>
          </tr>
        ))}</tbody>
      </table>{data?.length === 0 && <p className="muted">Nothing here.</p>}</div>

      <h2 style={{ marginTop: 28 }}>Identity verification (KYC)</h2>
      <div className="toolbar">{['pending', 'verified', 'rejected'].map((s) => <button key={s} className={`btn ${kycStatus === s ? 'solid' : ''}`} onClick={() => setKycStatus(s)}>{s}</button>)}</div>
      <div className="card"><table>
        <thead><tr><th>Player</th><th>Name</th><th>PAN</th><th>UPI</th><th>Risk</th><th /></tr></thead>
        <tbody>{kyc?.map((k) => (
          <tr key={k.user_id}>
            <td>{k.username}<div className="muted">joined {new Date(k.joined).toLocaleDateString()}</div></td>
            <td>{k.full_name}</td><td>••••••{k.pan_last4}</td><td>{k.upi_id}</td>
            <td>{k.suspicious_sessions > 0 ? <span className="status-warning">{k.suspicious_sessions} suspicious walks</span> : <span className="muted">none</span>}</td>
            <td><div className="row">
              {k.status !== 'verified' && <button className="btn good" onClick={() => act(() => api(`/admin/kyc/${k.user_id}`, 'PATCH', { status: 'verified' }), reloadKyc)}>Verify</button>}
              {k.status !== 'rejected' && <button className="btn danger" onClick={() => { const note = prompt('What needs fixing?'); if (note != null) act(() => api(`/admin/kyc/${k.user_id}`, 'PATCH', { status: 'rejected', note }), reloadKyc); }}>Reject</button>}
            </div></td>
          </tr>
        ))}</tbody>
      </table></div>
      <p className="muted">PANs are encrypted at rest; only the last four digits are shown here. Confirm the name matches the UPI account holder (your payout provider's account validation can do this automatically).</p>
    </>
  );
}

// ───────────── Partners, offers, coupons ─────────────
export function Offers() {
  const { data: partners, reload: reloadP } = useLoad<any[]>('/admin/partners');
  const { data: offers, reload } = useLoad<any[]>('/admin/offers');
  const [p, setP] = useState({ name: '', category: 'shop', address: '', lat: '', lng: '', sponsorSpot: false });
  const [o, setO] = useState({ partnerId: '', kind: 'shop_offer', title: '', coinKind: 'silver', coinCost: 20, discountPct: 10, valuePaise: '', codes: '' });
  const [code, setCode] = useState('');
  const [found, setFound] = useState<any>(null);
  const bronzeBlocked = o.coinKind === 'bronze' && (o.kind !== 'shop_offer' || Number(o.discountPct) > 25);
  return (
    <>
      <h1>Partners & offers</h1>
      <div className="card">
        <h2>Verify a coupon (for partner shops)</h2>
        <div className="toolbar">
          <input placeholder="EW-XXXX-XXXX" value={code} onChange={(e) => setCode(e.target.value)} />
          <button className="btn" onClick={() => act(async () => setFound(await api('/admin/coupons/verify', 'POST', { code })))}>Check</button>
          {found?.status === 'issued' && <button className="btn good" onClick={() => act(async () => setFound(await api('/admin/coupons/verify', 'POST', { code, markUsed: true })))}>Mark used</button>}
        </div>
        {found && <p>{found.title} · {found.partner ?? 'Gift coupon'} · {found.username} · <b className={found.status === 'issued' ? 'status-good' : 'status-warning'}>{found.status}</b></p>}
      </div>

      <h2 style={{ marginTop: 24 }}>New partner</h2>
      <div className="card"><div className="form">
        <label>Business name<input value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} /></label>
        <label>Category<input value={p.category} onChange={(e) => setP({ ...p, category: e.target.value })} /></label>
        <label>Address<input value={p.address} onChange={(e) => setP({ ...p, address: e.target.value })} /></label>
        <label>Latitude<input value={p.lat} onChange={(e) => setP({ ...p, lat: e.target.value })} /></label>
        <label>Longitude<input value={p.lng} onChange={(e) => setP({ ...p, lng: e.target.value })} /></label>
        <label className="row"><input type="checkbox" checked={p.sponsorSpot} onChange={(e) => setP({ ...p, sponsorSpot: e.target.checked })} /> Sponsor a coin spot at the shop</label>
        <button className="btn solid" onClick={() => act(() => api('/admin/partners', 'POST', { ...p, lat: p.lat ? Number(p.lat) : undefined, lng: p.lng ? Number(p.lng) : undefined, address: p.address || undefined }), () => { setP({ ...p, name: '', address: '', lat: '', lng: '' }); reloadP(); })}>Add partner</button>
      </div></div>

      <h2 style={{ marginTop: 24 }}>New offer</h2>
      <div className="card"><div className="form">
        <label>Type<select value={o.kind} onChange={(e) => setO({ ...o, kind: e.target.value })}><option value="shop_offer">Shop discount</option><option value="gift_coupon">Gift coupon (code pool)</option></select></label>
        <label>Partner<select value={o.partnerId} onChange={(e) => setO({ ...o, partnerId: e.target.value })}><option value="">— none —</option>{partners?.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
        <label>Title<input value={o.title} onChange={(e) => setO({ ...o, title: e.target.value })} /></label>
        <label>Paid with<select value={o.coinKind} onChange={(e) => setO({ ...o, coinKind: e.target.value })}><option>gold</option><option>silver</option><option>bronze</option></select></label>
        <label>Cost (coins)<input type="number" value={o.coinCost} onChange={(e) => setO({ ...o, coinCost: Number(e.target.value) })} /></label>
        {o.kind === 'shop_offer' ? <label>Discount %<input type="number" value={o.discountPct} onChange={(e) => setO({ ...o, discountPct: Number(e.target.value) })} /></label>
          : <label>Face value (₹)<input value={o.valuePaise} onChange={(e) => setO({ ...o, valuePaise: e.target.value })} /></label>}
      </div>
        {o.kind === 'gift_coupon' && <textarea placeholder="One coupon code per line" value={o.codes} onChange={(e) => setO({ ...o, codes: e.target.value })} />}
        {bronzeBlocked && <p className="error">Bronze comes from ads, so under Google AdMob policy it can only buy shop discounts of up to 25%.</p>}
        <button className="btn solid" disabled={bronzeBlocked} style={{ marginTop: 10 }} onClick={() => act(() => api('/admin/offers', 'POST', {
          kind: o.kind, title: o.title, coinKind: o.coinKind, coinCost: o.coinCost, partnerId: o.partnerId || undefined,
          discountPct: o.kind === 'shop_offer' ? o.discountPct : undefined, valuePaise: o.kind === 'gift_coupon' && o.valuePaise ? Math.round(Number(o.valuePaise) * 100) : undefined,
          codes: o.kind === 'gift_coupon' ? o.codes.split('\n').map((s) => s.trim()).filter(Boolean) : undefined,
        }), () => { setO({ ...o, title: '', codes: '' }); reload(); })}>Create offer</button>
      </div>

      <div className="card" style={{ marginTop: 14 }}><table>
        <thead><tr><th>Offer</th><th>Partner</th><th>Price</th><th>Redeemed</th><th>Codes left</th><th /></tr></thead>
        <tbody>{offers?.map((x) => (
          <tr key={x.id} style={{ opacity: x.active ? 1 : 0.5 }}>
            <td><b>{x.title}</b><div className="muted">{x.kind === 'shop_offer' ? `${x.discount_pct}% off` : rupees(x.value_paise ?? 0)}</div></td>
            <td>{x.partner ?? '–'}</td><td>{x.coin_cost} {x.coin_kind}</td><td>{x.redeemed}</td><td>{x.kind === 'gift_coupon' ? x.codes_left : '–'}</td>
            <td><button className="btn" onClick={() => act(() => api(`/admin/offers/${x.id}`, 'PATCH', { active: !x.active }), reload)}>{x.active ? 'Pause' : 'Resume'}</button></td>
          </tr>
        ))}</tbody>
      </table></div>
    </>
  );
}

// ───────────── Chat moderation ─────────────
export function ChatModeration() {
  const { data, reload } = useLoad<any[]>('/admin/chat/reported');
  return (
    <>
      <h1>Alliance chat reports</h1>
      <div className="card"><table>
        <thead><tr><th>Alliance</th><th>Author</th><th>Message</th><th>Reported by</th><th>Reason</th><th /></tr></thead>
        <tbody>{data?.map((r) => (
          <tr key={r.report_id}>
            <td>{r.group_name}</td><td>{r.author ?? '–'}</td><td style={{ maxWidth: 320 }}>{r.hidden_at ? <span className="muted">[removed] {r.body}</span> : r.body}</td>
            <td>{r.reporter}</td><td>{r.reason}</td>
            <td>{!r.hidden_at && <button className="btn danger" onClick={() => act(() => api(`/admin/chat/messages/${r.message_id}/hide`, 'POST', {}), reload)}>Remove</button>}</td>
          </tr>
        ))}</tbody>
      </table>{data?.length === 0 && <p className="muted">No reported messages.</p>}</div>
    </>
  );
}
