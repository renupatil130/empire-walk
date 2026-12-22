// PREVIEW-ONLY stand-in for @rnmapbox/maps (Mapbox imagery can't load in this sandbox).
// Draws the same GeoJSON layers in a faux-tilted projection; extrusions become raised walls.
const React = require('react');
const { View, Text } = require('react-native');
const Ctx = React.createContext(null);
const W = 430, H = 932, TILT = 0.72;

function geomRings(f) {
  const g = f.geometry; if (!g) return [];
  if (g.type === 'Polygon') return [g.coordinates[0]];
  if (g.type === 'MultiPolygon') return g.coordinates.map((p) => p[0]);
  return [];
}
const val = (v, props, fallback) => {
  if (Array.isArray(v)) {
    if (v[0] === 'get') return props[v[1]];
    if (v[0] === 'case') { for (let i = 1; i < v.length - 1; i += 2) { const c = v[i]; const ok = Array.isArray(c) && c[0] === '==' ? props[c[1][1]] === c[2] : Array.isArray(c) && c[0] === 'get' ? !!props[c[1]] : !!c; if (ok) return val(v[i + 1], props); } return val(v[v.length - 1], props); }
    if (v[0] === 'interpolate') return val(v[v.length - 1], props, fallback);
    return fallback;
  }
  return v ?? fallback;
};

