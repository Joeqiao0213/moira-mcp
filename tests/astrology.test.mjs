import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as A from 'astronomy-engine';
import * as M from '../dist/astrology.js';

const PROJECT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;

function near(actual, expected, tolerance, message = '') {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${message} expected ${expected} ± ${tolerance}, got ${actual}`);
}

test('angle normalization and zodiac boundaries', () => {
  assert.equal(M.norm360(-30), 330);
  assert.equal(M.norm360(360), 0);
  assert.equal(M.norm360(750), 30);
  assert.equal(M.signName(0), 'Aries');
  assert.equal(M.signName(29.999), 'Aries');
  assert.equal(M.signName(30), 'Taurus');
  assert.equal(M.signName(90), 'Cancer');
  assert.equal(M.signName(180), 'Libra');
  assert.equal(M.signName(270), 'Capricorn');
  assert.equal(M.signName(-1), 'Pisces');
  assert.equal(M.signDegree(45.5), 15.5);
  assert.equal(M.signDegree(360), 0);
});

test('known-date geocentric longitudes (2000-01-01 and solstices/equinoxes)', () => {
  const t = new Date('2000-01-01T12:00:00Z');
  const p = Object.fromEntries(M.planetPositions(t).map((x) => [x.name, x]));
  near(p.Sun.longitude, 280.3687, 0.05, 'Sun 2000-01-01');
  near(p.Moon.longitude, 223.3239, 0.05, 'Moon 2000-01-01');
  assert.equal(p.Sun.sign, 'Capricorn');
  assert.equal(p.Moon.sign, 'Scorpio');

  // 2026 June solstice (~2026-06-21 08:24 UTC): Sun enters Cancer at 90°
  const jun = new Date('2026-06-21T08:25:00Z');
  near(M.eclipticLongitude(A.Body.Sun, jun), 90, 0.05, 'June solstice Sun');
  // 2026 December solstice (~2026-12-21 20:50 UTC): Sun enters Capricorn at 270°
  const dec = new Date('2026-12-21T20:50:00Z');
  near(M.eclipticLongitude(A.Body.Sun, dec), 270, 0.05, 'December solstice Sun');
  // 2026 March equinox (~2026-03-20 14:46 UTC): Sun enters Aries at 0°
  const mar = new Date('2026-03-20T14:46:00Z');
  const marLon = M.eclipticLongitude(A.Body.Sun, mar);
  assert.ok(marLon < 0.1 || marLon > 359.9, `March equinox Sun near 0°, got ${marLon}`);
});

test('retrograde flags match instantaneous longitude motion', () => {
  const dates = [
    '2000-01-01T12:00:00Z', '2000-03-15T12:00:00Z', '2000-08-01T12:00:00Z',
    '2024-04-20T12:00:00Z', '2026-06-15T12:00:00Z', '2026-11-28T12:00:00Z',
  ];
  let sawRetrograde = false;
  for (const s of dates) {
    const t = new Date(s);
    for (const p of M.planetPositions(t)) {
      const body = { Sun: A.Body.Sun, Moon: A.Body.Moon, Mercury: A.Body.Mercury, Venus: A.Body.Venus,
        Mars: A.Body.Mars, Jupiter: A.Body.Jupiter, Saturn: A.Body.Saturn, Uranus: A.Body.Uranus,
        Neptune: A.Body.Neptune, Pluto: A.Body.Pluto }[p.name];
      const before = M.eclipticLongitude(body, new Date(t.getTime() - 0.5 * 86400000));
      const after = M.eclipticLongitude(body, new Date(t.getTime() + 0.5 * 86400000));
      const delta = ((after - before + 540) % 360) - 180;
      assert.equal(p.retrograde, delta < 0, `${p.name} on ${s}`);
      if (p.retrograde) sawRetrograde = true;
      if (p.name === 'Sun' || p.name === 'Moon') assert.equal(p.retrograde, false);
    }
  }
  assert.ok(sawRetrograde, 'expected at least one retrograde planet in sample dates');
});

test('timezone and DST handling', () => {
  const d = { year: 2026, month: 6, day: 15 };
  const time = { hour: 10, minute: 30 };
  assert.equal(M.resolveZonedWallTime(d, time, 'Asia/Shanghai').toISOString(), '2026-06-15T02:30:00.000Z');
  assert.equal(M.resolveZonedWallTime({ year: 2026, month: 1, day: 15 }, time, 'America/New_York').toISOString(), '2026-01-15T15:30:00.000Z');
  assert.equal(M.resolveZonedWallTime(d, time, 'America/New_York').toISOString(), '2026-06-15T14:30:00.000Z');

  // utcOffset agrees with IANA zone when no DST oddity
  const viaOffset = M.resolveBirth({ birthDate: '2026-06-15', birthTime: '10:30', utcOffset: '+08:00', latitude: 31.23, longitude: 121.47 });
  const viaZone = M.resolveBirth({ birthDate: '2026-06-15', birthTime: '10:30', timezone: 'Asia/Shanghai', latitude: 31.23, longitude: 121.47 });
  assert.equal(viaOffset.utcInstant.toISOString(), viaZone.utcInstant.toISOString());
  assert.equal(viaOffset.utcInstant.toISOString(), '2026-06-15T02:30:00.000Z');

  // Spring-forward gap in America/New_York on 2026-03-08 at 02:30
  assert.throws(
    () => M.resolveZonedWallTime({ year: 2026, month: 3, day: 8 }, { hour: 2, minute: 30 }, 'America/New_York'),
    /does not exist.*daylight-saving/i,
  );
  // Fall-back ambiguity on 2026-11-01 at 01:30 resolves to the earlier (EDT, -04:00) occurrence
  assert.equal(
    M.resolveZonedWallTime({ year: 2026, month: 11, day: 1 }, { hour: 1, minute: 30 }, 'America/New_York').toISOString(),
    '2026-11-01T05:30:00.000Z',
  );
  // Same wall clock, two different zones produce different instants (no silent UTC assumption)
  const sh = M.resolveBirth({ birthDate: '2026-06-15', birthTime: '10:30', timezone: 'Asia/Shanghai', latitude: 31.23, longitude: 121.47 });
  const ny = M.resolveBirth({ birthDate: '2026-06-15', birthTime: '10:30', timezone: 'America/New_York', latitude: 40.71, longitude: -74.01 });
  assert.notEqual(sh.utcInstant.toISOString(), ny.utcInstant.toISOString());
});

test('Alcabitius houses match published reference and geometric constraints', () => {
  // Find a UTC instant with GAST = 113° near 2000-01-01 (eps ~ 23.44°).
  let lo = Date.UTC(2000, 0, 1);
  let hi = Date.UTC(2000, 0, 2);
  const f = (ms) => A.SiderealTime(A.MakeTime(new Date(ms))) * 15 - 113;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (f(lo) * f(mid) <= 0) hi = mid; else lo = mid;
  }
  const t = new Date((lo + hi) / 2);
  const a = M.calculateAlcabitius(t, 37, 0);
  // Reference sample: obl=23.45°, lat=37°, ST=113° (astrologysoftware Alcabitius table)
  near(a.midheaven, 111.2768, 0.02, 'MC');
  near(a.cusps[10], 138.6984, 0.02, 'cusp 11');
  near(a.cusps[11], 168.3206, 0.02, 'cusp 12');
  near(a.ascendant, 198.8521, 0.02, 'Asc');
  near(a.cusps[1], 231.6856, 0.02, 'cusp 2');
  near(a.cusps[2], 261.8532, 0.02, 'cusp 3');
  assert.equal(a.houseSystem, 'Alcabitius');

  // Monotonic cusps and axis oppositions across several places/times
  const cases = [
    ['2000-01-01T12:00:00Z', 37, 122],
    ['1990-06-15T02:30:00Z', 31.23, 121.47],
    ['2026-12-28T15:00:00Z', -33.87, 151.21],
    ['2024-02-29T23:15:00Z', 51.5, -0.12],
  ];
  for (const [s, lat, lon] of cases) {
    const c = M.calculateAlcabitius(new Date(s), lat, lon);
    assert.equal(c.cusps.length, 12);
    let total = 0;
    for (let i = 0; i < 12; i++) {
      const span = M.norm360(c.cusps[(i + 1) % 12] - c.cusps[i]);
      assert.ok(span > 0 && span < 180, `non-positive or absurd cusp span at ${s} house ${i + 1}: ${span}`);
      total += span;
    }
    near(total, 360, 1e-3, 'sum of cusp spans');
    near(c.cusps[0], c.ascendant, 1e-6, 'cusp 1 = Asc');
    near(c.cusps[9], c.midheaven, 1e-6, 'cusp 10 = MC');
    near(M.norm360(c.cusps[6] - c.cusps[0]), 180, 1e-4, 'cusp 7 = Asc + 180');
    near(M.norm360(c.cusps[3] - c.cusps[9]), 180, 1e-4, 'cusp 4 = MC + 180');

    // Independent check: Asc altitude = 0 using astronomy-engine Horizon
    const eps = A.e_tilt(A.MakeTime(new Date(s))).tobl * RAD;
    const l = c.ascendant * RAD;
    const ra = Math.atan2(Math.sin(l) * Math.cos(eps), Math.cos(l)) * DEG / 15;
    const dec = Math.asin(Math.sin(eps) * Math.sin(l)) * DEG;
    const alt = A.Horizon(new Date(s), new A.Observer(lat, lon, 0), ra, dec).altitude;
    near(alt, 0, 0.005, `Asc altitude at ${s}`);
  }
  assert.throws(() => M.calculateAlcabitius(new Date('2026-01-01T00:00:00Z'), 67, 0), /polar latitudes/);
});

test('sect and house placement', () => {
  const t = new Date('2000-01-01T12:00:00Z');
  const a = M.calculateAlcabitius(t, 37, 122);
  assert.equal(a.sect, 'nocturnal');
  // Midday in Beijing around the summer solstice should be diurnal
  const day = M.calculateAlcabitius(new Date('2026-06-21T04:00:00Z'), 39.9, 116.4);
  assert.equal(day.sect, 'diurnal');
  assert.equal(M.houseForLongitude(a.cusps[0], a.cusps), 1);
  assert.equal(M.houseForLongitude(a.cusps[9], a.cusps), 10);
  for (let h = 1; h <= 12; h++) {
    const mid = M.norm360(a.cusps[h - 1] + M.norm360(a.cusps[h % 12] - a.cusps[h - 1]) / 2);
    assert.equal(M.houseForLongitude(mid, a.cusps), h);
  }
});

test('aspect detection respects orb and wraps around 0°', () => {
  assert.equal(M.findAspect(10, 10)?.aspect, 'conjunction');
  assert.equal(M.findAspect(359, 1)?.aspect, 'conjunction');
  assert.equal(M.findAspect(359, 1)?.orb, 2);
  assert.equal(M.findAspect(70, 10)?.aspect, 'sextile');
  assert.equal(M.findAspect(100, 10)?.aspect, 'square');
  assert.equal(M.findAspect(130, 10)?.aspect, 'trine');
  assert.equal(M.findAspect(190, 10)?.aspect, 'opposition');
  assert.equal(M.findAspect(13.1, 10), null, 'outside 3° orb');
  assert.equal(M.findAspect(12.9, 10)?.aspect, 'conjunction');
  assert.equal(M.findAspect(10, 10, 0)?.orb, 0);
});

test('moon phase and next new/full moon', () => {
  const t = new Date('2000-01-01T12:00:00Z');
  const p = M.moonPhaseAt(t);
  assert.equal(p.name, 'Waning Crescent');
  near(p.illumination, 0.2301, 0.005, 'illumination');
  assert.equal(p.nextNewMoonUtc, '2000-01-06');
  assert.equal(p.nextFullMoonUtc, '2000-01-21');

  const full = M.moonPhaseAt(new Date('2000-01-21T04:40:00Z'));
  assert.equal(full.name, 'Full Moon');
  assert.ok(full.illumination > 0.99, `expected full illumination, got ${full.illumination}`);

  const fresh = M.moonPhaseAt(new Date('2000-01-06T18:15:00Z'));
  assert.equal(fresh.name, 'New Moon');
  assert.ok(fresh.illumination < 0.01, `expected near-zero illumination, got ${fresh.illumination}`);
});

test('annual profection and classical rulers', () => {
  const birth = { year: 1990, month: 6, day: 15 };
  const asc = M.calculateAlcabitius(new Date('1990-06-15T02:30:00Z'), 31.23, 121.47).ascendant;
  const ascSign = M.signName(asc);
  const p = M.annualProfection(birth, asc, { year: 2026, month: 6, day: 15 });
  assert.equal(p.age, 36);
  assert.equal(p.profectionYear, 37);
  assert.equal(p.house, 1);
  assert.equal(p.sign, ascSign);
  assert.equal(p.lord, M.CLASSICAL_RULERS[ascSign]);
  assert.equal(p.periodStartUtc, '2026-06-15');
  assert.equal(p.periodEndUtc, '2027-06-15');

  const before = M.annualProfection(birth, asc, { year: 2026, month: 6, day: 14 });
  assert.equal(before.age, 35);
  assert.equal(before.house, 12);
  assert.equal(before.periodStartUtc, '2025-06-15');
  assert.equal(before.periodEndUtc, '2026-06-15');

  // 12-year cycle repeats house/sign/lord
  const later = M.annualProfection(birth, asc, { year: 2038, month: 6, day: 15 });
  assert.equal(later.house, p.house);
  assert.equal(later.sign, p.sign);
  assert.equal(later.lord, p.lord);

  // Feb 29 birthday resolves to Feb 28 in a non-leap year
  const leapBirth = { year: 2000, month: 2, day: 29 };
  const leapP = M.annualProfection(leapBirth, 0, { year: 2026, month: 2, day: 28 });
  assert.equal(leapP.age, 26);
  assert.equal(leapP.periodStartUtc, '2026-02-28');
  assert.equal(leapP.periodEndUtc, '2027-02-28');

  assert.deepEqual(M.CLASSICAL_RULERS, {
    Aries: 'Mars', Taurus: 'Venus', Gemini: 'Mercury', Cancer: 'Moon',
    Leo: 'Sun', Virgo: 'Mercury', Libra: 'Venus', Scorpio: 'Mars',
    Sagittarius: 'Jupiter', Capricorn: 'Saturn', Aquarius: 'Saturn', Pisces: 'Jupiter',
  });
});

test('validation errors on invalid input', () => {
  assert.throws(() => M.parseDateOnly('2026-02-30'), /not a valid calendar date/);
  assert.throws(() => M.parseDateOnly('2026-13-01'), /not a valid calendar date|YYYY-MM-DD/);
  assert.throws(() => M.parseDateOnly('06/15/2026'), /YYYY-MM-DD/);
  assert.throws(() => M.parseTimeOnly('24:00'), /HH:MM/);
  assert.throws(() => M.parseUtcOffset('+15:00'), /utcOffset/);
  assert.throws(() => M.parseUtcOffset('08:00'), /utcOffset/);
  assert.throws(() => M.resolveBirth({ birthDate: '1990-06-15', birthTime: '10:30', latitude: 0, longitude: 0 }), /timezone \(IANA.*\) or utcOffset|specify either timezone/);
  assert.throws(() => M.resolveBirth({ birthDate: '1990-06-15', birthTime: '10:30', timezone: 'Asia/Shanghai', utcOffset: '+08:00', latitude: 0, longitude: 0 }), /not both/);
  assert.throws(() => M.resolveBirth({ birthDate: '1990-06-15', birthTime: '10:30', timezone: 'Mars/Olympus', latitude: 0, longitude: 0 }), /IANA time zone/);
  assert.throws(() => M.resolveBirth({ birthDate: '1990-06-15', latitude: 91, longitude: 0 }), /latitude/);
  assert.throws(() => M.resolveBirth({ birthDate: '1990-06-15', latitude: 0, longitude: -181 }), /longitude/);
  assert.throws(() => M.parseTargetInstant('2026-06-15T12:00:00'), /Z \/ explicit UTC offset/);
  assert.throws(() => M.annualProfection({ year: 1990, month: 6, day: 15 }, 0, { year: 1989, month: 6, day: 15 }), /earlier than birthDate/);
  const noTime = M.resolveBirth({ birthDate: '1990-06-15', latitude: 31, longitude: 121 });
  assert.equal(noTime.utcInstant, null);
  assert.match(noTime.timeNote, /Birth time required for Ascendant, houses and sect/);
});

test('determinism: identical inputs give identical outputs', () => {
  const birth = { birthDate: '1990-06-15', birthTime: '10:30', timezone: 'Asia/Shanghai', latitude: 31.23, longitude: 121.47 };
  const run = () => {
    const b = M.resolveBirth(birth);
    return JSON.stringify({
      planets: M.planetPositions(b.utcInstant),
      angles: M.calculateAlcabitius(b.utcInstant, birth.latitude, birth.longitude),
      moon: M.moonPhaseAt(b.utcInstant),
      prof: M.annualProfection(b.birthDate, M.calculateAlcabitius(b.utcInstant, birth.latitude, birth.longitude).ascendant, { year: 2026, month: 12, day: 28 }),
    });
  };
  assert.equal(run(), run());
});

test('no raw object interpolation in source templates', () => {
  const index = fs.readFileSync(path.join(PROJECT, 'src/index.ts'), 'utf8');
  // In tool handlers, `birth` is a ResolvedBirth whose birthDate/birthTime are structured objects.
  assert.doesNotMatch(index, /\$\{birth\.birthDate\}|\$\{birth\.birthTime\}/);
  assert.match(index, /formatBirthData\(birth, timezone, utcOffset\)/);
});

test('no network calls in shipped source', () => {
  const files = ['src/astrology.ts', 'src/index.ts'];
  for (const f of files) {
    const code = fs.readFileSync(path.join(PROJECT, f), 'utf8');
    assert.doesNotMatch(code, /\bfetch\s*\(|https?\.request|node:https?|axios|WebSocket|net\.connect|child_process/i, `${f} must not make network calls`);
  }
});
