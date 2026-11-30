'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, ReferenceLine, Area, AreaChart, PieChart, Pie, Cell
} from 'recharts';
import {
  Activity, Scale, TrendingUp, Calendar, BookOpen,
  Check, X, Edit2, Trash2, ChevronLeft, ChevronRight, Target,
  Flame, Zap, Moon, Apple, Trophy, Clock, MapPin, FileText,
  AlertCircle, Plus, ArrowLeft, Footprints, Heart, ChevronDown,
  Play, Wind
} from 'lucide-react';

// ============================================================
// USER DATA & HR ZONES
// ============================================================

// Heart rate zones from Ivan's watch (= 50/60/70/80/90% of max HR 194)
const MAX_HR = 194;

const HR_ZONES = [
  { id: 'Z1', name: 'RECOVERY',  minBpm: 97,  maxBpm: 115, minPct: 50, maxPct: 60,  color: '#60a5fa', feel: 'Very easy, can sing',            use: 'Warm-ups, cool-downs, jogs between intervals' },
  { id: 'Z2', name: 'EASY',      minBpm: 116, maxBpm: 135, minPct: 60, maxPct: 70,  color: '#a3e635', feel: 'Conversational pace',            use: 'Easy runs and long runs: most of your running' },
  { id: 'Z3', name: 'STEADY',    minBpm: 136, maxBpm: 154, minPct: 70, maxPct: 80,  color: '#facc15', feel: 'Comfortably hard, short replies', use: 'Marathon race pace (5:25/km)' },
  { id: 'Z4', name: 'THRESHOLD', minBpm: 155, maxBpm: 174, minPct: 80, maxPct: 90,  color: '#fb923c', feel: 'Hard, only single words',        use: 'Threshold runs (5:00–5:10/km), 10 km and half marathon tests' },
  { id: 'Z5', name: 'VO2 MAX',   minBpm: 175, maxBpm: null, minPct: 90, maxPct: 100, color: '#ef4444', feel: 'Max effort, breathless',         use: 'End of interval reps (4:40–4:50/km), race finish' },
];

function zoneBpm(zone) {
  return { min: zone.minBpm, max: zone.maxBpm };
}

function zoneRange(zone) {
  return zone.maxBpm ? `${zone.minBpm}–${zone.maxBpm}` : `${zone.minBpm}+`;
}

function getZoneData(id) {
  return HR_ZONES.find((z) => z.id === id);
}

// ============================================================
// CONSTANTS & PLAN GENERATION
// ============================================================

const RACE_DATE = '2027-05-09';
const START_DATE = '2026-10-05';
const TOTAL_WEEKS = 31;

const C = {
  bg: '#0a0a0a',
  surface: '#161616',
  surfaceLight: '#1f1f1f',
  border: '#262626',
  borderLight: '#3a3a3a',
  text: '#fafafa',
  textDim: '#a3a3a3',
  textMuted: '#737373',
  primary: '#a3e635',
  primaryDim: '#84cc16',
  warn: '#fb923c',
  danger: '#ef4444',
  race: '#fbbf24',
  run: '#a3e635',
  rest: '#525252',
};

const PHASE_DATA = {
  base:  { name: 'BASE',  fullName: 'Base Building',     color: '#a3e635', desc: 'Aerobic foundation: 2 runs/week in October, 3 from November' },
  build: { name: 'BUILD', fullName: 'Build & Speed',     color: '#facc15', desc: 'Intervals and threshold runs alternate weekly, 10 km test on 19 Dec, long runs grow to 26 km' },
  peak:  { name: 'PEAK',  fullName: 'Peak Training',     color: '#fb923c', desc: 'Easy weeks in Thailand, then race-pace long runs at 5:25/km, half marathon test and a 32 km dress rehearsal' },
  taper: { name: 'TAPER', fullName: 'Taper & Race',      color: '#f87171', desc: 'Less volume, same intensity: arrive fresh for a 3:48 finish' },
};

// 31 weeks: Base W1-8, Build W9-18, Peak W19-28, Taper W29-31
// October (W1-4): 2 runs/week (Tue + Sat). From November (W5+): 3 runs/week (Tue + Thu + Sat)
// Saturday long runs. Last 32 km on Sat 17 Apr (3 weeks out), then a 3-week taper.
const LONG_RUNS = [
  // BASE W1-8
  8, 9, 10, 10, 12, 13, 14, 12,
  // BUILD W9-18 (every 3rd week is a cutback)
  15, 16, 14, 18, 19, 16, 20, 22, 18, 24,
  // PEAK W19-28 (alternating big / race-pace long runs)
  26, 20, 28, 22, 30, 24, 32, 24, 26, 32,
  // TAPER W29-31
  22, 14, 42.2,
];

const GOAL_PACE_KM = [
  // BASE W1-8 (no goal-pace segments)
  0, 0, 0, 0, 0, 0, 0, 0,
  // BUILD W9-18
  0, 3, 0, 4, 0, 5, 0, 6, 0, 8,
  // PEAK W19-28
  0, 8, 0, 10, 0, 12, 0, 14, 16, 0,
  // TAPER W29-31
  10, 6, 42.2,
];

// Thursday easy run distance (km), W5 onwards. 0 = no Thursday run (October)
const THURSDAY_EASY = [
  0, 0, 0, 0, 5, 6, 7, 6,
  7, 8, 7, 8, 8, 7, 8, 9, 8, 9,
  9, 8, 10, 8, 10, 8, 10, 8, 9, 10,
  8, 6, 4,
];

// LEGACY (weeks 1–8 only, already run; weeks 9+ come from V2_WEEKS below).
// Tuesday session per week. Paces for a sub-4:00 (5:41/km) runner:
// easy 6:20-6:50, tempo 5:20-5:30, intervals 5:00-5:15
const WU = '15 min easy warm-up';
const CD = '10 min easy cool-down';
const TUESDAY = [
  // October: easy runs only
  { k: 'easy', d: 5 }, { k: 'easy', d: 5 }, { k: 'easy', d: 6 }, { k: 'easy', d: 6 },
  // November: easy + strides, first fartlek
  { k: 'strides', d: 6 }, { k: 'strides', d: 7 },
  { k: 'fartlek', d: 7, txt: `${WU}, 6 × 1 min fast (~5:00/km) / 1 min easy jog, ${CD}` },
  { k: 'strides', d: 6 },
  // BUILD W9-18: intervals and tempo alternate
  { k: 'intervals', d: 8,  txt: `${WU}, 5 × 800 m @ 5:00–5:10/km (2 min jog between), ${CD}` },
  { k: 'tempo',     d: 9,  txt: `${WU}, 20 min @ 5:20–5:30/km, ${CD}` },
  { k: 'intervals', d: 9,  txt: `${WU}, 6 × 800 m @ 5:00–5:10/km (2 min jog between), ${CD}` },
  { k: 'tempo',     d: 10, txt: `${WU}, 25 min @ 5:20–5:30/km, ${CD}` },
  { k: 'intervals', d: 10, txt: `${WU}, 5 × 1 km @ 5:00–5:10/km (2 min jog between), ${CD}` },
  { k: 'tempo',     d: 10, txt: `${WU}, 30 min @ 5:20–5:30/km, ${CD}` },
  { k: 'intervals', d: 11, txt: `${WU}, 6 × 1 km @ 5:00–5:10/km (2 min jog between), ${CD}` },
  { k: 'tempo',     d: 11, txt: `${WU}, 2 × 15 min @ 5:20–5:30/km (3 min jog between), ${CD}` },
  { k: 'intervals', d: 11, txt: `${WU}, 4 × 1.5 km @ 5:05–5:15/km (3 min jog between), ${CD}` },
  { k: 'tempo',     d: 11, txt: `${WU}, 35 min @ 5:20–5:30/km, ${CD}` },
  // PEAK W19-28
  { k: 'intervals', d: 11, txt: `${WU}, 3 × 2 km @ 5:10–5:15/km (3 min jog between), ${CD}` },
  { k: 'tempo',     d: 11, txt: `${WU}, 35 min @ 5:20–5:30/km, ${CD}` },
  { k: 'intervals', d: 12, txt: `${WU}, 4 × 2 km @ 5:10–5:15/km (3 min jog between), ${CD}` },
  { k: 'tempo',     d: 12, txt: `${WU}, 2 × 20 min @ 5:20–5:30/km (3 min jog between), ${CD}` },
  { k: 'intervals', d: 11, txt: `${WU}, 6 × 1 km @ 5:00–5:10/km (2 min jog between), ${CD}` },
  { k: 'tempo',     d: 12, txt: `${WU}, 40 min @ 5:20–5:30/km, ${CD}` },
  { k: 'intervals', d: 13, txt: `${WU}, 3 × 3 km @ 5:15–5:20/km (3 min jog between), ${CD}` },
  { k: 'tempo',     d: 11, txt: `${WU}, 30 min @ 5:20–5:30/km, ${CD}` },
  { k: 'intervals', d: 10, txt: `${WU}, 5 × 1 km @ 5:00–5:10/km (2 min jog between), ${CD}` },
  { k: 'tempo',     d: 11, txt: `${WU}, 30 min @ 5:20–5:30/km, ${CD}` },
  // TAPER W29-31: keep the speed, cut the volume
  { k: 'intervals', d: 10, txt: `${WU}, 5 × 1 km @ 5:00–5:10/km (2 min jog between), ${CD}` },
  { k: 'intervals', d: 8,  txt: `${WU}, 4 × 1 km @ 5:00–5:10/km (2 min jog between), ${CD}` },
  { k: 'racepace',  d: 7,  txt: '2 km easy, 3 × 1 km @ 5:41/km race pace (2 min jog between), 2 km easy' },
];

// ============================================================
// SUB-3:50 PLAN · weeks 9–31 (from Mon 30 Nov 2026)
// Weeks 1–8 above are kept exactly as they were (already run).
// Paces (VDOT ~41): easy 6:05–6:45 · race pace 5:25 · threshold 5:00–5:10 · intervals 4:40–4:50
// Structure: Tue quality · Thu easy or easy + race pace · Sat long run
// ============================================================
const V2_FROM_WEEK = 9;
const EASY_TXT = '6:05–6:45/km or Z2 (116–135 bpm), whichever is slower';
const WU2 = '15 min easy warm-up + 4 strides';
const CD2 = '10 min easy cool-down';
const HEAT = 'Thailand: run at sunrise, before 07:00. Go by heart rate, not pace: stay under 135 bpm even if that means 7:00/km or slower. Drink before and after.';

const r1 = (n) => Math.round(n);
const E   = (d, note = '') => ({ type: 'run', subtype: 'easy', title: 'EASY RUN', plannedDistance: d, plannedTime: r1(d * 6.4), description: `${d} km easy, ${EASY_TXT}.${note ? ' ' + note : ''}`, zone: 'Z2' });
const ES  = (d, note = '') => ({ type: 'run', subtype: 'easy', title: 'EASY + STRIDES', plannedDistance: d, plannedTime: r1(d * 6.4) + 3, description: `${d} km easy (${EASY_TXT}), then 6 × 20 s strides: fast but relaxed, walk back between each.${note ? ' ' + note : ''}`, zone: 'Z2' });
const EMP = (d, mp) => ({ type: 'run', subtype: 'racepace', title: 'EASY + RACE PACE', plannedDistance: d, plannedTime: r1((d - mp) * 6.4 + mp * 5.42), description: `${d - mp} km easy, then ${mp} km @ 5:25/km race pace. Finish controlled, not flat out.`, zone: 'Z3', goalPaceKm: mp });
const INT = (d, main) => ({ type: 'run', subtype: 'intervals', title: 'INTERVALS', plannedDistance: d, plannedTime: r1(d * 5.9), description: `${WU2}, ${main}, ${CD2}. Jog the recoveries in Z1.`, zone: 'Z5' });
const THR = (d, main) => ({ type: 'run', subtype: 'tempo', title: 'THRESHOLD', plannedDistance: d, plannedTime: r1(d * 5.8), description: `${WU2}, ${main}, ${CD2}. Hard but controlled: you could hold it for about an hour.`, zone: 'Z4' });
const FRT = (d, main) => ({ type: 'run', subtype: 'fartlek', title: 'FARTLEK', plannedDistance: d, plannedTime: r1(d * 6.0), description: main, zone: 'Z4' });
const LR  = (d, mp = 0, txt = '') => ({
  type: 'run', subtype: 'long', title: 'LONG RUN', plannedDistance: d, goalPaceKm: mp,
  plannedTime: r1((d - mp) * 6.4 + mp * 5.42),
  description: txt || (mp > 0
    ? `${d} km: ${d - mp} km easy, last ${mp} km @ 5:25/km race pace. Fuel every 30–40 min.`
    : `${d} km easy, ${EASY_TXT}. Fuel every 30–40 min on runs over 90 min.`),
  zone: mp > 0 ? 'Z3' : 'Z2',
});
const TEST = (title, d, txt, time) => ({ type: 'run', subtype: 'test', title, plannedDistance: d, plannedTime: time, description: txt, zone: 'Z4' });
const RST = (txt) => ({ type: 'rest', subtype: 'rest', title: 'REST', plannedDistance: 0, plannedTime: 0, description: txt, zone: '-' });