function MapView({ children, style, onMapIdle }) {
  const camRef = React.useRef({ center: [73.8567, 18.5204], zoom: 15.6 });
  const [, force] = React.useState(0);
  const flat = [];
  const walk = (ch) => React.Children.forEach(ch, (c) => { if (!c) return; if (Array.isArray(c)) walk(c); else flat.push(c); });
  walk(children);
  const cam = flat.find((c) => c.type && c.type.__camera);
  if (cam && cam.props.defaultSettings) camRef.current = { center: cam.props.defaultSettings.centerCoordinate, zoom: cam.props.defaultSettings.zoomLevel ?? 15.6 };
  if (cam && cam.props.bounds) {
    const b = cam.props.bounds; camRef.current = { center: [(b.ne[0] + b.sw[0]) / 2, (b.ne[1] + b.sw[1]) / 2], zoom: Math.min(17, Math.log2(360 / Math.max(1e-6, (b.ne[0] - b.sw[0]) * 1.5)) + 0.5) };
  }
  const { center, zoom } = camRef.current;
  const degPerPx = 360 / (256 * Math.pow(2, zoom));
  const proj = (lng, lat) => [W / 2 + (lng - center[0]) / degPerPx, H * 0.55 - ((lat - center[1]) / degPerPx) * TILT];
  React.useEffect(() => {
    const halfW = (W / 2) * degPerPx, halfH = (H / 2) * degPerPx / TILT;
    onMapIdle && onMapIdle({ properties: { bounds: { ne: [center[0] + halfW, center[1] + halfH], sw: [center[0] - halfW, center[1] - halfH] }, zoom, center } });
  }, [center[0], center[1], zoom]);

  const svg = [], markers = [];
  flat.forEach((c, si) => {
    if (c.type && c.type.__marker) { markers.push(c); return; }
    if (!(c.type && c.type.__source)) return;
    const shape = c.props.shape; if (!shape) return;
    const feats = shape.type === 'FeatureCollection' ? shape.features : [shape];
    const layers = []; React.Children.forEach(c.props.children, (l) => l && layers.push(l));
    layers.forEach((l, li) => {
      const t = l.type.__layer, st = l.props.style || {};
      feats.forEach((f, fi) => {
        const p = f.properties || {}, key = `${si}-${li}-${fi}`;
        if (t === 'fill') geomRings(f).forEach((r, ri) => svg.push(React.createElement('polygon', { key: key + ri, points: r.map((x) => proj(x[0], x[1]).join(',')).join(' '), fill: val(st.fillColor, p, '#888'), fillOpacity: val(st.fillOpacity, p, 0.4) })));
        if (t === 'extrusion') geomRings(f).forEach((r, ri) => {
          const h = (val(st.fillExtrusionHeight, p, 10) || 0) * 0.9; const col = val(st.fillExtrusionColor, p, '#888'); const op = val(st.fillExtrusionOpacity, p, 0.6);
          const base = r.map((x) => proj(x[0], x[1])); const top = base.map(([x, y]) => [x, y - h]);
          for (let i = 0; i < base.length - 1; i++) svg.push(React.createElement('polygon', { key: `${key}${ri}w${i}`, points: [base[i], base[i + 1], top[i + 1], top[i]].map((q) => q.join(',')).join(' '), fill: col, fillOpacity: op * 0.55, stroke: '#000', strokeOpacity: 0.15 }));
          svg.push(React.createElement('polygon', { key: `${key}${ri}t`, points: top.map((q) => q.join(',')).join(' '), fill: col, fillOpacity: Math.min(1, op + 0.2) }));
        });
        if (t === 'line') {
          const width = val(st.lineWidth, p, 1), color = val(st.lineColor, p, '#fff'), op = val(st.lineOpacity, p, 1);
          const rings = f.geometry.type === 'LineString' ? [f.geometry.coordinates] : geomRings(f);
          const lift = f.geometry.type === 'LineString' ? 0 : (p.height || 0) * 0.9;
          rings.forEach((r, ri) => svg.push(React.createElement('polyline', { key: key + ri, points: r.map((x) => { const q = proj(x[0], x[1]); return [q[0], q[1] - lift].join(','); }).join(' '), fill: 'none', stroke: color, strokeWidth: width, strokeOpacity: op, strokeLinejoin: 'round', strokeLinecap: 'round', strokeDasharray: st.lineDasharray ? st.lineDasharray.map((d) => d * width).join(' ') : undefined, style: st.lineBlur ? { filter: `blur(${st.lineBlur / 2}px)` } : undefined })));
        }
        if (t === 'circle' && f.geometry.type === 'Point') { const [x, y] = proj(...f.geometry.coordinates); svg.push(React.createElement('circle', { key, cx: x, cy: y, r: val(st.circleRadius, p, 12), fill: val(st.circleColor, p, '#888'), fillOpacity: 0.85, stroke: st.circleStrokeColor, strokeWidth: 1.5 })); }
        if (t === 'symbol' && f.geometry.type === 'Point') { const [x, y] = proj(...f.geometry.coordinates); svg.push(React.createElement('text', { key, x, y: y + 4, fill: '#fff', fontSize: 11, textAnchor: 'middle', fontFamily: 'sans-serif' }, String(val(st.textField, p, '')))); }
      });
    });
  });
  // painter's order: draw far (top of screen) first
  const puck = flat.find((c) => c.type && c.type.__puck);
  const bg = [];
  for (let i = -30; i < 40; i++) bg.push(React.createElement('line', { key: 'g' + i, x1: i * 30 - 200, y1: 0, x2: i * 30 + 120, y2: H, stroke: '#2A2433', strokeWidth: i % 4 ? 0.6 : 1.4 }));
  for (let i = 0; i < 70; i++) bg.push(React.createElement('line', { key: 'h' + i, x1: 0, y1: i * 22 * TILT * 1.2, x2: W, y2: i * 22 * TILT * 1.2 - 40, stroke: '#2A2433', strokeWidth: i % 5 ? 0.6 : 1.4 }));
  return React.createElement(Ctx.Provider, { value: proj },
    React.createElement(View, { style: [style, { backgroundColor: '#16131A', overflow: 'hidden' }] },
      React.createElement('svg', { width: '100%', height: '100%', viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'xMidYMid slice', style: { position: 'absolute', inset: 0 } },
        React.createElement('defs', null, React.createElement('radialGradient', { id: 'vign', cx: '50%', cy: '55%', r: '70%' },
          React.createElement('stop', { offset: '0', stopColor: '#2A2230' }), React.createElement('stop', { offset: '1', stopColor: '#07060A' }))),
        React.createElement('rect', { width: W, height: H, fill: 'url(#vign)' }), ...bg, ...svg,
        puck ? React.createElement('g', { key: 'puck' }, React.createElement('circle', { cx: W / 2, cy: H * 0.55, r: 22, fill: '#E8C170', fillOpacity: 0.2 }), React.createElement('circle', { cx: W / 2, cy: H * 0.55, r: 8, fill: '#FFE7A8', stroke: '#07060A', strokeWidth: 3 })) : null),
      ...markers.map((m, i) => { const [x, y] = proj(m.props.coordinate[0], m.props.coordinate[1]); return React.createElement(View, { key: 'm' + i, style: { position: 'absolute', left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%`, transform: [{ translateX: '-50%' }, { translateY: '-100%' }] } }, m.props.children); }),
      React.createElement(Text, { style: { position: 'absolute', bottom: 108, left: 10, color: '#7A6D5C', fontSize: 10 } }, 'Preview: satellite imagery renders on device')));
}
const mk = (flag) => { const C = () => null; C[flag] = true; return C; };
const Camera = React.forwardRef((p, ref) => { React.useImperativeHandle(ref, () => ({ setCamera: () => {} })); return null; }); Camera.__camera = true;
const ShapeSource = mk('__source');
const layer = (k) => { const C = () => null; C.__layer = k; return C; };
const MarkerView = (p) => null; MarkerView.__marker = true;
const LocationPuck = mk('__puck');
const Passthrough = ({ children }) => null;
module.exports = {
  __esModule: true,
  default: { MapView, Camera, ShapeSource, FillLayer: layer('fill'), FillExtrusionLayer: layer('extrusion'), LineLayer: layer('line'), CircleLayer: layer('circle'), SymbolLayer: layer('symbol'), RasterLayer: layer('raster'), RasterDemSource: Passthrough, Terrain: Passthrough, Atmosphere: Passthrough, MarkerView, LocationPuck, setAccessToken: () => {} },
};
Object.assign(module.exports, module.exports.default);
