'use strict';
// Roommate compatibility engine: weighted similarity over lifestyle preferences -> 0..100.
const ORD = {
  sleep:    { early: 0, flexible: 1, late: 2 },
  guests:   { never: 0, sometimes: 1, often: 2 },
  smoking:  { no: 0, outside: 1, yes: 2 },
  drinking: { no: 0, social: 1, yes: 2 },
};
const FACTORS = [
  { key: 'cleanliness', label: 'Cleanliness',    weight: 25, kind: 'scale' },
  { key: 'sleep',       label: 'Sleep schedule', weight: 20, kind: 'ord' },
  { key: 'noise',       label: 'Noise level',    weight: 15, kind: 'scale' },
  { key: 'guests',      label: 'Guests',         weight: 15, kind: 'ord' },
  { key: 'smoking',     label: 'Smoking',        weight: 15, kind: 'ord' },
  { key: 'drinking',    label: 'Drinking',       weight: 5,  kind: 'ord' },
  { key: 'diet',        label: 'Food habits',    weight: 5,  kind: 'diet' },
];
const PROFILE_FIELDS = ['gender', 'age', 'occupation', 'city', 'budget', ...FACTORS.map((f) => f.key)];

function similarity(f, a, b) {
  if (a == null || b == null || a === '' || b === '') return null;
  if (f.kind === 'scale') return 1 - Math.abs(Number(a) - Number(b)) / 4; // 1..5 scale
  if (f.kind === 'ord') {
    const m = ORD[f.key]; if (!(a in m) || !(b in m)) return null;
    return 1 - Math.abs(m[a] - m[b]) / 2;
  }
  if (f.kind === 'diet') {
    if (a === b) return 1;
    if (a === 'any' || b === 'any') return 0.8;
    return 0.4;
  }
  return null;
}

function labelFor(s) {
  if (s == null) return 'Not enough data';
  return s >= 80 ? 'Excellent match' : s >= 60 ? 'Good match' : s >= 40 ? 'Fair match' : 'Low match';
}

function compatibility(a, b) {
  let got = 0, total = 0; const breakdown = [];
  for (const f of FACTORS) {
    const s = similarity(f, a[f.key], b[f.key]);
    if (s == null) continue;
    got += s * f.weight; total += f.weight;
    breakdown.push({ factor: f.label, match: Math.round(s * 100) });
  }
  const score = total ? Math.round((got / total) * 100) : null;
  return { score, label: labelFor(score), breakdown };
}

// Average compatibility of one tenant against all current occupants of a room.
function roomCompatibility(tenantProfile, occupantProfiles) {
  if (!occupantProfiles.length) return null;
  const parts = occupantProfiles.map((o) => compatibility(tenantProfile, o)).filter((r) => r.score != null);
  if (!parts.length) return null;
  const score = Math.round(parts.reduce((s, r) => s + r.score, 0) / parts.length);
  const factors = {};
  parts.forEach((r) => r.breakdown.forEach((b) => { (factors[b.factor] ||= []).push(b.match); }));
  const breakdown = Object.entries(factors).map(([factor, v]) => ({ factor, match: Math.round(v.reduce((s, x) => s + x, 0) / v.length) }));
  return { score, label: labelFor(score), breakdown };
}

const isProfileComplete = (p) => !!p && PROFILE_FIELDS.every((k) => p[k] !== undefined && p[k] !== null && p[k] !== '');

module.exports = { compatibility, roomCompatibility, isProfileComplete, PROFILE_FIELDS, FACTORS };