const V2_WEEKS = {
  // ---------- BUILD (W9–18) ----------
  9:  { tue: INT(10, '6 × 800 m @ 4:40–4:50/km (2 min jog between)'),
        thu: E(8),
        sat: LR(15) },
  10: { tue: THR(10, '3 × 8 min @ 5:00–5:10/km (2 min jog between)'),
        thu: ES(8),
        sat: LR(17) },
  11: { tue: INT(9, '5 × 1 km @ 4:40–4:50/km (2 min jog between)'),
        thu: E(6, 'Short and easy: fresh legs for Saturday.'),
        sat: TEST('10 KM TEST', 15, '3 km easy + 4 strides, then 10 km as fast as you can hold evenly: start at about 4:55/km and speed up after 5 km if you can. 2 km easy after. Sub-3:50 benchmark: 49:30 or faster. Log only the 10 km (distance and time) so the marathon predictor uses it.', 82) },
  12: { tue: FRT(8, '10 min easy, 8 × 1 min fast (about 4:50/km) / 1 min easy, 10 min easy. Recovery week.'),
        thu: E(6, 'Christmas Eve: short and easy. Move it to Wed or Fri if that suits.'),
        sat: LR(14, 0, '14 km easy. Recovery week: keep it relaxed.') },
  13: { tue: THR(10, '2 × 12 min @ 5:00–5:10/km (3 min jog between)'),
        thu: E(8, "New Year's Eve: run it in the morning."),
        sat: LR(18) },
  14: { tue: INT(11, '6 × 1 km @ 4:40–4:50/km (2 min jog between)'),
        thu: EMP(9, 3),
        sat: LR(20, 4) },
  15: { tue: THR(11, '25 min continuous @ 5:05–5:10/km'),
        thu: E(9),
        sat: LR(22) },
  16: { tue: INT(8, '8 × 400 m @ 4:30/km (90 s jog between). Recovery week: short and sharp'),
        thu: E(7),
        sat: LR(16, 6, '16 km: 10 km easy, last 6 km @ 5:25/km race pace. Recovery week.') },
  17: { tue: THR(11, '3 × 10 min @ 5:00–5:10/km (2 min jog between)'),
        thu: EMP(10, 4),
        sat: LR(24) },
  18: { tue: INT(11, '5 × 1.2 km @ 4:40–4:50/km (2:30 min jog between)'),
        thu: E(9),
        sat: LR(26, 5) },
  // ---------- PEAK (W19–28) · Thailand 10–21 Feb ----------
  19: { tue: THR(10, '2 × 15 min @ 5:00–5:10/km (3 min jog between). Last hard session before the trip'),
        thu: RST('Travel: landing in Bangkok at 12:00. Walk, hydrate, get onto local time.'),
        sat: E(8, HEAT) },
  20: { tue: ES(8, HEAT),
        thu: E(8, HEAT),
        sat: RST('Last day in Bangkok and the overnight flight home. Rest.') },
  21: { tue: ES(8, 'First run back: easy, let the legs adjust to the cold and the jet lag.'),
        thu: THR(9, '4 × 5 min @ 5:05–5:10/km (2 min jog between). Easing back into quality'),
        sat: LR(22) },
  22: { tue: INT(10, '5 × 1 km @ 4:40–4:50/km (2 min jog between)'),
        thu: EMP(10, 5),
        sat: LR(27, 8, '27 km: 19 km easy, then 8 km @ 5:25/km race pace. Practise race fuelling: a gel every 30–40 min.') },
  23: { tue: THR(12, '3 × 12 min @ 5:00–5:10/km (2 min jog between)'),
        thu: E(9),
        sat: LR(30, 0, '30 km easy, 6:05–6:45/km. Your first 30: be patient, fuel every 30–40 min.') },
  24: { tue: INT(10, '3 × 2 km @ 4:50–4:55/km (3 min jog between)'),
        thu: E(7),
        sat: LR(20, 12, '20 km: 4 km easy, 12 km @ 5:25/km race pace, 4 km easy. Recovery week otherwise.') },
  25: { tue: THR(9, '4 × 1 km @ 5:05/km, your half marathon pace (1 min jog between). Sharpening, not tiring'),
        thu: ES(6, 'Keep it short: half marathon on Saturday.'),
        sat: TEST('HALF MARATHON TEST', 24, 'A half marathon race if there is one this weekend, otherwise a solo time trial. 2 km easy warm-up, then 21.1 km: start at 5:10/km, settle to 5:05 after km 5, push the last 5 km if you can. Sub-3:50 benchmark: 1:48 or faster. Log only the 21.1 km so the marathon predictor uses it.', 122) },
  26: { tue: E(8, 'Recovery after the half: very easy, Z1–Z2 only.'),
        thu: EMP(10, 5),
        sat: LR(30) },
  27: { tue: INT(11, '6 × 1 km @ 4:40–4:50/km (2 min jog between)'),
        thu: E(8),
        sat: LR(24, 16, '24 km: 4 km easy, 16 km @ 5:25/km race pace, 4 km easy. The key marathon session: race fuelling and race shoes.') },
  28: { tue: THR(12, '2 × 4 km @ 5:00–5:10/km (3 min jog between)'),
        thu: E(8),
        sat: LR(32, 0, '32 km easy, 6:05–6:45/km. Dress rehearsal: race breakfast, race kit, shoes and gels exactly as on 9 May.') },
  // ---------- TAPER (W29–31) ----------
  29: { tue: INT(10, '5 × 1 km @ 4:40–4:50/km (2 min jog between)'),
        thu: E(8),
        sat: LR(22, 10, '22 km: 6 km easy, 10 km @ 5:25/km race pace, 6 km easy.') },
  30: { tue: THR(9, '3 × 2 km @ 5:05–5:10/km (2 min jog between)'),
        thu: E(7),
        sat: LR(14, 5, '14 km: 9 km easy, last 5 km @ 5:25/km race pace. Legs should feel springy now.') },
  31: { tue: { type: 'run', subtype: 'racepace', title: 'RACE PACE', plannedDistance: 7, plannedTime: 40, description: '2 km easy, 3 × 1 km @ 5:25/km race pace (2 min jog between), 2 km easy. Lock in the feel of race pace.', zone: 'Z3', goalPaceKm: 3 },
        thu: ES(5, 'Very easy. Stay loose.'),
        sat: RST('Rest, or 15 min shakeout jog. Pin your bib, lay out kit and gels, carb-load, sleep early.') },
};

function getPhase(w) {
  if (w <= 8) return 'base';
  if (w <= 18) return 'build';
  if (w <= 28) return 'peak';
  return 'taper';
}

function getWeekStart(w) {
  const s = new Date(START_DATE + 'T00:00:00');
  s.setDate(s.getDate() + (w - 1) * 7);
  return s;
}

function formatDate(d) {
  const x = typeof d === 'string' ? new Date(d + 'T00:00:00') : d;
  const y = x.getFullYear();
  const m = String(x.getMonth() + 1).padStart(2, '0');
  const day = String(x.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatDateDisplay(d) {
  const x = typeof d === 'string' ? new Date(d + 'T00:00:00') : d;
  return x.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
}

function getDayName(d) {
  const x = typeof d === 'string' ? new Date(d + 'T00:00:00') : d;
  return x.toLocaleDateString('en-GB', { weekday: 'short' }).toUpperCase();
}

function getCurrentWeekNumber() {
  const t = new Date();
  t.setHours(0, 0, 0, 0);
  const s = new Date(START_DATE + 'T00:00:00');
  const diff = Math.floor((t - s) / (1000 * 60 * 60 * 24));
  return Math.max(1, Math.min(TOTAL_WEEKS, Math.floor(diff / 7) + 1));
}

const REST = (description) => ({ type: 'rest', subtype: 'rest', title: 'REST', plannedDistance: 0, plannedTime: 0, description, zone: '-' });

function getTuesdayWorkout(weekNum) {
  const t = TUESDAY[weekNum - 1];
  if (t.k === 'easy') {
    return { type: 'run', subtype: 'easy', title: 'EASY RUN', plannedDistance: t.d, plannedTime: Math.round(t.d * 6.6), description: 'Easy pace 6:20–6:50/km. Conversational, stay in Z2.', zone: 'Z2' };
  }
  if (t.k === 'strides') {
    return { type: 'run', subtype: 'easy', title: 'EASY + STRIDES', plannedDistance: t.d, plannedTime: Math.round(t.d * 6.5), description: `${t.d} km easy (6:20–6:50/km), then 6 × 20 s strides: quick and relaxed, not a sprint. Walk back between each.`, zone: 'Z2' };
  }
  const titles = { fartlek: 'FARTLEK', intervals: 'INTERVALS', tempo: 'TEMPO', racepace: 'RACE PACE' };
  const zones = { fartlek: 'Z4', intervals: 'Z5', tempo: 'Z4', racepace: 'Z3' };
  return { type: 'run', subtype: t.k, title: titles[t.k], plannedDistance: t.d, plannedTime: Math.round(t.d * 6.0), description: t.txt, zone: zones[t.k] };
}

function getThursdayWorkout(weekNum) {
  const d = THURSDAY_EASY[weekNum - 1];
  if (!d) return REST('Rest. 2 runs/week in October.');
  if (weekNum === TOTAL_WEEKS) {
    return { type: 'run', subtype: 'easy', title: 'EASY + STRIDES', plannedDistance: d, plannedTime: 26, description: 'Very easy 4 km + 4 × 20 s strides. Stay loose.', zone: 'Z2' };
  }
  return { type: 'run', subtype: 'easy', title: 'EASY RUN', plannedDistance: d, plannedTime: Math.round(d * 6.6), description: 'Easy pace 6:20–6:50/km. Recovery run, keep it truly easy.', zone: 'Z2' };
}

function getSaturdayWorkout(weekNum) {
  if (weekNum === TOTAL_WEEKS) return REST('Rest, or an optional 15 min shakeout jog. Prepare gear, hydrate, sleep early.');
  const distance = LONG_RUNS[weekNum - 1];
  const goalPace = GOAL_PACE_KM[weekNum - 1];
  const time = Math.round(distance * (goalPace > 0 ? 6.3 : 6.6));
  const description = goalPace > 0
    ? `Easy pace, with ${goalPace} km @ 5:41/km race pace in the second half`
    : 'Easy pace (6:20–6:50/km). Practise fuelling on runs over 90 min.';
  return { type: 'run', subtype: 'long', title: 'LONG RUN', plannedDistance: distance, plannedTime: time, description, zone: goalPace > 0 ? 'Z3' : 'Z2', goalPaceKm: goalPace };
}

function getRaceDayWorkout() {
  return { type: 'race', subtype: 'marathon', title: 'RACE DAY', plannedDistance: 42.2, plannedTime: 229, description: 'COPENHAGEN MARATHON. Goal: sub-3:50 @ 5:25/km (target 3:48). First 5 km at 5:30, then lock in 5:25. Execute your plan.', zone: 'Z3' };
}

function generateWeekWorkouts(weekNum) {
  const phase = getPhase(weekNum);
  const v2 = weekNum >= V2_FROM_WEEK ? V2_WEEKS[weekNum] : null;
  const weekStart = getWeekStart(weekNum);
  const workouts = [];
  for (let i = 0; i < 7; i++) {
    const date = new Date(weekStart);
    date.setDate(date.getDate() + i);
    const dateStr = formatDate(date);
    let workout;
    if (i === 1) workout = v2 ? v2.tue : getTuesdayWorkout(weekNum);          // Tuesday: quality / easy
    else if (i === 3) workout = v2 ? v2.thu : getThursdayWorkout(weekNum);    // Thursday: easy (from November)
    else if (i === 5) workout = v2 ? v2.sat : getSaturdayWorkout(weekNum);    // Saturday: long run
    else if (i === 6 && dateStr === RACE_DATE) workout = getRaceDayWorkout();
    else workout = REST(i === 0 ? 'Rest. Light walk or mobility if you feel like it.' : 'Rest. Recovery is where the fitness is built.');
    workouts.push({ ...workout, date: dateStr, day: getDayName(date), weekNum, phase });
  }
  return workouts;
}

function generateFullPlan() {
  const weeks = [];
  for (let w = 1; w <= TOTAL_WEEKS; w++) {
    weeks.push({ weekNum: w, phase: getPhase(w), startDate: formatDate(getWeekStart(w)), workouts: generateWeekWorkouts(w) });
  }
  return weeks;
}

// ============================================================
// STORAGE
// ============================================================

function saveLog(date, data) {
  try { localStorage.setItem(`workout:${date}`, JSON.stringify(data)); return true; }
  catch (e) { console.error(e); return false; }
}
function deleteLog(date) {
  try { localStorage.removeItem(`workout:${date}`); return true; } catch { return false; }
}
function listAllLogs() {
  try {
    const logs = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith('workout:')) {
        try {
          const val = JSON.parse(localStorage.getItem(key));
          logs.push({ date: key.replace('workout:', ''), ...val });
        } catch {}
      }
    }
    return logs;
  } catch { return []; }
}
function saveWeight(date, kg) {
  try { localStorage.setItem(`weight:${date}`, JSON.stringify({ kg })); return true; } catch { return false; }
}
function listAllWeights() {
  try {
    const weights = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith('weight:')) {
        try {
          const val = JSON.parse(localStorage.getItem(key));
          weights.push({ date: key.replace('weight:', ''), ...val });
        } catch {}
      }
    }
    return weights.sort((a, b) => a.date.localeCompare(b.date));
  } catch { return []; }
}

// One-time cleanup per device: removes old test entries dated before the plan start.
// Runs logged from START_DATE onwards are kept.
const DATA_VERSION = 'pre-plan-cleanup-2026-10-17';

function resetAllData() {
  try {
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && (key.startsWith('workout:') || key.startsWith('weight:'))) keys.push(key);
    }
    keys.forEach((k) => localStorage.removeItem(k));
    return true;
  } catch { return false; }
}

function runOneTimeReset() {
  try {
    if (localStorage.getItem('dataVersion') !== DATA_VERSION) {
      const old = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key) continue;
        const [kind, date] = key.split(':');
        if ((kind === 'workout' || kind === 'weight') && date && date < START_DATE) old.push(key);
      }
      old.forEach((k) => localStorage.removeItem(k));
      localStorage.setItem('dataVersion', DATA_VERSION);
    }
  } catch {}
}

// ============================================================
// SHOES
// ============================================================

// Runs logged before shoe tracking existed have no shoeId and count for this pair.
const LEGACY_SHOE_ID = 'asics-nimbus-28';
const DEFAULT_SHOES = [
  { id: LEGACY_SHOE_ID, name: 'ASICS Gel-Nimbus 28', startKm: 53, limitKm: 700, retired: false, isDefault: true },
];

function loadShoes() {
  try {
    const raw = localStorage.getItem('shoes');
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr) && arr.length) return arr;
    }
    localStorage.setItem('shoes', JSON.stringify(DEFAULT_SHOES));
  } catch {}
  return DEFAULT_SHOES;
}

function saveShoes(list) {
  try { localStorage.setItem('shoes', JSON.stringify(list)); return true; } catch { return false; }
}

function stripShoe({ runs, loggedKm, totalKm, pct, lastUsed, ...s }) { return s; }

function ensureDefaultShoe(list) {
  if (list.some((s) => s.isDefault && !s.retired)) return list;
  const first = list.find((s) => !s.retired);
  return list.map((s) => ({ ...s, isDefault: first ? s.id === first.id : false }));
}

function getDefaultShoeId(shoes) {
  const d = shoes.find((s) => s.isDefault && !s.retired) || shoes.find((s) => !s.retired);
  return d ? d.id : null;
}

function logShoeId(l) { return l.shoeId || LEGACY_SHOE_ID; }

function shoeStats(shoes, logs) {
  return shoes.map((s) => {
    const ls = logs.filter((l) => (l.type === 'run' || l.type === 'race') && l.completed !== false && l.distance > 0 && logShoeId(l) === s.id);
    const loggedKm = ls.reduce((t, l) => t + l.distance, 0);
    const totalKm = (s.startKm || 0) + loggedKm;
    return {
      ...s,
      runs: ls.length,
      loggedKm,
      totalKm,
      pct: s.limitKm > 0 ? (totalKm / s.limitKm) * 100 : 0,
      lastUsed: ls.length ? ls.map((l) => l.date).sort().pop() : null,
    };
  });
}

// ============================================================
// UTILITIES
// ============================================================

function parsePace(d, t) {
  if (!d || !t || d <= 0) return null;
  const sec = (t * 60) / d;
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function paceToSec(p) {
  if (!p) return null;
  const [m, s] = p.split(':').map(Number);
  return m * 60 + (s || 0);
}

function isToday(d) { return d === formatDate(new Date()); }

function secToPace(sec) {
  if (!sec || !isFinite(sec)) return '–';
  let m = Math.floor(sec / 60);
  let s = Math.round(sec % 60);
  if (s === 60) { m += 1; s = 0; }
  return `${m}:${String(s).padStart(2, '0')}`;
}

function minToHM(min) {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
}

function minToClock(min) {
  const total = Math.round(min * 60);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

const GOAL_MIN = 230;           // sub-3:50
const EASY_FLOOR_SEC = 365;     // easy runs should be 6:05/km or slower

const SESSION_TYPES = [
  { id: 'easy',      label: 'EASY',      target: 'target 6:05–6:45' },
  { id: 'long',      label: 'LONG RUN',  target: 'target 6:05–6:45 (+ race-pace km)' },
  { id: 'test',      label: 'TEST',      target: '10 km / half marathon tests' },
  { id: 'tempo',     label: 'TEMPO',     target: 'whole session incl. warm-up' },
  { id: 'intervals', label: 'INTERVALS', target: 'whole session incl. warm-up' },
  { id: 'fartlek',   label: 'FARTLEK',   target: 'whole session incl. warm-up' },
  { id: 'racepace',  label: 'RACE PACE', target: 'whole session' },
];

const PLAN_MONTHS = ['2026-10', '2026-11', '2026-12', '2027-01', '2027-02', '2027-03', '2027-04', '2027-05'];

function computeStats(plan, logs) {
  const today = formatDate(new Date());
  const logByDate = {};
  logs.forEach((l) => { logByDate[l.date] = l; });

  const runLogs = logs
    .filter((l) => (l.type === 'run' || l.type === 'race') && l.completed !== false && l.distance > 0)
    .sort((a, b) => a.date.localeCompare(b.date));

  const totalKm = runLogs.reduce((s, l) => s + l.distance, 0);
  const timedLogs = runLogs.filter((l) => l.duration > 0);
  const timedKm = timedLogs.reduce((s, l) => s + l.distance, 0);
  const totalMin = timedLogs.reduce((s, l) => s + l.duration, 0);
  const avgPaceSec = timedKm > 0 ? (totalMin * 60) / timedKm : null;
  const longest = runLogs.reduce((b, l) => (!b || l.distance > b.distance ? l : b), null);
  const fastest = timedLogs.filter((l) => l.distance >= 5)
    .reduce((b, l) => (!b || l.duration / l.distance < b.duration / b.distance ? l : b), null);

  // Plan adherence (only sessions already due; today counts once logged)
  const allPlanned = plan.flatMap((w) => w.workouts).filter((w) => w.type !== 'rest');
  const due = allPlanned.filter((w) => w.date < today || (w.date === today && logByDate[w.date]?.completed));
  const done = due.filter((w) => logByDate[w.date]?.completed);
  const missed = due.filter((w) => !logByDate[w.date]?.completed);
  const plannedKmDue = due.reduce((s, w) => s + w.plannedDistance, 0);
  const doneKmOnPlan = done.reduce((s, w) => s + (logByDate[w.date]?.distance || 0), 0);

  let streak = 0;
  for (let i = due.length - 1; i >= 0; i--) {
    if (logByDate[due[i].date]?.completed) streak += 1; else break;
  }

  // This week
  const wkNum = getCurrentWeekNumber();
  const wk = plan.find((w) => w.weekNum === wkNum) || plan[0];
  const wkRuns = wk.workouts.filter((w) => w.type !== 'rest');
  const thisWeek = {
    weekNum: wk.weekNum,
    plannedKm: wkRuns.reduce((s, w) => s + w.plannedDistance, 0),
    doneKm: wkRuns.reduce((s, w) => s + (logByDate[w.date]?.completed ? (logByDate[w.date].distance || 0) : 0), 0),
    plannedRuns: wkRuns.length,
    doneRuns: wkRuns.filter((w) => logByDate[w.date]?.completed).length,
  };

  // Weekly totals
  const weekKm = plan.map((week) => ({
    weekNum: week.weekNum,
    km: week.workouts.reduce((s, w) => {
      const l = logByDate[w.date];
      return s + (l && l.completed !== false ? (l.distance || 0) : 0);
    }, 0),
  }));
  const biggestWeek = weekKm.reduce((b, w) => (w.km > (b?.km || 0) ? w : b), null);

  // Last 4 weeks vs previous 4 weeks
  const daysAgo = (n) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - n); return formatDate(d); };
  const d28 = daysAgo(28), d56 = daysAgo(56);
  const last4 = runLogs.filter((l) => l.date > d28 && l.date <= today).reduce((s, l) => s + l.distance, 0);
  const prev4 = runLogs.filter((l) => l.date > d56 && l.date <= d28).reduce((s, l) => s + l.distance, 0);

  // Monthly
  const monthly = PLAN_MONTHS.map((m) => {
    const ls = runLogs.filter((l) => l.date.startsWith(m));
    const planned = allPlanned.filter((w) => w.date.startsWith(m)).reduce((s, w) => s + w.plannedDistance, 0);
    const label = new Date(m + '-01T00:00:00').toLocaleDateString('en-GB', { month: 'short' }).toUpperCase();
    return { month: m, label, km: ls.reduce((s, l) => s + l.distance, 0), runs: ls.length, planned };
  });

  // Pace by session type
  const byType = SESSION_TYPES.map((t) => {
    const ls = timedLogs.filter((l) => l.subtype === t.id);
    const km = ls.reduce((s, l) => s + l.distance, 0);
    const min = ls.reduce((s, l) => s + l.duration, 0);
    return { ...t, count: ls.length, km, paceSec: km > 0 ? (min * 60) / km : null };
  }).filter((t) => t.count > 0);

  const easyLogs = timedLogs.filter((l) => l.subtype === 'easy');
  const easyOnTarget = easyLogs.filter((l) => (l.duration * 60) / l.distance >= EASY_FLOOR_SEC).length;

  // Race prediction (Riegel) from the best run of 5 km+ in the last 6 weeks
  const d42 = daysAgo(42);
  const candidates = timedLogs.filter((l) => l.distance >= 5 && l.date > d42 && l.subtype !== 'marathon');
  let prediction = null;
  candidates.forEach((l) => {
    const t = l.duration * Math.pow(42.195 / l.distance, 1.06);
    if (!prediction || t < prediction.min) prediction = { min: t, from: l };
  });

  // Time in each HR zone
  const zoneMin = HR_ZONES.map((z) => ({
    ...z,
    min: timedLogs.filter((l) => l.zone === z.id).reduce((s, l) => s + l.duration, 0),
    runs: timedLogs.filter((l) => l.zone === z.id).length,
  }));
  const zoneTotal = zoneMin.reduce((s, z) => s + z.min, 0);
  const easyZoneMin = zoneMin.filter((z) => z.id === 'Z1' || z.id === 'Z2').reduce((s, z) => s + z.min, 0);

  return {
    runCount: runLogs.length, totalKm, totalMin, avgPaceSec, longest, fastest,
    dueCount: due.length, doneCount: done.length, missedCount: missed.length, plannedKmDue, doneKmOnPlan, streak,
    thisWeek, biggestWeek, last4, prev4, monthly, byType,
    easyCount: easyLogs.length, easyOnTarget, prediction,
    zoneMin, zoneTotal, easyZoneMin,
  };
}

function isPast(d) { return d < formatDate(new Date()); }

// ============================================================
// ZONE BADGE
// ============================================================

function ZoneBadge({ zone, size = 'sm', filled = false }) {
  if (!zone || zone === '-') return null;
  const data = getZoneData(zone);
  if (!data) return null;
  const px = size === 'lg' ? 'px-3 py-1.5 text-sm' : size === 'md' ? 'px-2.5 py-1 text-xs' : 'px-2 py-0.5 text-[10px]';
  return (
    <span
      className={`inline-block rounded-sm ${px}`}
      style={{
        backgroundColor: filled ? data.color : data.color + '20',
        color: filled ? C.bg : data.color,
        border: filled ? 'none' : `1px solid ${data.color}50`,
        fontFamily: 'Oswald, sans-serif',
        letterSpacing: '0.15em',
        fontWeight: 600,
      }}
    >
      {zone}
    </span>
  );
}

function PhaseBadge({ phase }) {
  const data = PHASE_DATA[phase];
  return (
    <span
      className="inline-block px-2.5 py-1 rounded-sm text-xs"
      style={{
        backgroundColor: data.color + '20',
        color: data.color,
        border: `1px solid ${data.color}50`,
        fontFamily: 'Oswald, sans-serif',
        letterSpacing: '0.2em',
        fontWeight: 600,
      }}
    >
      {data.name}
    </span>
  );
}

function WorkoutIcon({ type, size = 18 }) {
  if (type === 'run') return <Footprints size={size} style={{ color: C.run }} />;
  if (type === 'race') return <Trophy size={size} style={{ color: C.race }} />;
  return <Moon size={size} style={{ color: C.rest }} />;
}

// ============================================================
// STAT CARD (BIGGER, CLEANER)
// ============================================================

function StatCard({ label, value, unit, accent, sub }) {
  return (
    <div
      className="rounded-xl p-5"
      style={{ backgroundColor: C.surface, border: `1px solid ${C.border}` }}
    >
      <div
        className="text-[11px] tracking-widest mb-2"
        style={{ color: C.textMuted, fontFamily: 'Oswald, sans-serif', letterSpacing: '0.2em', fontWeight: 500 }}
      >
        {label}
      </div>
      <div className="flex items-baseline gap-1.5">
        <span
          className="leading-none"
          style={{
            color: accent || C.text,
            fontFamily: 'Oswald, sans-serif',
            fontWeight: 600,
            fontSize: '2.75rem',
          }}
        >
          {value}
        </span>
        {unit && (
          <span
            className="text-base"
            style={{ color: C.textDim, fontFamily: 'JetBrains Mono, monospace' }}
          >
            {unit}
          </span>
        )}
      </div>
      {sub && (
        <div
          className="text-xs mt-1.5"
          style={{ color: C.textMuted, fontFamily: 'JetBrains Mono, monospace' }}
        >
          {sub}
        </div>
      )}
    </div>
  );
}

const SECTION_TITLE = { color: C.textMuted, fontFamily: 'Oswald, sans-serif', letterSpacing: '0.25em', fontWeight: 600 };

function Section({ title, right, children }) {
  return (
    <div className="rounded-xl p-4" style={{ backgroundColor: C.surface, border: `1px solid ${C.border}` }}>
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-[11px] tracking-widest" style={SECTION_TITLE}>{title}</h3>
        {right}
      </div>
      {children}
    </div>
  );
}

function MiniStat({ label, value, unit, sub, color }) {
  return (
    <div className="rounded-xl p-4" style={{ backgroundColor: C.surface, border: `1px solid ${C.border}` }}>
      <div className="text-[10px] tracking-widest mb-1.5" style={{ color: C.textMuted, fontFamily: 'Oswald, sans-serif', letterSpacing: '0.2em', fontWeight: 500 }}>
        {label}
      </div>
      <div className="flex items-baseline gap-1">
        <span className="leading-none" style={{ color: color || C.text, fontFamily: 'Oswald, sans-serif', fontWeight: 600, fontSize: '1.9rem' }}>{value}</span>
        {unit && <span className="text-xs" style={{ color: C.textDim, fontFamily: 'JetBrains Mono, monospace' }}>{unit}</span>}
      </div>
      {sub && <div className="text-[10px] mt-1.5" style={{ color: C.textMuted, fontFamily: 'JetBrains Mono, monospace' }}>{sub}</div>}
    </div>
  );
}

function StatRow({ label, sub, value, color }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2" style={{ borderTop: `1px solid ${C.border}` }}>
      <div className="min-w-0">
        <div className="text-xs" style={{ color: C.textDim, fontFamily: 'Oswald, sans-serif', letterSpacing: '0.1em' }}>{label}</div>
        {sub && <div className="text-[10px] mt-0.5" style={{ color: C.textMuted, fontFamily: 'JetBrains Mono, monospace' }}>{sub}</div>}
      </div>
      <div className="text-sm flex-shrink-0 text-right" style={{ color: color || C.text, fontFamily: 'JetBrains Mono, monospace', fontWeight: 600 }}>{value}</div>
    </div>
  );
}

function Bar100({ pct, color }) {
  return (
    <div className="h-2 rounded-full overflow-hidden" style={{ backgroundColor: C.bg }}>
      <div className="h-full transition-all" style={{ width: `${Math.max(0, Math.min(100, pct))}%`, backgroundColor: color || C.primary, borderRadius: 8 }} />
    </div>
  );
}

function ResetData({ onReset }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <Section title="DATA">
      <div className="text-xs mb-3 leading-relaxed" style={{ color: C.textMuted }}>
        Deletes every logged run and weight entry on this device. The plan and your shoes stay (shoe totals go back to their starting km).
      </div>
      <button
        onClick={() => { if (armed) { resetAllData(); setArmed(false); onReset(); } else setArmed(true); }}
        className="w-full rounded-xl"
        style={{
          height: 48,
          backgroundColor: armed ? C.danger : C.danger + '15',
          border: `1px solid ${C.danger}60`,
          color: armed ? C.text : C.danger,
          fontFamily: 'Oswald, sans-serif', letterSpacing: '0.2em', fontWeight: 600, fontSize: 12,
        }}
      >
        {armed ? 'TAP AGAIN TO DELETE EVERYTHING' : 'RESET ALL DATA'}
      </button>
    </Section>
  );
}

function shoeColor(shoe) {
  if (shoe.retired) return C.textMuted;
  if (shoe.pct >= 100) return C.danger;
  if (shoe.pct >= 80) return C.warn;
  return C.primary;
}

function ShoeRow({ shoe, onClick }) {
  const color = shoeColor(shoe);
  const left = shoe.limitKm - shoe.totalKm;
  return (
    <button onClick={onClick} className="w-full text-left py-3" style={{ borderTop: `1px solid ${C.border}` }}>
      <div className="flex items-center justify-between gap-3 mb-1.5">
        <div className="flex items-center gap-2 min-w-0">
          <span className="truncate" style={{ color: shoe.retired ? C.textDim : C.text, fontFamily: 'Oswald, sans-serif', fontWeight: 600, letterSpacing: '0.04em' }}>
            {shoe.name}
          </span>
          {shoe.isDefault && !shoe.retired && (
            <span className="text-[9px] px-1.5 py-0.5 rounded-sm flex-shrink-0" style={{ color: C.primary, border: `1px solid ${C.primary}50`, fontFamily: 'Oswald, sans-serif', letterSpacing: '0.15em' }}>
              DEFAULT
            </span>
          )}
        </div>
        <span className="flex-shrink-0" style={{ color, fontFamily: 'Oswald, sans-serif', fontWeight: 600, fontSize: '1.4rem' }}>
          {shoe.totalKm.toFixed(1)}
          <span className="text-xs" style={{ color: C.textDim, fontFamily: 'JetBrains Mono, monospace' }}> / {shoe.limitKm} km</span>
        </span>
      </div>
      <Bar100 pct={shoe.pct} color={color} />
      <div className="flex justify-between gap-2 text-[10px] mt-1.5" style={{ color: C.textMuted, fontFamily: 'JetBrains Mono, monospace' }}>
        <span>{shoe.runs} {shoe.runs === 1 ? 'run' : 'runs'} logged · {shoe.startKm} km before</span>
        <span style={{ color }}>{shoe.retired ? 'RETIRED' : left <= 0 ? 'REPLACE NOW' : `${left.toFixed(0)} km left`}</span>
      </div>
    </button>
  );
}

const MODAL_LABEL = { color: C.textDim, fontFamily: 'Oswald, sans-serif', letterSpacing: '0.1em' };
const MODAL_INPUT = { height: 52, backgroundColor: C.bg, border: `1px solid ${C.borderLight}`, color: C.text, fontFamily: 'JetBrains Mono, monospace' };

function ShoeModal({ shoe, shoes, onClose, onSaved }) {
  const isNew = !shoe;
  const [name, setName] = useState(shoe?.name ?? '');
  const [startKm, setStartKm] = useState(String(shoe?.startKm ?? 0));
  const [limitKm, setLimitKm] = useState(String(shoe?.limitKm ?? 700));
  const [isDefault, setIsDefault] = useState(shoe ? !!shoe.isDefault : true);
  const [retired, setRetired] = useState(!!shoe?.retired);
  const [armDelete, setArmDelete] = useState(false);
  const canSave = name.trim().length > 0;
  const canDelete = !isNew && shoe.runs === 0;

  function handleSave() {
    if (!canSave) return;
    const fields = {
      name: name.trim(),
      startKm: Math.max(0, parseFloat(startKm) || 0),
      limitKm: Math.max(1, parseFloat(limitKm) || 700),
      retired,
      isDefault: isDefault && !retired,
    };
    let list = shoes.map(stripShoe);
    const id = isNew ? `shoe-${Date.now()}` : shoe.id;
    if (isNew) list.push({ id, ...fields });
    else list = list.map((s) => (s.id === id ? { ...s, ...fields } : s));
    if (fields.isDefault) list = list.map((s) => ({ ...s, isDefault: s.id === id }));
    saveShoes(ensureDefaultShoe(list));
    onSaved();
  }

  function handleDelete() {
    if (!armDelete) { setArmDelete(true); return; }
    saveShoes(ensureDefaultShoe(shoes.map(stripShoe).filter((s) => s.id !== shoe.id)));
    onSaved();
  }

  const toggle = (on) => ({
    height: 48,
    backgroundColor: on ? C.primary + '20' : C.bg,
    border: `1px solid ${on ? C.primary : C.borderLight}`,
    color: on ? C.primary : C.textDim,
    fontFamily: 'Oswald, sans-serif', letterSpacing: '0.15em', fontWeight: 600, fontSize: 12,
  });

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center" style={{ backgroundColor: 'rgba(0,0,0,0.85)' }} onClick={onClose}>
      <div className="w-full sm:max-w-sm sm:rounded-2xl overflow-hidden" style={{ backgroundColor: C.surface, border: `1px solid ${C.borderLight}` }} onClick={(e) => e.stopPropagation()}>
        <div className="px-5 py-4 flex items-center justify-between" style={{ borderBottom: `1px solid ${C.border}` }}>
          <h3 className="text-xl" style={{ color: C.text, fontFamily: 'Oswald, sans-serif', fontWeight: 600, letterSpacing: '0.08em' }}>
            {isNew ? 'ADD SHOES' : 'EDIT SHOES'}
          </h3>
          <button onClick={onClose} className="flex items-center justify-center" style={{ width: 44, height: 44 }}>
            <X size={22} style={{ color: C.textDim }} />
          </button>
        </div>

        <div className="px-5 py-5 space-y-4">
          <div>
            <label className="text-xs block mb-1.5" style={MODAL_LABEL}>NAME</label>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Nike Pegasus 42" className="w-full px-4 rounded-xl" style={MODAL_INPUT} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs block mb-1.5" style={MODAL_LABEL}>KM ALREADY RUN</label>
              <input type="number" step="0.1" value={startKm} onChange={(e) => setStartKm(e.target.value)} className="w-full px-4 rounded-xl" style={MODAL_INPUT} />
            </div>
            <div>
              <label className="text-xs block mb-1.5" style={MODAL_LABEL}>REPLACE AT (KM)</label>
              <input type="number" value={limitKm} onChange={(e) => setLimitKm(e.target.value)} className="w-full px-4 rounded-xl" style={MODAL_INPUT} />
            </div>
          </div>
          <div className="text-[11px] leading-relaxed" style={{ color: C.textMuted }}>
            KM ALREADY RUN is distance done before you started logging these shoes here. Runs you log are added on top.
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => setIsDefault(!isDefault)} className="rounded-xl" style={toggle(isDefault && !retired)} disabled={retired}>
              {isDefault && !retired ? '✓ DEFAULT' : 'SET DEFAULT'}
            </button>
            {!isNew && (
              <button onClick={() => setRetired(!retired)} className="rounded-xl" style={toggle(retired)}>
                {retired ? '✓ RETIRED' : 'RETIRE'}
              </button>
            )}
          </div>
          {canDelete && (
            <button onClick={handleDelete} className="w-full rounded-xl" style={{ ...toggle(false), color: C.danger, border: `1px solid ${C.danger}60`, backgroundColor: armDelete ? C.danger + '25' : C.bg }}>
              {armDelete ? 'TAP AGAIN TO DELETE' : 'DELETE THESE SHOES'}
            </button>
          )}
        </div>

        <div className="px-5 py-4 flex gap-2" style={{ borderTop: `1px solid ${C.border}`, backgroundColor: C.surfaceLight }}>
          <button onClick={onClose} className="flex-1 rounded-xl" style={{ height: 52, backgroundColor: C.bg, border: `1px solid ${C.borderLight}`, color: C.textDim, fontFamily: 'Oswald, sans-serif', letterSpacing: '0.2em', fontWeight: 600 }}>
            CANCEL
          </button>
          <button onClick={handleSave} disabled={!canSave} className="flex-1 rounded-xl" style={{ height: 52, backgroundColor: C.primary, color: C.bg, fontFamily: 'Oswald, sans-serif', fontWeight: 700, letterSpacing: '0.2em', opacity: canSave ? 1 : 0.4 }}>
            SAVE
          </button>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// LOG MODAL (WITH HR ZONE SELECTOR)
// ============================================================

function LogModal({ workout, existingLog, shoes = [], onClose, onSave, onDelete }) {
  const isRun = workout.type === 'run' || workout.type === 'race';
  const [distance, setDistance] = useState(existingLog?.distance ?? (isRun ? workout.plannedDistance : ''));
  const [duration, setDuration] = useState(existingLog?.duration ?? (workout.plannedTime || ''));
  const [notes, setNotes] = useState(existingLog?.notes ?? '');
  const [completed, setCompleted] = useState(existingLog?.completed ?? true);
  const [zone, setZone] = useState(existingLog?.zone ?? (isRun ? workout.zone : null));
  const [saving, setSaving] = useState(false);
  const [shoeId, setShoeId] = useState(existingLog ? logShoeId(existingLog) : getDefaultShoeId(shoes));
  const shoeOptions = shoes.filter((s) => !s.retired || s.id === shoeId);

  const pace = useMemo(() => {
    if (isRun) return parsePace(parseFloat(distance), parseFloat(duration));
    return null;
  }, [distance, duration, isRun]);

  function handleSave() {
    setSaving(true);
    const data = {
      completed,
      notes,
      loggedAt: new Date().toISOString(),
      type: workout.type,
      subtype: workout.subtype,
      ...(isRun ? { distance: parseFloat(distance) || 0, duration: parseFloat(duration) || 0, pace, zone, shoeId } : {}),
    };
    const ok = saveLog(workout.date, data);
    setSaving(false);
    if (ok) onSave();
  }

  function handleDelete() {
    if (!confirm('Delete this log entry?')) return;
    deleteLog(workout.date);
    onDelete();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center"
      style={{ backgroundColor: 'rgba(0,0,0,0.85)' }}
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md sm:rounded-2xl overflow-hidden flex flex-col"
        style={{
          backgroundColor: C.surface,
          border: `1px solid ${C.borderLight}`,
          maxHeight: '92vh',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* HEADER */}
        <div
          className="px-5 pt-5 pb-4 flex items-start justify-between flex-shrink-0"
          style={{ borderBottom: `1px solid ${C.border}` }}
        >
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-2">
              <WorkoutIcon type={workout.type} size={16} />
              <span
                className="text-[11px] tracking-widest"
                style={{ color: C.textDim, fontFamily: 'Oswald, sans-serif', letterSpacing: '0.25em' }}
              >
                {workout.day} · {formatDateDisplay(workout.date).toUpperCase()}
              </span>
            </div>
            <h3
              className="text-2xl truncate"
              style={{ color: C.text, fontFamily: 'Oswald, sans-serif', fontWeight: 600, letterSpacing: '0.03em' }}
            >
              {workout.title}
            </h3>
          </div>
          <button
            onClick={onClose}
            className="flex items-center justify-center flex-shrink-0 -mr-2 -mt-2"
            style={{ width: 44, height: 44 }}
          >
            <X size={22} style={{ color: C.textDim }} />
          </button>
        </div>

        {/* SCROLLABLE CONTENT */}
        <div className="overflow-y-auto flex-1">
          {/* PLANNED */}
          <div className="px-5 py-4" style={{ borderBottom: `1px solid ${C.border}`, backgroundColor: C.surfaceLight }}>
            <div
              className="text-[10px] mb-2 tracking-widest"
              style={{ color: C.textMuted, fontFamily: 'Oswald, sans-serif', letterSpacing: '0.25em', fontWeight: 600 }}
            >
              PLANNED
            </div>
            <div className="text-sm mb-3 leading-relaxed" style={{ color: C.text, fontFamily: 'Manrope, sans-serif' }}>
              {workout.description}
            </div>
            <div className="flex items-center gap-3 flex-wrap">
              {workout.plannedDistance > 0 && (
                <span className="text-sm" style={{ fontFamily: 'JetBrains Mono, monospace', color: C.textDim }}>
                  {workout.plannedDistance} km
                </span>
              )}
              {workout.plannedTime > 0 && (
                <span className="text-sm" style={{ fontFamily: 'JetBrains Mono, monospace', color: C.textDim }}>
                  ~{workout.plannedTime} min
                </span>
              )}
              {workout.zone && workout.zone !== '-' && <ZoneBadge zone={workout.zone} size="md" />}
            </div>
          </div>

          {/* ACTUAL FORM */}
          <div className="px-5 py-5 space-y-4">
            <div
              className="text-[10px] tracking-widest"
              style={{ color: C.primary, fontFamily: 'Oswald, sans-serif', letterSpacing: '0.25em', fontWeight: 600 }}
            >
              ACTUAL
            </div>

            {isRun && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs block mb-1.5" style={{ color: C.textDim, fontFamily: 'Oswald, sans-serif', letterSpacing: '0.1em' }}>
                      DISTANCE
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        step="0.1"
                        value={distance}
                        onChange={(e) => setDistance(e.target.value)}
                        className="w-full px-4 rounded-xl text-2xl"
                        style={{
                          height: 56,
                          backgroundColor: C.bg,
                          border: `1px solid ${C.borderLight}`,
                          color: C.text,
                          fontFamily: 'JetBrains Mono, monospace',
                          paddingRight: 35,
                        }}
                      />
                      <span
                        className="absolute right-4 top-1/2 -translate-y-1/2 text-sm"
                        style={{ color: C.textMuted, fontFamily: 'JetBrains Mono, monospace' }}
                      >
                        km
                      </span>
                    </div>
                  </div>
                  <div>
                    <label className="text-xs block mb-1.5" style={{ color: C.textDim, fontFamily: 'Oswald, sans-serif', letterSpacing: '0.1em' }}>
                      TIME
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        step="0.1"
                        value={duration}
                        onChange={(e) => setDuration(e.target.value)}
                        className="w-full px-4 rounded-xl text-2xl"
                        style={{
                          height: 56,
                          backgroundColor: C.bg,
                          border: `1px solid ${C.borderLight}`,
                          color: C.text,
                          fontFamily: 'JetBrains Mono, monospace',
                          paddingRight: 45,
                        }}
                      />
                      <span
                        className="absolute right-4 top-1/2 -translate-y-1/2 text-sm"
                        style={{ color: C.textMuted, fontFamily: 'JetBrains Mono, monospace' }}
                      >
                        min
                      </span>
                    </div>
                  </div>
                </div>

                {pace && (
                  <div
                    className="rounded-xl px-4 py-3 flex items-center justify-between"
                    style={{ backgroundColor: C.bg, border: `1px solid ${C.primary}40` }}
                  >
                    <span
                      className="text-[10px] tracking-widest"
                      style={{ color: C.textMuted, fontFamily: 'Oswald, sans-serif', letterSpacing: '0.25em', fontWeight: 600 }}
                    >
                      AVG PACE
                    </span>
                    <span
                      className="text-2xl"
                      style={{ color: C.primary, fontFamily: 'JetBrains Mono, monospace', fontWeight: 600 }}
                    >
                      {pace}<span className="text-xs" style={{ color: C.textDim }}>/km</span>
                    </span>
                  </div>
                )}

                {/* HR ZONE SELECTOR */}
                <div>
                  <label className="text-xs block mb-2" style={{ color: C.textDim, fontFamily: 'Oswald, sans-serif', letterSpacing: '0.1em' }}>
                    HR ZONE (dominant)
                  </label>
                  <div className="grid grid-cols-5 gap-1.5">
                    {HR_ZONES.map((z) => {
                      const active = zone === z.id;
                      return (
                        <button
                          key={z.id}
                          onClick={() => setZone(active ? null : z.id)}
                          className="rounded-xl flex flex-col items-center justify-center"
                          style={{
                            height: 60,
                            backgroundColor: active ? z.color : C.bg,
                            border: `1px solid ${active ? z.color : C.borderLight}`,
                            color: active ? C.bg : z.color,
                            fontFamily: 'Oswald, sans-serif',
                            fontWeight: 700,
                            letterSpacing: '0.05em',
                          }}
                        >
                          <span className="text-base leading-none">{z.id}</span>
                          <span
                            className="text-[9px] mt-1"
                            style={{ opacity: 0.8, fontFamily: 'JetBrains Mono, monospace', fontWeight: 400 }}
                          >
                            {zoneRange(z)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* SHOES */}
                {shoeOptions.length > 0 && (
                  <div>
                    <label className="text-xs block mb-2" style={{ color: C.textDim, fontFamily: 'Oswald, sans-serif', letterSpacing: '0.1em' }}>
                      SHOES
                    </label>
                    <div className="space-y-1.5">
                      {shoeOptions.map((s) => {
                        const active = shoeId === s.id;
                        return (
                          <button
                            key={s.id}
                            onClick={() => setShoeId(s.id)}
                            className="w-full rounded-xl px-4 flex items-center justify-between gap-3"
                            style={{
                              height: 52,
                              backgroundColor: active ? C.primary + '20' : C.bg,
                              border: `1px solid ${active ? C.primary : C.borderLight}`,
                              color: active ? C.primary : C.textDim,
                            }}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <Footprints size={16} className="flex-shrink-0" />
                              <span className="truncate" style={{ fontFamily: 'Oswald, sans-serif', letterSpacing: '0.05em', fontWeight: 600 }}>{s.name}</span>
                            </span>
                            <span className="text-xs flex-shrink-0" style={{ fontFamily: 'JetBrains Mono, monospace' }}>
                              {s.totalKm.toFixed(0)} km
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}

            <div>
              <label className="text-xs block mb-1.5" style={{ color: C.textDim, fontFamily: 'Oswald, sans-serif', letterSpacing: '0.1em' }}>
                NOTES
              </label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={3}
                placeholder={workout.type === 'rest' ? 'How was the rest? Sleep, recovery...' : 'How did it feel? Weather, conditions, energy...'}
                className="w-full px-4 py-3 rounded-xl resize-none text-sm"
                style={{
                  backgroundColor: C.bg,
                  border: `1px solid ${C.borderLight}`,
                  color: C.text,
                  fontFamily: 'Manrope, sans-serif',
                }}
              />
            </div>

            <button
              onClick={() => setCompleted(!completed)}
              className="w-full rounded-xl flex items-center justify-center gap-2"
              style={{
                height: 52,
                backgroundColor: completed ? C.primary + '20' : C.bg,
                border: `1px solid ${completed ? C.primary : C.borderLight}`,
                color: completed ? C.primary : C.textDim,
                fontFamily: 'Oswald, sans-serif',
                letterSpacing: '0.15em',
                fontWeight: 600,
              }}
            >
              <Check size={18} />
              <span className="text-sm">{completed ? 'COMPLETED' : 'MARK COMPLETE'}</span>
            </button>
          </div>
        </div>

        {/* FOOTER ACTIONS (THUMB ZONE) */}
        <div
          className="px-5 py-4 flex gap-2 flex-shrink-0"
          style={{ borderTop: `1px solid ${C.border}`, backgroundColor: C.surfaceLight }}
        >
          {existingLog && (
            <button
              onClick={handleDelete}
              className="rounded-xl flex items-center justify-center flex-shrink-0"
              style={{
                width: 56,
                height: 56,
                backgroundColor: 'transparent',
                border: `1px solid ${C.danger}40`,
                color: C.danger,
              }}
            >
              <Trash2 size={20} />
            </button>
          )}
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex-1 rounded-xl"
            style={{
              height: 56,
              backgroundColor: C.primary,
              color: C.bg,
              fontFamily: 'Oswald, sans-serif',
              fontWeight: 700,
              letterSpacing: '0.2em',
              fontSize: '1rem',
            }}
          >
            {saving ? 'SAVING...' : (existingLog ? 'UPDATE' : 'SAVE')}
          </button>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// WORKOUT ROW (BIGGER, CLEANER)
// ============================================================

function WorkoutRow({ workout, log, onClick }) {
  const today = isToday(workout.date);
  const past = isPast(workout.date);
  const completed = log?.completed;
  const isRest = workout.type === 'rest';
  const day = new Date(workout.date + 'T00:00:00').getDate();
  const displayZone = log?.zone || (workout.type === 'run' || workout.type === 'race' ? workout.zone : null);

  return (
    <button
      onClick={onClick}
      className="w-full rounded-xl flex items-center gap-3 px-3 transition-colors text-left"
      style={{
        minHeight: 72,
        backgroundColor: today ? C.surfaceLight : C.surface,
        border: `1px solid ${today ? C.primary + '60' : C.border}`,
        opacity: isRest && !log ? 0.55 : 1,
      }}
    >
      {/* DATE COLUMN */}
      <div className="flex flex-col items-center justify-center flex-shrink-0" style={{ width: 40 }}>
        <div
          className="text-[10px] tracking-widest"
          style={{ color: today ? C.primary : C.textMuted, fontFamily: 'Oswald, sans-serif', letterSpacing: '0.15em', fontWeight: 600 }}
        >
          {workout.day}
        </div>
        <div
          className="leading-none mt-0.5"
          style={{ color: today ? C.primary : C.text, fontFamily: 'Oswald, sans-serif', fontWeight: 700, fontSize: '1.5rem' }}
        >
          {day}
        </div>
      </div>

      {/* ICON */}
      <div
        className="rounded-xl flex items-center justify-center flex-shrink-0"
        style={{
          width: 44,
          height: 44,
          backgroundColor:
            workout.type === 'run' ? C.run + '15' :
            workout.type === 'race' ? C.race + '15' :
            C.surfaceLight,
        }}
      >
        <WorkoutIcon type={workout.type} size={20} />
      </div>

      {/* CONTENT */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-0.5">
          <span
            className="truncate"
            style={{
              color: C.text,
              fontFamily: 'Oswald, sans-serif',
              fontWeight: 600,
              letterSpacing: '0.03em',
              fontSize: '0.95rem',
            }}
          >
            {workout.title}
          </span>
          {completed && (
            <div
              className="rounded-full flex items-center justify-center flex-shrink-0"
              style={{ width: 16, height: 16, backgroundColor: C.primary }}
            >
              <Check size={11} style={{ color: C.bg }} strokeWidth={3} />
            </div>
          )}
        </div>
        <div
          className="text-xs truncate"
          style={{ color: C.textMuted, fontFamily: 'JetBrains Mono, monospace' }}
        >
          {log ? (
            (workout.type === 'run' || workout.type === 'race') ?
              `${log.distance || 0} km · ${log.duration || 0} min · ${log.pace || '—'}/km` :
              log.notes ? 'noted' : 'logged'
          ) : (
            workout.plannedDistance > 0 ?
              `${workout.plannedDistance} km · ~${workout.plannedTime} min` :
              workout.plannedTime > 0 ? `~${workout.plannedTime} min` : 'recovery'
          )}
        </div>
      </div>

      {/* RIGHT INDICATORS */}
      <div className="flex-shrink-0 flex flex-col items-end gap-1">
        {displayZone && displayZone !== '-' && <ZoneBadge zone={displayZone} size="sm" filled={!!log?.zone} />}
        {past && !log && !isRest && (
          <div
            className="text-[9px] px-1.5 py-0.5 rounded-sm"
            style={{
              color: C.warn,
              border: `1px solid ${C.warn}50`,
              fontFamily: 'Oswald, sans-serif',
              letterSpacing: '0.15em',
              fontWeight: 600,
            }}
          >
            MISSED
          </div>
        )}
      </div>
    </button>
  );
}

// ============================================================
// DASHBOARD
// ============================================================

function Dashboard({ plan, logs, weights, shoes = [], onWorkoutClick }) {
  const currentWeekNum = getCurrentWeekNumber();
  const currentWeek = plan.find((w) => w.weekNum === currentWeekNum) || plan[0];
  const today = formatDate(new Date());
  const todayWorkout = currentWeek.workouts.find((w) => w.date === today);
  const todayLog = logs.find((l) => l.date === today);

  const totalLogged = logs.filter((l) => l.completed && l.type !== 'rest').length;
  const totalPlanned = plan.flatMap((w) => w.workouts)
    .filter((w) => (isPast(w.date) || isToday(w.date)) && w.type !== 'rest').length;
  const completionRate = totalPlanned > 0 ? Math.round((totalLogged / totalPlanned) * 100) : 0;

  const totalDistance = logs.filter((l) => (l.type === 'run' || l.type === 'race') && l.distance).reduce((s, l) => s + (l.distance || 0), 0);
  const totalTime = logs.filter((l) => l.type === 'run' && l.duration).reduce((s, l) => s + (l.duration || 0), 0);
  const daysToRace = Math.max(0, Math.ceil((new Date(RACE_DATE + 'T00:00:00') - new Date()) / 86400000));
  const latestWeight = weights.length > 0 ? weights[weights.length - 1].kg : null;

  return (
    <div className="px-4 py-4 space-y-5">
      {/* HERO - COUNTDOWN */}
      <div
        className="rounded-2xl p-6 relative overflow-hidden"
        style={{
          background: `linear-gradient(135deg, ${C.surface} 0%, ${C.bg} 100%)`,
          border: `1px solid ${C.border}`,
        }}
      >
        <div
          className="absolute top-0 right-0 w-48 h-48 rounded-full opacity-10"
          style={{ background: `radial-gradient(circle, ${C.race} 0%, transparent 70%)`, transform: 'translate(30%, -30%)' }}
        />
        <div
          className="text-[10px] tracking-widest mb-3"
          style={{ color: C.textMuted, fontFamily: 'Oswald, sans-serif', letterSpacing: '0.3em', fontWeight: 600 }}
        >
          COPENHAGEN · 09 MAY 2027
        </div>
        <div className="flex items-baseline gap-3">
          <span
            className="leading-none"
            style={{ color: C.race, fontFamily: 'Oswald, sans-serif', fontWeight: 700, fontSize: '5.5rem' }}
          >
            {daysToRace}
          </span>
          <span
            className="text-sm tracking-widest"
            style={{ color: C.textDim, fontFamily: 'Oswald, sans-serif', letterSpacing: '0.25em', fontWeight: 500 }}
          >
            DAYS<br />TO GO
          </span>
        </div>
        <div
          className="mt-3 pt-3 flex items-center gap-3 text-xs"
          style={{ borderTop: `1px solid ${C.border}`, color: C.textDim, fontFamily: 'JetBrains Mono, monospace' }}
        >
          <Target size={12} />
          <span>SUB-3:50 · 5:25/km</span>
        </div>
      </div>

      {/* SHOE WARNING */}
      {shoes.filter((s) => !s.retired && s.pct >= 90).map((s) => (
        <div key={s.id} className="rounded-xl px-4 py-3 flex items-center gap-3" style={{ backgroundColor: shoeColor(s) + '15', border: `1px solid ${shoeColor(s)}50` }}>
          <Footprints size={18} style={{ color: shoeColor(s) }} />
          <div className="text-xs" style={{ color: C.text, fontFamily: 'JetBrains Mono, monospace' }}>
            {s.name}: {s.totalKm.toFixed(0)} / {s.limitKm} km. {s.pct >= 100 ? 'Time to replace them.' : 'Start thinking about a new pair.'}
          </div>
        </div>
      ))}

      {/* TODAY (PROMINENT) */}
      {todayWorkout && (
        <div>
          <div className="flex items-center justify-between mb-2 px-1">
            <h2
              className="tracking-widest"
              style={{
                color: C.primary,
                fontFamily: 'Oswald, sans-serif',
                letterSpacing: '0.3em',
                fontWeight: 700,
                fontSize: '0.75rem',
              }}
            >
              TODAY
            </h2>
            <PhaseBadge phase={currentWeek.phase} />
          </div>
          <WorkoutRow
            workout={todayWorkout}
            log={todayLog}
            onClick={() => onWorkoutClick(todayWorkout)}
          />
        </div>
      )}

      {/* BIG STATS GRID */}
      <div className="grid grid-cols-2 gap-3">
        <StatCard label="WEEK" value={currentWeekNum} unit={`/ ${TOTAL_WEEKS}`} accent={C.primary} />
        <StatCard
          label="DONE"
          value={completionRate}
          unit="%"
          accent={completionRate >= 90 ? C.primary : completionRate >= 70 ? C.warn : C.danger}
          sub={`${totalLogged} sessions`}
        />
        <StatCard label="DISTANCE" value={totalDistance.toFixed(0)} unit="km" />
        <StatCard label="TIME" value={Math.floor(totalTime / 60)} unit={`h ${Math.round(totalTime % 60)}m`} />
      </div>

      {latestWeight && (
        <div
          className="rounded-xl px-4 flex items-center justify-between"
          style={{ height: 56, backgroundColor: C.surface, border: `1px solid ${C.border}` }}
        >
          <div className="flex items-center gap-2.5">
            <Scale size={18} style={{ color: C.textDim }} />
            <span
              className="text-[11px] tracking-widest"
              style={{ color: C.textMuted, fontFamily: 'Oswald, sans-serif', letterSpacing: '0.25em', fontWeight: 600 }}
            >
              LATEST WEIGHT
            </span>
          </div>
          <span
            className="text-xl"
            style={{ color: C.text, fontFamily: 'JetBrains Mono, monospace', fontWeight: 600 }}
          >
            {latestWeight} <span className="text-xs" style={{ color: C.textDim }}>kg</span>
          </span>
        </div>
      )}

      {/* THIS WEEK */}
      <div>
        <h2
          className="tracking-widest mb-2 px-1"
          style={{
            color: C.textDim,
            fontFamily: 'Oswald, sans-serif',
            letterSpacing: '0.3em',
            fontWeight: 700,
            fontSize: '0.75rem',
          }}
        >
          THIS WEEK
        </h2>
        <div className="space-y-2">
          {currentWeek.workouts.map((w) => (
            <WorkoutRow
              key={w.date}
              workout={w}
              log={logs.find((l) => l.date === w.date)}
              onClick={() => onWorkoutClick(w)}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

// ============================================================
// PLAN VIEW
// ============================================================

function PlanView({ plan, logs, onWorkoutClick }) {
  const [weekNum, setWeekNum] = useState(getCurrentWeekNumber());
  const week = plan.find((w) => w.weekNum === weekNum);
  if (!week) return null;

  const weekDistance = week.workouts.reduce((s, w) => s + (w.plannedDistance || 0), 0);
  const longRun = week.workouts.find((w) => w.subtype === 'long' || w.subtype === 'test' || w.subtype === 'marathon');
  const weekLogged = week.workouts.filter((w) => logs.find((l) => l.date === w.date && l.completed)).length;
  const weekTrainingSessions = week.workouts.filter((w) => w.type !== 'rest').length;

  return (
    <div className="px-4 py-4 space-y-4">
      {/* WEEK NAVIGATOR */}
      <div className="flex items-center gap-2">
        <button
          onClick={() => setWeekNum((n) => Math.max(1, n - 1))}
          disabled={weekNum === 1}
          className="rounded-xl flex items-center justify-center"
          style={{
            width: 48, height: 48,
            backgroundColor: C.surface,
            border: `1px solid ${C.border}`,
            opacity: weekNum === 1 ? 0.3 : 1,
          }}
        >
          <ChevronLeft size={22} style={{ color: C.text }} />
        </button>
        <div
          className="flex-1 rounded-xl flex flex-col items-center justify-center"
          style={{ height: 48, backgroundColor: C.surface, border: `1px solid ${C.border}` }}
        >
          <div
            className="text-[10px] tracking-widest"
            style={{ color: C.textMuted, fontFamily: 'Oswald, sans-serif', letterSpacing: '0.3em', fontWeight: 600 }}
          >
            WEEK {String(weekNum).padStart(2, '0')} / {TOTAL_WEEKS}
          </div>
          <div
            className="text-xs"
            style={{ color: C.text, fontFamily: 'JetBrains Mono, monospace' }}
          >
            {formatDateDisplay(week.startDate)} — {formatDateDisplay(week.workouts[6].date)}
          </div>
        </div>
        <button
          onClick={() => setWeekNum((n) => Math.min(TOTAL_WEEKS, n + 1))}
          disabled={weekNum === TOTAL_WEEKS}
          className="rounded-xl flex items-center justify-center"
          style={{
            width: 48, height: 48,
            backgroundColor: C.surface,
            border: `1px solid ${C.border}`,
            opacity: weekNum === 51 ? 0.3 : 1,
          }}
        >
          <ChevronRight size={22} style={{ color: C.text }} />
        </button>
      </div>

      {/* PHASE INFO */}
      <div
        className="rounded-xl p-4"
        style={{ backgroundColor: C.surface, border: `1px solid ${C.border}` }}
      >
        <div className="flex items-center justify-between mb-3">
          <PhaseBadge phase={week.phase} />
          <span
            className="text-xs"
            style={{ color: C.textMuted, fontFamily: 'JetBrains Mono, monospace' }}
          >
            {weekLogged}/{weekTrainingSessions} done
          </span>
        </div>
        <div
          className="text-base mb-1"
          style={{ color: C.text, fontFamily: 'Oswald, sans-serif', fontWeight: 600, letterSpacing: '0.05em' }}
        >
          {PHASE_DATA[week.phase].fullName.toUpperCase()}
        </div>
        <div className="text-xs mb-3" style={{ color: C.textDim, fontFamily: 'Manrope, sans-serif', lineHeight: 1.5 }}>
          {PHASE_DATA[week.phase].desc}
        </div>
        <div
          className="grid grid-cols-2 gap-4 pt-3"
          style={{ borderTop: `1px solid ${C.border}` }}
        >
          <div>
            <div
              className="text-[10px] tracking-widest mb-1"
              style={{ color: C.textMuted, fontFamily: 'Oswald, sans-serif', letterSpacing: '0.25em', fontWeight: 600 }}
            >
              VOLUME
            </div>
            <div
              className="leading-none"
              style={{ color: C.text, fontFamily: 'Oswald, sans-serif', fontWeight: 700, fontSize: '1.75rem' }}
            >
              {weekDistance.toFixed(1)} <span className="text-xs" style={{ color: C.textDim }}>km</span>
            </div>
          </div>
          {longRun && longRun.plannedDistance > 0 && (
            <div>
              <div
                className="text-[10px] tracking-widest mb-1"
                style={{ color: C.textMuted, fontFamily: 'Oswald, sans-serif', letterSpacing: '0.25em', fontWeight: 600 }}
              >
                LONG RUN
              </div>
              <div
                className="leading-none"
                style={{ color: C.text, fontFamily: 'Oswald, sans-serif', fontWeight: 700, fontSize: '1.75rem' }}
              >
                {longRun.plannedDistance} <span className="text-xs" style={{ color: C.textDim }}>km</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* WORKOUTS */}
      <div className="space-y-2">
        {week.workouts.map((w) => (
          <WorkoutRow
            key={w.date}
            workout={w}
            log={logs.find((l) => l.date === w.date)}
            onClick={() => onWorkoutClick(w)}
          />
        ))}
      </div>

      {/* PHASE JUMP (THUMB ZONE) */}
      <div className="pt-2">
        <div
          className="text-[10px] mb-2 tracking-widest px-1"
          style={{ color: C.textMuted, fontFamily: 'Oswald, sans-serif', letterSpacing: '0.25em', fontWeight: 600 }}
        >
          JUMP TO PHASE
        </div>
        <div className="grid grid-cols-4 gap-2">
          {[
            { p: 'base', w: 1, range: [1, 8] },
            { p: 'build', w: 9, range: [9, 18] },
            { p: 'peak', w: 19, range: [19, 28] },
            { p: 'taper', w: 29, range: [29, 31] },
          ].map((b) => {
            const active = weekNum >= b.range[0] && weekNum <= b.range[1];
            return (
              <button
                key={b.p}
                onClick={() => setWeekNum(b.w)}
                className="rounded-xl text-xs"
                style={{
                  height: 48,
                  backgroundColor: active ? PHASE_DATA[b.p].color + '20' : C.surface,
                  border: `1px solid ${active ? PHASE_DATA[b.p].color : C.border}`,
                  color: active ? PHASE_DATA[b.p].color : C.textDim,
                  fontFamily: 'Oswald, sans-serif',
                  letterSpacing: '0.2em',
                  fontWeight: 600,
                }}
              >
                {PHASE_DATA[b.p].name}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ============================================================
// PROGRESS VIEW (CHARTS)
// ============================================================

function Progress({ plan, logs, weights, shoes = [], onAddWeight, onReset, onEditShoe }) {
  const currentWeekNum = getCurrentWeekNumber();
  const st = useMemo(() => computeStats(plan, logs), [plan, logs]);

  const volumeData = useMemo(() => plan.map((week) => ({
    week: week.weekNum,
    planned: Math.round(week.workouts.reduce((s, w) => s + (w.plannedDistance || 0), 0) * 10) / 10,
    actual: Math.round(week.workouts.reduce((s, w) => {
      const log = logs.find((l) => l.date === w.date);
      return s + (log?.distance || 0);
    }, 0) * 10) / 10,
  })), [plan, logs]);

  const longRunData = useMemo(() => plan.map((week) => {
    const lr = week.workouts.find((w) => w.subtype === 'long' || w.subtype === 'test' || w.subtype === 'marathon');
    const log = lr ? logs.find((l) => l.date === lr.date) : null;
    return { week: week.weekNum, planned: lr?.plannedDistance || 0, actual: log?.distance || null };
  }), [plan, logs]);

  const paceData = useMemo(() => logs
    .filter((l) => (l.type === 'run' || l.type === 'race') && l.pace && l.distance)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((l) => ({
      date: l.date,
      dateLabel: formatDateDisplay(l.date),
      paceSec: paceToSec(l.pace),
      pace: l.pace,
      distance: l.distance,
    })), [logs]);

  const completionStats = useMemo(() => {
    const phaseStats = {};
    Object.keys(PHASE_DATA).forEach((p) => { phaseStats[p] = { planned: 0, completed: 0 }; });
    plan.forEach((week) => {
      if (week.weekNum > currentWeekNum) return;
      week.workouts.forEach((w) => {
        if (w.type === 'rest') return;
        if (!isPast(w.date) && !isToday(w.date)) return;
        phaseStats[week.phase].planned += 1;
        const log = logs.find((l) => l.date === w.date);
        if (log?.completed) phaseStats[week.phase].completed += 1;
      });
    });
    return phaseStats;
  }, [plan, logs, currentWeekNum]);

  return (
    <div className="px-4 py-4 space-y-5">
      <div>
        <h1
          className="text-3xl"
          style={{ color: C.text, fontFamily: 'Oswald, sans-serif', fontWeight: 700, letterSpacing: '0.03em' }}
        >
          PROGRESS
        </h1>
        <div
          className="text-xs mt-1"
          style={{ color: C.textMuted, fontFamily: 'JetBrains Mono, monospace' }}
        >
          Week {currentWeekNum} of {TOTAL_WEEKS} · {Math.round((currentWeekNum / TOTAL_WEEKS) * 100)}% through plan
        </div>
      </div>


      {/* OVERVIEW */}
      <div className="grid grid-cols-2 gap-3">
        <MiniStat label="TOTAL DISTANCE" value={st.totalKm.toFixed(1)} unit="km" sub={`${st.runCount} ${st.runCount === 1 ? 'run' : 'runs'}`} color={C.primary} />
        <MiniStat label="TIME ON FEET" value={minToHM(st.totalMin)} sub="running time logged" />
        <MiniStat label="AVG PACE" value={secToPace(st.avgPaceSec)} unit="/km" sub="all runs" />
        <MiniStat label="LONGEST RUN" value={st.longest ? st.longest.distance.toFixed(1) : '0'} unit="km" sub={st.longest ? formatDateDisplay(st.longest.date) : 'none yet'} />
      </div>

      {/* SHOES */}
      <Section
        title="SHOES · KM"
        right={
          <button
            onClick={() => onEditShoe(null)}
            className="rounded-xl flex items-center gap-1.5 px-3"
            style={{ height: 36, backgroundColor: C.primary + '20', border: `1px solid ${C.primary}50`, color: C.primary, fontFamily: 'Oswald, sans-serif', letterSpacing: '0.15em', fontWeight: 600, fontSize: 11 }}
          >
            <Plus size={14} /> ADD
          </button>
        }
      >
        {shoes.filter((s) => !s.retired).map((s) => <ShoeRow key={s.id} shoe={s} onClick={() => onEditShoe(s)} />)}
        {shoes.some((s) => s.retired) && (
          <>
            <div className="text-[10px] tracking-widest mt-3 mb-1" style={{ ...SECTION_TITLE, letterSpacing: '0.2em' }}>RETIRED</div>
            {shoes.filter((s) => s.retired).map((s) => <ShoeRow key={s.id} shoe={s} onClick={() => onEditShoe(s)} />)}
          </>
        )}
        <div className="text-[11px] mt-2 leading-relaxed" style={{ color: C.textMuted }}>
          Tap a pair to edit, set as default or retire. Most running shoes last 500 to 800 km.
        </div>
      </Section>

      {/* THIS WEEK */}
      <Section title={`THIS WEEK · W${st.thisWeek.weekNum}`}>
        <div className="flex items-baseline justify-between mb-2">
          <span style={{ color: C.text, fontFamily: 'Oswald, sans-serif', fontWeight: 600, fontSize: '1.6rem' }}>
            {st.thisWeek.doneKm.toFixed(1)}<span className="text-sm" style={{ color: C.textDim }}> / {st.thisWeek.plannedKm.toFixed(1)} km</span>
          </span>
          <span className="text-xs" style={{ color: C.textDim, fontFamily: 'JetBrains Mono, monospace' }}>
            {st.thisWeek.doneRuns}/{st.thisWeek.plannedRuns} runs
          </span>
        </div>
        <Bar100 pct={st.thisWeek.plannedKm > 0 ? (st.thisWeek.doneKm / st.thisWeek.plannedKm) * 100 : 0} />
      </Section>

      {/* PLAN ADHERENCE */}
      <Section title="PLAN ADHERENCE">
        {st.dueCount === 0 ? (
          <div className="py-5 text-center text-xs" style={{ color: C.textMuted, fontFamily: 'JetBrains Mono, monospace' }}>
            FIRST RUN: TUE 06 OCT
          </div>
        ) : (
          <>
            <StatRow label="SESSIONS DONE" sub="planned runs due so far" value={`${st.doneCount}/${st.dueCount} · ${Math.round((st.doneCount / st.dueCount) * 100)}%`} color={C.primary} />
            <StatRow label="DISTANCE VS PLAN" sub={`${st.plannedKmDue.toFixed(0)} km planned so far`} value={`${st.doneKmOnPlan.toFixed(1)} km · ${st.plannedKmDue > 0 ? Math.round((st.doneKmOnPlan / st.plannedKmDue) * 100) : 0}%`} />
            <StatRow label="CURRENT STREAK" sub="planned runs done in a row" value={`${st.streak}`} color={st.streak >= 3 ? C.primary : C.text} />
            <StatRow label="MISSED SESSIONS" value={`${st.missedCount}`} color={st.missedCount > 0 ? C.warn : C.text} />
            <StatRow
              label="LAST 4 WEEKS"
              sub={`previous 4 weeks: ${st.prev4.toFixed(1)} km`}
              value={`${st.last4.toFixed(1)} km${st.prev4 > 0 ? ` · ${st.last4 >= st.prev4 ? '+' : ''}${Math.round(((st.last4 - st.prev4) / st.prev4) * 100)}%` : ''}`}
            />
          </>
        )}
      </Section>

      {/* RACE PREDICTOR */}
      <Section title="MARATHON PREDICTOR">
        {!st.prediction ? (
          <div className="py-5 text-center text-xs leading-relaxed" style={{ color: C.textMuted, fontFamily: 'JetBrains Mono, monospace' }}>
            LOG A RUN OF 5 KM OR MORE<br />TO GET A PREDICTION
          </div>
        ) : (
          <>
            <div className="flex items-baseline justify-between mb-1">
              <span style={{ color: st.prediction.min <= GOAL_MIN ? C.primary : C.warn, fontFamily: 'Oswald, sans-serif', fontWeight: 700, fontSize: '2.6rem' }}>
                {minToClock(st.prediction.min)}
              </span>
              <span className="text-xs" style={{ color: st.prediction.min <= GOAL_MIN ? C.primary : C.warn, fontFamily: 'JetBrains Mono, monospace' }}>
                {st.prediction.min <= GOAL_MIN ? '−' : '+'}{minToClock(Math.abs(st.prediction.min - GOAL_MIN)).replace(/^0:/, '')} vs 3:50
              </span>
            </div>
            <div className="text-[11px] leading-relaxed" style={{ color: C.textMuted, fontFamily: 'JetBrains Mono, monospace' }}>
              {secToPace((st.prediction.min * 60) / 42.195)}/km · from {st.prediction.from.distance} km in {st.prediction.from.duration} min on {formatDateDisplay(st.prediction.from.date)}
            </div>
            <div className="text-[11px] mt-2 leading-relaxed" style={{ color: C.textMuted }}>
              Uses your fastest run of 5 km+ from the last 6 weeks (Riegel formula). Training runs are not all-out efforts, so the real number is usually faster.
            </div>
          </>
        )}
      </Section>

      {/* PACE BY SESSION TYPE */}
      <Section title="PACE BY SESSION TYPE">
        {st.byType.length === 0 ? (
          <div className="py-5 text-center text-xs" style={{ color: C.textMuted, fontFamily: 'JetBrains Mono, monospace' }}>NO RUNS LOGGED YET</div>
        ) : (
          <>
            {st.byType.map((t) => (
              <StatRow key={t.id} label={`${t.label} · ${t.count}`} sub={t.target} value={`${secToPace(t.paceSec)}/km`} />
            ))}
            {st.easyCount > 0 && (
              <div className="mt-2 text-[11px] leading-relaxed" style={{ color: st.easyOnTarget === st.easyCount ? C.primary : C.warn, fontFamily: 'JetBrains Mono, monospace' }}>
                {st.easyOnTarget}/{st.easyCount} easy runs at 6:05/km or slower.{st.easyOnTarget < st.easyCount ? ' Slow the easy days down.' : ' Good discipline.'}
              </div>
            )}
          </>
        )}
      </Section>

      {/* COMPLETION BY PHASE */}
      <div className="rounded-xl p-4" style={{ backgroundColor: C.surface, border: `1px solid ${C.border}` }}>
        <h3
          className="text-[11px] tracking-widest mb-4"
          style={{ color: C.textMuted, fontFamily: 'Oswald, sans-serif', letterSpacing: '0.25em', fontWeight: 600 }}
        >
          COMPLETION BY PHASE
        </h3>
        <div className="space-y-4">
          {Object.keys(PHASE_DATA).map((p) => {
            const stats = completionStats[p];
            const pct = stats.planned > 0 ? Math.round((stats.completed / stats.planned) * 100) : 0;
            const data = PHASE_DATA[p];
            return (
              <div key={p}>
                <div className="flex justify-between text-xs mb-2">
                  <span style={{ color: data.color, fontFamily: 'Oswald, sans-serif', letterSpacing: '0.2em', fontWeight: 600 }}>
                    {data.name}
                  </span>
                  <span style={{ color: C.textDim, fontFamily: 'JetBrains Mono, monospace' }}>
                    {stats.completed}/{stats.planned} · {pct}%
                  </span>
                </div>
                <div className="h-2.5 rounded-full overflow-hidden" style={{ backgroundColor: C.bg }}>
                  <div
                    className="h-full transition-all"
                    style={{ width: `${pct}%`, backgroundColor: data.color, borderRadius: 8 }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* WEEKLY VOLUME */}
      <div className="rounded-xl p-4" style={{ backgroundColor: C.surface, border: `1px solid ${C.border}` }}>
        <h3
          className="text-[11px] tracking-widest mb-3"
          style={{ color: C.textMuted, fontFamily: 'Oswald, sans-serif', letterSpacing: '0.25em', fontWeight: 600 }}
        >
          WEEKLY VOLUME · KM
        </h3>
        <div style={{ height: 200 }}>
          <ResponsiveContainer>
            <BarChart data={volumeData} margin={{ top: 10, right: 5, bottom: 5, left: -10 }}>
              <CartesianGrid strokeDasharray="2 4" stroke={C.border} vertical={false} />
              <XAxis dataKey="week" stroke={C.textMuted} style={{ fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }} interval={5} />
              <YAxis stroke={C.textMuted} style={{ fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }} />
              <Tooltip contentStyle={{ backgroundColor: C.bg, border: `1px solid ${C.borderLight}`, fontFamily: 'JetBrains Mono, monospace', fontSize: 11, borderRadius: 8 }} labelStyle={{ color: C.textDim }} />
              <ReferenceLine x={currentWeekNum} stroke={C.primary} strokeDasharray="2 2" />
              <Bar dataKey="planned" fill={C.border} radius={[3, 3, 0, 0]} name="Planned" />
              <Bar dataKey="actual" fill={C.primary} radius={[3, 3, 0, 0]} name="Actual" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* LONG RUN */}
      <div className="rounded-xl p-4" style={{ backgroundColor: C.surface, border: `1px solid ${C.border}` }}>
        <h3
          className="text-[11px] tracking-widest mb-3"
          style={{ color: C.textMuted, fontFamily: 'Oswald, sans-serif', letterSpacing: '0.25em', fontWeight: 600 }}
        >
          LONG RUN PROGRESSION · KM
        </h3>
        <div style={{ height: 200 }}>
          <ResponsiveContainer>
            <LineChart data={longRunData} margin={{ top: 10, right: 5, bottom: 5, left: -10 }}>
              <CartesianGrid strokeDasharray="2 4" stroke={C.border} vertical={false} />
              <XAxis dataKey="week" stroke={C.textMuted} style={{ fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }} interval={5} />
              <YAxis stroke={C.textMuted} style={{ fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }} />
              <Tooltip contentStyle={{ backgroundColor: C.bg, border: `1px solid ${C.borderLight}`, fontFamily: 'JetBrains Mono, monospace', fontSize: 11, borderRadius: 8 }} labelStyle={{ color: C.textDim }} />
              <ReferenceLine y={42.2} stroke={C.race} strokeDasharray="4 4" />
              <Line type="monotone" dataKey="planned" stroke={C.borderLight} strokeWidth={1.5} dot={false} />
              <Line type="monotone" dataKey="actual" stroke={C.primary} strokeWidth={2.5} dot={{ r: 3, fill: C.primary }} connectNulls />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* MONTHLY */}
      <Section title="MONTHLY DISTANCE · KM">
        <div className="space-y-2.5">
          {st.monthly.map((m) => (
            <div key={m.month}>
              <div className="flex justify-between text-xs mb-1" style={{ fontFamily: 'JetBrains Mono, monospace' }}>
                <span style={{ color: C.textDim, fontFamily: 'Oswald, sans-serif', letterSpacing: '0.15em' }}>{m.label}</span>
                <span style={{ color: C.textDim }}>{m.km.toFixed(1)} / {m.planned.toFixed(0)} · {m.runs} {m.runs === 1 ? 'run' : 'runs'}</span>
              </div>
              <Bar100 pct={m.planned > 0 ? (m.km / m.planned) * 100 : 0} />
            </div>
          ))}
        </div>
      </Section>

      {/* PERSONAL BESTS */}
      <Section title="PERSONAL BESTS">
        <StatRow label="LONGEST RUN" sub={st.longest ? formatDateDisplay(st.longest.date) : null} value={st.longest ? `${st.longest.distance.toFixed(1)} km` : '–'} />
        <StatRow label="BIGGEST WEEK" sub={st.biggestWeek ? `week ${st.biggestWeek.weekNum}` : null} value={st.biggestWeek ? `${st.biggestWeek.km.toFixed(1)} km` : '–'} />
        <StatRow label="FASTEST RUN 5 KM+" sub={st.fastest ? `${st.fastest.distance} km · ${formatDateDisplay(st.fastest.date)}` : null} value={st.fastest ? `${secToPace((st.fastest.duration * 60) / st.fastest.distance)}/km` : '–'} />
      </Section>

      {/* PACE */}
      <div className="rounded-xl p-4" style={{ backgroundColor: C.surface, border: `1px solid ${C.border}` }}>
        <h3
          className="text-[11px] tracking-widest mb-3"
          style={{ color: C.textMuted, fontFamily: 'Oswald, sans-serif', letterSpacing: '0.25em', fontWeight: 600 }}
        >
          PACE PROGRESSION · MIN/KM
        </h3>
        {paceData.length === 0 ? (
          <div
            className="py-12 text-center text-xs"
            style={{ color: C.textMuted, fontFamily: 'JetBrains Mono, monospace' }}
          >
            LOG SOME RUNS TO SEE PROGRESSION
          </div>
        ) : (
          <div style={{ height: 200 }}>
            <ResponsiveContainer>
              <LineChart data={paceData} margin={{ top: 10, right: 5, bottom: 5, left: -10 }}>
                <CartesianGrid strokeDasharray="2 4" stroke={C.border} vertical={false} />
                <XAxis dataKey="dateLabel" stroke={C.textMuted} style={{ fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }} />
                <YAxis
                  stroke={C.textMuted}
                  style={{ fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }}
                  reversed
                  tickFormatter={(v) => `${Math.floor(v / 60)}:${String(Math.round(v % 60)).padStart(2, '0')}`}
                />
                <Tooltip contentStyle={{ backgroundColor: C.bg, border: `1px solid ${C.borderLight}`, fontFamily: 'JetBrains Mono, monospace', fontSize: 11, borderRadius: 8 }} labelStyle={{ color: C.textDim }} formatter={(v, n, p) => [p.payload.pace + '/km', 'Pace']} />
                <ReferenceLine y={325} stroke={C.race} strokeDasharray="4 4" />
                <Line type="monotone" dataKey="paceSec" stroke={C.primary} strokeWidth={2.5} dot={{ r: 4, fill: C.primary }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* ZONE DISTRIBUTION */}
      {st.zoneTotal > 0 && (
        <Section title="TIME IN HR ZONES">
          <div className="space-y-2.5">
            {st.zoneMin.map((z) => {
              const pct = (z.min / st.zoneTotal) * 100;
              return (
                <div key={z.id}>
                  <div className="flex justify-between mb-1">
                    <div className="flex items-center gap-2">
                      <ZoneBadge zone={z.id} size="sm" />
                      <span className="text-xs" style={{ color: C.textDim, fontFamily: 'Oswald, sans-serif', letterSpacing: '0.1em' }}>{z.name}</span>
                    </div>
                    <span style={{ color: C.textDim, fontFamily: 'JetBrains Mono, monospace', fontSize: 11 }}>
                      {minToHM(z.min)} · {Math.round(pct)}%
                    </span>
                  </div>
                  <Bar100 pct={pct} color={z.color} />
                </div>
              );
            })}
          </div>
          <div className="mt-3 text-[11px] leading-relaxed" style={{ color: (st.easyZoneMin / st.zoneTotal) >= 0.7 ? C.primary : C.warn, fontFamily: 'JetBrains Mono, monospace' }}>
            {Math.round((st.easyZoneMin / st.zoneTotal) * 100)}% of your time in Z1–Z2. Aim for about 80%.
          </div>
        </Section>
      )}

      {/* WEIGHT */}
      <div className="rounded-xl p-4" style={{ backgroundColor: C.surface, border: `1px solid ${C.border}` }}>
        <div className="flex items-center justify-between mb-3">
          <h3
            className="text-[11px] tracking-widest"
            style={{ color: C.textMuted, fontFamily: 'Oswald, sans-serif', letterSpacing: '0.25em', fontWeight: 600 }}
          >
            WEIGHT · KG
          </h3>
          <button
            onClick={onAddWeight}
            className="rounded-xl flex items-center gap-1.5 px-3"
            style={{
              height: 36,
              backgroundColor: C.primary + '20',
              border: `1px solid ${C.primary}50`,
              color: C.primary,
              fontFamily: 'Oswald, sans-serif',
              letterSpacing: '0.15em',
              fontWeight: 600,
              fontSize: 11,
            }}
          >
            <Plus size={14} /> LOG
          </button>
        </div>
        {weights.length === 0 ? (
          <div className="py-10 text-center text-xs" style={{ color: C.textMuted, fontFamily: 'JetBrains Mono, monospace' }}>
            NO WEIGHT ENTRIES YET
          </div>
        ) : (
          <div style={{ height: 160 }}>
            <ResponsiveContainer>
              <AreaChart data={weights.map((w) => ({ date: formatDateDisplay(w.date), kg: w.kg }))} margin={{ top: 10, right: 5, bottom: 5, left: -10 }}>
                <defs>
                  <linearGradient id="weightFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={C.primary} stopOpacity={0.3} />
                    <stop offset="100%" stopColor={C.primary} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="2 4" stroke={C.border} vertical={false} />
                <XAxis dataKey="date" stroke={C.textMuted} style={{ fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }} />
                <YAxis stroke={C.textMuted} style={{ fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }} domain={['dataMin - 2', 'dataMax + 2']} />
                <Tooltip contentStyle={{ backgroundColor: C.bg, border: `1px solid ${C.borderLight}`, fontFamily: 'JetBrains Mono, monospace', fontSize: 11, borderRadius: 8 }} />
                <Area type="monotone" dataKey="kg" stroke={C.primary} strokeWidth={2} fill="url(#weightFill)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      <ResetData onReset={onReset} />
    </div>
  );
}

// ============================================================
// WEIGHT MODAL
// ============================================================

function WeightModal({ onClose, onSave }) {
  const [kg, setKg] = useState('');
  const [date, setDate] = useState(formatDate(new Date()));
  const [saving, setSaving] = useState(false);

  function handleSave() {
    if (!kg || parseFloat(kg) <= 0) return;
    setSaving(true);
    saveWeight(date, parseFloat(kg));
    setSaving(false);
    onSave();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center"
      style={{ backgroundColor: 'rgba(0,0,0,0.85)' }}
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-sm sm:rounded-2xl overflow-hidden"
        style={{ backgroundColor: C.surface, border: `1px solid ${C.borderLight}` }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="px-5 py-4 flex items-center justify-between"
          style={{ borderBottom: `1px solid ${C.border}` }}
        >
          <h3
            className="text-xl"
            style={{ color: C.text, fontFamily: 'Oswald, sans-serif', fontWeight: 600, letterSpacing: '0.08em' }}
          >
            LOG WEIGHT
          </h3>
          <button onClick={onClose} className="flex items-center justify-center" style={{ width: 44, height: 44 }}>
            <X size={22} style={{ color: C.textDim }} />
          </button>
        </div>

        <div className="px-5 py-5 space-y-4">
          <div>
            <label className="text-xs block mb-1.5" style={{ color: C.textDim, fontFamily: 'Oswald, sans-serif', letterSpacing: '0.1em' }}>
              DATE
            </label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full px-4 rounded-xl"
              style={{
                height: 52,
                backgroundColor: C.bg,
                border: `1px solid ${C.borderLight}`,
                color: C.text,
                fontFamily: 'JetBrains Mono, monospace',
              }}
            />
          </div>
          <div>
            <label className="text-xs block mb-1.5" style={{ color: C.textDim, fontFamily: 'Oswald, sans-serif', letterSpacing: '0.1em' }}>
              WEIGHT (KG)
            </label>
            <input
              type="number"
              step="0.1"
              value={kg}
              onChange={(e) => setKg(e.target.value)}
              autoFocus
              placeholder="70.5"
              className="w-full px-4 rounded-xl text-2xl"
              style={{
                height: 60,
                backgroundColor: C.bg,
                border: `1px solid ${C.borderLight}`,
                color: C.text,
                fontFamily: 'JetBrains Mono, monospace',
              }}
            />
          </div>
        </div>

        <div
          className="px-5 py-4 flex gap-2"
          style={{ borderTop: `1px solid ${C.border}`, backgroundColor: C.surfaceLight }}
        >
          <button
            onClick={onClose}
            className="flex-1 rounded-xl"
            style={{
              height: 52,
              backgroundColor: C.bg,
              border: `1px solid ${C.borderLight}`,
              color: C.textDim,
              fontFamily: 'Oswald, sans-serif',
              letterSpacing: '0.2em',
              fontWeight: 600,
            }}
          >
            CANCEL
          </button>
          <button
            onClick={handleSave}
            disabled={saving || !kg}
            className="flex-1 rounded-xl"
            style={{
              height: 52,
              backgroundColor: C.primary,
              color: C.bg,
              fontFamily: 'Oswald, sans-serif',
              fontWeight: 700,
              letterSpacing: '0.2em',
              opacity: !kg ? 0.4 : 1,
            }}
          >
            {saving ? 'SAVING...' : 'SAVE'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// GUIDE (WITH HR ZONES)
// ============================================================

const GUIDE_TABS = [
  { id: 'zones', label: 'ZONES', icon: Heart, color: '#ef4444' },
  { id: 'nutrition', label: 'FUEL', icon: Apple, color: '#fb923c' },
  { id: 'sleep', label: 'SLEEP', icon: Moon, color: '#a78bfa' },
  { id: 'pacing', label: 'PACE', icon: Target, color: '#fbbf24' },
  { id: 'equipment', label: 'GEAR', icon: Footprints, color: '#a3e635' },
];

function ZoneCard({ zone }) {
  return (
    <div
      className="rounded-xl p-4"
      style={{ backgroundColor: C.surface, border: `1px solid ${zone.color}30` }}
    >
      <div className="flex items-start justify-between mb-3">
        <div>
          <div
            className="leading-none mb-1"
            style={{ color: zone.color, fontFamily: 'Oswald, sans-serif', fontWeight: 700, fontSize: '2rem' }}
          >
            {zone.id}
          </div>
          <div
            className="text-xs tracking-widest"
            style={{ color: zone.color, fontFamily: 'Oswald, sans-serif', letterSpacing: '0.25em', fontWeight: 600 }}
          >
            {zone.name}
          </div>
        </div>
        <div className="text-right">
          <div
            className="leading-none"
            style={{ color: C.text, fontFamily: 'JetBrains Mono, monospace', fontWeight: 700, fontSize: '1.5rem' }}
          >
            {zoneRange(zone)}
          </div>
          <div
            className="text-[10px] mt-1"
            style={{ color: C.textMuted, fontFamily: 'JetBrains Mono, monospace' }}
          >
            bpm · {zone.minPct}–{zone.maxPct}% of max
          </div>
        </div>
      </div>

      {/* Visual bar */}
      <div className="relative h-2 rounded-full overflow-hidden mb-3" style={{ backgroundColor: C.bg }}>
        <div
          className="absolute h-full"
          style={{
            left: `${zone.minPct}%`,
            width: `${zone.maxPct - zone.minPct}%`,
            backgroundColor: zone.color,
            borderRadius: 8,
          }}
        />
      </div>

      <div className="space-y-1.5">
        <div className="flex items-start gap-2">
          <Wind size={12} style={{ color: C.textMuted, marginTop: 3 }} />
          <span className="text-xs" style={{ color: C.textDim, fontFamily: 'Manrope, sans-serif' }}>
            <strong style={{ color: C.text }}>Feel:</strong> {zone.feel}
          </span>
        </div>
        <div className="flex items-start gap-2">
          <Target size={12} style={{ color: C.textMuted, marginTop: 3 }} />
          <span className="text-xs" style={{ color: C.textDim, fontFamily: 'Manrope, sans-serif' }}>
            <strong style={{ color: C.text }}>Use:</strong> {zone.use}
          </span>
        </div>
      </div>
    </div>
  );
}

const GUIDE_CONTENT = {
  nutrition: [
    {
      h: 'DAILY (NON-TRAINING)',
      items: [
        'Carbs: 5–7 g/kg body weight (whole grains, pasta, rice, oats, fruit)',
        'Protein: 1.6–2.0 g/kg (lean meat, fish, eggs, yogurt, legumes)',
        'Fats: 1–1.5 g/kg (olive oil, nuts, avocado, fatty fish)',
        'Hydration: 3–4 L water daily; more on training days',
      ],
    },
    {
      h: 'PRE-RUN',
      items: [
        'Light runs (≤8 km): no fuel needed',
        'Moderate runs (8–12 km): small snack 30–45 min before — banana + PB, oat bar',
        'Long runs (>15 km): real meal 1.5–2 h before — oatmeal + berries + honey',
        'Big pre-run meal (3–4 h before): pasta with light sauce',
      ],
    },
    {
      h: 'DURING RUN',
      items: [
        '< 10 km: water only',
        '10–20 km: 200–300 ml sports drink every 30 min',
        '20+ km: 30–60 g carbs/hour — gels every 30–45 min + water',
        'Electrolytes if >90 min: 300–500 mg sodium/hour',
        'Hydration: 500–750 ml fluid per hour',
      ],
    },
    {
      h: 'POST-RUN (30–60 MIN)',
      items: [
        'Carbs + protein in 3:1 ratio',
        '70 kg body: ~70–84 g carbs + 17–28 g protein',
        'Quick: chocolate milk, banana + yogurt, sandwich, rice bowl with chicken',
        'Rehydrate: 150% of fluid lost',
      ],
    },
    {
      h: 'RACE DAY',
      items: [
        'Breakfast 3–4 h before: toast + honey + banana',
        '30 min before: small snack + 200 ml sports drink',
        'During race (~3 h 50 min): 40–60 g carbs/hour = ~160–220 g total',
        'Every 30 min at aid stations: sports drink + water, or gel + water',
        'NEVER try anything new on race day',
      ],
    },
  ],
  sleep: [
    {
      h: 'YOUR CHALLENGE',
      items: [
        '6–7 hrs is suboptimal for this training intensity',
        'Ideal: 7–8 hrs minimum during Phase 2–3',
        'If sleep drops below 6 hrs → reduce intensity',
        'Sleep = when muscle repair and glycogen restoration happens',
      ],
    },
    {
      h: 'SLEEP HABITS',
      items: [
        'Same bedtime nightly (even weekends)',
        'No screens 30 min before bed',
        'Bedroom cool (16–18°C), dark, quiet',
        'No caffeine after 14:00',
        'No large meals 3 h before bed',
      ],
    },
    {
      h: 'OFF DAY RECOVERY',
      items: [
        '30–45 min walking: blood flow',
        '20–30 min yoga: flexibility, breath',
        '30–45 min swimming: low-impact',
        '15–20 min foam rolling',
        '15–20 min stretching',
      ],
    },
    {
      h: 'RED FLAGS',
      items: [
        'Resting HR elevated 7+ bpm above normal → reduce volume',
        'Sleep consistently below 6 hrs → adjust schedule',
        'Persistent soreness 48 h+ → extra recovery day',
        'Loss of motivation → take 3 days off',
        'Sharp pain that worsens → STOP, see physio',
      ],
    },
  ],
  pacing: [
    {
      h: 'GOAL: SUB-3:50 @ 5:25/KM',
      items: [
        'Target finish 3:48: 1.5 min of margin under 3:50',
        'km 0–5: 5:30/km, controlled start in the crowd (27:30)',
        'km 5–30: 5:25/km, locked in (2:15:25)',
        'km 30–42.2: 5:20–5:25/km if you feel good, hold 5:25 if not',
        'Your watch will measure 0.3–0.5 km extra: check your time at the km markers, not the watch distance',
      ],
    },
    {
      h: 'TARGET SPLITS',
      items: [
        '5 km: 27:30',
        '10 km: 54:35',
        '21.1 km (half): 1:54:40',
        '30 km: 2:42:55',
        '35 km: 3:10:00',
        '42.2 km (finish): 3:48:20',
      ],
    },
    {
      h: 'TRAINING PACES',
      items: [
        'Easy / long: 6:05–6:45/km, Z2 (116–135 bpm)',
        'Race pace: 5:25/km, Z3 (136–154 bpm)',
        'Threshold: 5:00–5:10/km, Z4 (155–174 bpm)',
        'Intervals: 4:40–4:50/km, Z4 to Z5 (175+)',
        'Benchmarks: 10 km in 49:30 (19 Dec), half in 1:48 (27 Mar)',
      ],
    },
    {
      h: 'MENTAL CHECKPOINTS',
      items: [
        'km 5: "Start done, now find 5:25."',
        'km 15: "1/3 done, feeling strong."',
        'km 21: "Halfway at 1:54:40. Half the work done."',
        'km 30: "12 km left. The real race starts now."',
        'km 35: "7 km left. Dig deep."',
        'km 40: "2.2 km left. Empty the tank."',
      ],
    },
    {
      h: 'RACE DAY RULES',
      items: [
        'NEVER run km 1–5 faster than 5:25/km',
        'Gel every 30–40 min from km 8, as rehearsed in long runs',
        "Don't chase other runners' paces",
        'Drink at every station on a warm day',
        'If the day is hot or windy, adjust the goal early, not at km 30',
      ],
    },
  ],
  equipment: [
    {
      h: 'RUNNING SHOES',
      items: [
        'Get gait analysis at specialty store before upgrade',
        'Replace every 800–1000 km (6–9 months)',
        'Race shoes need 200 km in training',
        'Rotate 2 pairs to extend life',
        'Budget: €100–150',
      ],
    },
    {
      h: 'TRAINING GEAR',
      items: [
        'Socks: merino wool or synthetic, NEVER cotton',
        'Shorts: breathable, with gel pocket',
        'Shirt: moisture-wicking polyester/nylon',
        'Winter CPH: tights, jacket, hat, gloves',
        'GPS watch: Garmin Forerunner 245+ recommended',
        'Anti-chafe: Vaseline, Body Glide, or Lube1',
      ],
    },
    {
      h: 'LONG-RUN EXTRAS',
      items: [
        'Hydration belt or vest for runs >15 km',
        'Handheld bottle (500 ml) for medium runs',
        'Gels in pocket or belt loops',
        'Sunscreen SPF 30+ sports-grade',
        'Foam roller at home',
      ],
    },
    {
      h: 'RACE DAY KIT',
      items: [
        'SAME outfit you\'ve trained in — never new',
        'Bib + timing chip + safety pins',
        'Vaseline on nipples, groin, feet',
        '2–3 backup gels in pocket',
        'GPS watch fully charged',
        'Throwaway warm-up layer for start corral',
      ],
    },
  ],
};

function Guide() {
  const [tab, setTab] = useState('zones');

  return (
    <div className="px-4 py-4">
      <h1
        className="text-3xl mb-1"
        style={{ color: C.text, fontFamily: 'Oswald, sans-serif', fontWeight: 700, letterSpacing: '0.03em' }}
      >
        GUIDE
      </h1>
      <div
        className="text-xs mb-4"
        style={{ color: C.textMuted, fontFamily: 'JetBrains Mono, monospace' }}
      >
        Tap a section for details
      </div>

      {/* TAB BAR — scrolling row */}
      <div className="flex gap-2 overflow-x-auto pb-2 mb-4 -mx-4 px-4" style={{ scrollbarWidth: 'none' }}>
        {GUIDE_TABS.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className="flex items-center gap-2 px-4 rounded-xl flex-shrink-0"
              style={{
                height: 44,
                backgroundColor: active ? t.color + '20' : C.surface,
                border: `1px solid ${active ? t.color : C.border}`,
                color: active ? t.color : C.textDim,
              }}
            >
              <Icon size={16} />
              <span
                className="text-xs tracking-widest"
                style={{ fontFamily: 'Oswald, sans-serif', letterSpacing: '0.2em', fontWeight: 600 }}
              >
                {t.label}
              </span>
            </button>
          );
        })}
      </div>

      {/* HR ZONES TAB (SPECIAL) */}
      {tab === 'zones' && (
        <div className="space-y-3">
          {/* Max HR card */}
          <div
            className="rounded-xl p-5 relative overflow-hidden"
            style={{ backgroundColor: C.surface, border: `1px solid ${C.danger}40` }}
          >
            <div
              className="absolute top-0 right-0 w-32 h-32 rounded-full opacity-10"
              style={{ background: `radial-gradient(circle, ${C.danger} 0%, transparent 70%)`, transform: 'translate(30%, -30%)' }}
            />
            <div className="flex items-center gap-2 mb-2">
              <Heart size={14} style={{ color: C.danger }} />
              <span
                className="text-[10px] tracking-widest"
                style={{ color: C.textMuted, fontFamily: 'Oswald, sans-serif', letterSpacing: '0.3em', fontWeight: 600 }}
              >
                MAX HR
              </span>
            </div>
            <div className="flex items-baseline gap-2">
              <span
                className="leading-none"
                style={{ color: C.text, fontFamily: 'Oswald, sans-serif', fontWeight: 700, fontSize: '4rem' }}
              >
                {MAX_HR}
              </span>
              <span style={{ color: C.textDim, fontFamily: 'JetBrains Mono, monospace' }}>bpm</span>
            </div>
            <div
              className="text-xs mt-2"
              style={{ color: C.textMuted, fontFamily: 'JetBrains Mono, monospace' }}
            >
              Your zones: 50 / 60 / 70 / 80 / 90% of {MAX_HR} bpm
            </div>
          </div>

          {/* Zone cards */}
          {HR_ZONES.map((z) => (
            <ZoneCard key={z.id} zone={z} />
          ))}

          {/* Tip card */}
          <div
            className="rounded-xl p-4 text-xs"
            style={{ backgroundColor: C.surfaceLight, border: `1px solid ${C.border}`, color: C.textDim, fontFamily: 'Manrope, sans-serif', lineHeight: 1.6 }}
          >
            <div
              className="text-[10px] mb-2 tracking-widest"
              style={{ color: C.primary, fontFamily: 'Oswald, sans-serif', letterSpacing: '0.25em', fontWeight: 700 }}
            >
              ⚡ TIP
            </div>
            Aim for 80% of training in Z1–Z2 (easy) and 20% in Z3–Z5 (hard). This 80/20 rule prevents overtraining and builds the aerobic base you need for 5:25/km over 42 km. In heat (Thailand) or when tired, run easy days by heart rate, not pace.
          </div>
        </div>
      )}

      {/* OTHER TABS */}
      {tab !== 'zones' && GUIDE_CONTENT[tab] && (
        <div className="space-y-3">
          {GUIDE_CONTENT[tab].map((s, i) => (
            <div
              key={i}
              className="rounded-xl p-4"
              style={{ backgroundColor: C.surface, border: `1px solid ${C.border}` }}
            >
              <h3
                className="text-xs mb-3 tracking-widest"
                style={{ color: GUIDE_TABS.find((t) => t.id === tab).color, fontFamily: 'Oswald, sans-serif', letterSpacing: '0.25em', fontWeight: 700 }}
              >
                {s.h}
              </h3>
              <ul className="space-y-2.5">
                {s.items.map((item, j) => (
                  <li
                    key={j}
                    className="text-sm flex gap-2.5"
                    style={{ color: C.text, fontFamily: 'Manrope, sans-serif', lineHeight: 1.5 }}
                  >
                    <span
                      className="flex-shrink-0 mt-1"
                      style={{
                        width: 5, height: 5, borderRadius: 5,
                        backgroundColor: GUIDE_TABS.find((t) => t.id === tab).color,
                      }}
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ============================================================
// MAIN APP
// ============================================================

const TABS = [
  { id: 'dashboard', label: 'HOME', icon: Flame },
  { id: 'plan', label: 'PLAN', icon: Calendar },
  { id: 'progress', label: 'STATS', icon: TrendingUp },
  { id: 'guide', label: 'GUIDE', icon: BookOpen },
];

export default function App() {
  const [tab, setTab] = useState('dashboard');
  const [logs, setLogs] = useState([]);
  const [weights, setWeights] = useState([]);
  const [selectedWorkout, setSelectedWorkout] = useState(null);
  const [showWeightModal, setShowWeightModal] = useState(false);
  const [shoes, setShoes] = useState([]);
  const [shoeModal, setShoeModal] = useState(null); // { shoe } when open; shoe null = add new
  const [loading, setLoading] = useState(true);

  const plan = useMemo(() => generateFullPlan(), []);
  const shoeList = useMemo(() => shoeStats(shoes, logs), [shoes, logs]);

  useEffect(() => {
    const link = document.createElement('link');
    link.href = 'https://fonts.googleapis.com/css2?family=Oswald:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600;700&family=Manrope:wght@400;500;600;700&display=swap';
    link.rel = 'stylesheet';
    document.head.appendChild(link);
  }, []);

  const refreshData = useCallback(() => {
    try {
      setLogs(listAllLogs());
      setWeights(listAllWeights());
      setShoes(loadShoes());
    } catch (err) {
      console.error('Error loading data:', err);
      setLogs([]);
      setWeights([]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    runOneTimeReset();
    refreshData();
  }, []);

  if (loading) {
    return (
      <div
        className="min-h-screen flex items-center justify-center"
        style={{ backgroundColor: C.bg, color: C.text }}
      >
        <div
          className="text-xs tracking-widest"
          style={{ color: C.textDim, fontFamily: 'Oswald, sans-serif', letterSpacing: '0.4em', fontWeight: 600 }}
        >
          LOADING...
        </div>
      </div>
    );
  }

  const existingLog = selectedWorkout ? logs.find((l) => l.date === selectedWorkout.date) : null;

  return (
    <div
      className="min-h-screen"
      style={{ backgroundColor: C.bg, color: C.text, fontFamily: 'Manrope, sans-serif' }}
    >
      {/* TOP BAR (MINIMAL) */}
      <header
        className="sticky top-0 z-30 backdrop-blur"
        style={{
          backgroundColor: C.bg + 'ee',
          borderBottom: `1px solid ${C.border}`,
        }}
      >
        <div className="px-4 py-3 flex items-center justify-between">
          <div>
            <div
              className="text-xs tracking-widest"
              style={{ color: C.primary, fontFamily: 'Oswald, sans-serif', letterSpacing: '0.35em', fontWeight: 700 }}
            >
              CPH/27
            </div>
            <div
              className="text-[9px] tracking-widest mt-0.5"
              style={{ color: C.textMuted, fontFamily: 'JetBrains Mono, monospace', letterSpacing: '0.1em' }}
            >
              MARATHON · SUB-3:50
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <div className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ backgroundColor: C.primary }} />
            <span
              className="text-[10px] tracking-widest"
              style={{ color: C.textMuted, fontFamily: 'Oswald, sans-serif', letterSpacing: '0.25em', fontWeight: 600 }}
            >
              LIVE
            </span>
          </div>
        </div>
      </header>

      {/* CONTENT */}
      <main style={{ paddingBottom: 88 }}>
        {tab === 'dashboard' && <Dashboard plan={plan} logs={logs} weights={weights} shoes={shoeList} onWorkoutClick={setSelectedWorkout} />}
        {tab === 'plan' && <PlanView plan={plan} logs={logs} onWorkoutClick={setSelectedWorkout} />}
        {tab === 'progress' && <Progress plan={plan} logs={logs} weights={weights} shoes={shoeList} onAddWeight={() => setShowWeightModal(true)} onReset={refreshData} onEditShoe={(shoe) => setShoeModal({ shoe })} />}
        {tab === 'guide' && <Guide />}
      </main>

      {/* BOTTOM NAV (THUMB ZONE, BIGGER) */}
      <nav
        className="fixed bottom-0 left-0 right-0 backdrop-blur"
        style={{
          backgroundColor: C.bg + 'f5',
          borderTop: `1px solid ${C.border}`,
          paddingBottom: 'env(safe-area-inset-bottom, 0px)',
        }}
      >
        <div className="grid grid-cols-4">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className="flex flex-col items-center justify-center gap-1 relative"
                style={{
                  height: 72,
                  color: active ? C.primary : C.textMuted,
                }}
              >
                {active && (
                  <div
                    className="absolute top-0 left-1/2 -translate-x-1/2"
                    style={{ width: 32, height: 3, backgroundColor: C.primary, borderRadius: 8 }}
                  />
                )}
                <Icon size={22} strokeWidth={active ? 2.25 : 1.75} />
                <span
                  className="text-[10px] tracking-widest"
                  style={{
                    fontFamily: 'Oswald, sans-serif',
                    letterSpacing: '0.2em',
                    fontWeight: active ? 700 : 500,
                  }}
                >
                  {t.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* MODALS */}
      {selectedWorkout && (
        <LogModal
          workout={selectedWorkout}
          existingLog={existingLog}
          shoes={shoeList}
          onClose={() => setSelectedWorkout(null)}
          onSave={() => { refreshData(); setSelectedWorkout(null); }}
          onDelete={() => { refreshData(); setSelectedWorkout(null); }}
        />
      )}
      {shoeModal && (
        <ShoeModal
          shoe={shoeModal.shoe}
          shoes={shoeList}
          onClose={() => setShoeModal(null)}
          onSaved={() => { refreshData(); setShoeModal(null); }}
        />
      )}

      {showWeightModal && (
        <WeightModal
          onClose={() => setShowWeightModal(false)}
          onSave={() => { refreshData(); setShowWeightModal(false); }}
        />
      )}
    </div>
  );
}
