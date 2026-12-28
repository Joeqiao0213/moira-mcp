// Moira MCP — local, offline, deterministic astronomical calculations.
// Uses MIT-licensed astronomy-engine for geocentric tropical ecliptic positions.
// No network calls, no API keys, no logging of user input.

import * as A from 'astronomy-engine';

export const UTM = 'utm_source=moira-mcp&utm_medium=mcp';
export const SITE_LINK = `https://mymoira.com/?${UTM}`;
export const NATAL_LINK = `https://mymoira.com/free-birth-chart?${UTM}`;
export const TRANSITS_LINK = `https://mymoira.com/transits-today?${UTM}`;
export const PROFECTION_LINK = `https://mymoira.com/annual-profections?${UTM}`;
export const DISCLAIMER =
  'Astrology is for symbolic reflection and entertainment only; it is not medical, legal, or financial advice, does not predict specific events, and should not be used in a fatalistic way.';

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;
const DAY_MS = 86400000;

export const SIGNS = [
  'Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo',
  'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces',
] as const;
export type SignName = (typeof SIGNS)[number];

export const PLANETS = [
  'Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter',
  'Saturn', 'Uranus', 'Neptune', 'Pluto',
] as const;
export type PlanetName = (typeof PLANETS)[number];

const BODY: Record<PlanetName, A.Body> = {
  Sun: A.Body.Sun,
  Moon: A.Body.Moon,
  Mercury: A.Body.Mercury,
  Venus: A.Body.Venus,
  Mars: A.Body.Mars,
  Jupiter: A.Body.Jupiter,
  Saturn: A.Body.Saturn,
  Uranus: A.Body.Uranus,
  Neptune: A.Body.Neptune,
  Pluto: A.Body.Pluto,
};

// Traditional (classical) rulers used in Hellenistic annual profection.
export const CLASSICAL_RULERS: Record<SignName, PlanetName> = {
  Aries: 'Mars', Taurus: 'Venus', Gemini: 'Mercury', Cancer: 'Moon',
  Leo: 'Sun', Virgo: 'Mercury', Libra: 'Venus', Scorpio: 'Mars',
  Sagittarius: 'Jupiter', Capricorn: 'Saturn', Aquarius: 'Saturn', Pisces: 'Jupiter',
};

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

export function norm360(deg: number): number {
  const r = deg % 360;
  return r < 0 ? r + 360 : r;
}

function signedDelta(a: number, b: number): number {
  return ((a - b + 540) % 360) - 180;
}

function angularSeparation(a: number, b: number): number {
  const d = Math.abs(signedDelta(a, b));
  return d > 180 ? 360 - d : d;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function round(v: number, digits = 2): number {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
}

export function signName(lon: number): SignName {
  return SIGNS[Math.floor(norm360(lon) / 30) % 12];
}

export function signDegree(lon: number): number {
  return norm360(lon) % 30;
}

export function formatZodiac(lon: number): string {
  return `${round(signDegree(lon)).toFixed(2)}° ${signName(lon)} (${round(norm360(lon)).toFixed(2)}°)`;
}

export function ordinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  const suffix = ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th';
  return `${n}${suffix}`;
}

// ---------- Date / time parsing and timezone handling ----------

export interface CalendarDate {
  year: number;
  month: number;
  day: number;
}

export function parseDateOnly(value: string, field = 'date'): CalendarDate {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new ValidationError(`${field} must be a calendar date in YYYY-MM-DD format.`);
  }
  const [y, m, d] = value.split('-').map(Number);
  if (y < 1800 || y > 2200) {
    throw new ValidationError(`${field} year must be between 1800 and 2200.`);
  }
  const check = new Date(Date.UTC(y, m - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) {
    throw new ValidationError(`${field} is not a valid calendar date: ${value}.`);
  }
  return { year: y, month: m, day: d };
}

export function parseTimeOnly(value: string): { hour: number; minute: number } {
  if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    throw new ValidationError('birthTime must be 24-hour HH:MM (00:00–23:59).');
  }
  const [hour, minute] = value.split(':').map(Number);
  return { hour, minute };
}

export function parseUtcOffset(value: string): number {
  const m = /^([+-])(0\d|1[0-4]):([0-5]\d)$/.exec(value);
  if (!m) {
    throw new ValidationError('utcOffset must be an explicit offset like +08:00 or -05:00 (HH 00–14).');
  }
  const minutes = Number(m[2]) * 60 + Number(m[3]);
  return (m[1] === '+' ? 1 : -1) * minutes;
}

export function isValidTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

function offsetMinutesAt(utcMs: number, timeZone: string): number {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hourCycle: 'h23',
  });
  const parts = fmt.formatToParts(new Date(utcMs));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? '0');
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return Math.round((asUtc - utcMs) / 60000);
}

function wallFieldsAt(utcMs: number, timeZone: string): string {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
  return fmt.format(new Date(utcMs));
}

/**
 * Convert a local wall-clock time in an IANA timezone to an exact UTC instant.
 * Spring-forward gaps are rejected; fall-back ambiguities resolve to the earlier
 * (first) occurrence, deterministically.
 */
export function resolveZonedWallTime(
  date: CalendarDate,
  time: { hour: number; minute: number },
  timeZone: string,
  field = 'timezone',
): Date {
  if (!isValidTimeZone(timeZone)) {
    throw new ValidationError(`${field} is not a valid IANA time zone: ${timeZone}.`);
  }
  const wallAsUtc = Date.UTC(date.year, date.month - 1, date.day, time.hour, time.minute);
  const wallKey = `${date.year}-${String(date.month).padStart(2, '0')}-${String(date.day).padStart(2, '0')}, ${String(time.hour).padStart(2, '0')}:${String(time.minute).padStart(2, '0')}`;

  // Candidate offsets around this wall time (covers a DST transition).
  const offsets = new Set<number>([
    offsetMinutesAt(wallAsUtc - DAY_MS, timeZone),
    offsetMinutesAt(wallAsUtc, timeZone),
    offsetMinutesAt(wallAsUtc + DAY_MS, timeZone),
  ]);
  const candidates = [...offsets]
    .map((off) => wallAsUtc - off * 60000)
    .filter((instant) => wallFieldsAt(instant, timeZone) === wallKey)
    .sort((a, b) => a - b);

  if (candidates.length === 0) {
    throw new ValidationError(
      `Local time ${wallKey} does not exist in ${timeZone} (daylight-saving time gap). Choose another time.`,
    );
  }
  // Ambiguous fall-back times: choose the first occurrence.
  return new Date(candidates[0]);
}

export interface BirthInput {
  birthDate: string;
  birthTime?: string;
  timezone?: string;
  utcOffset?: string;
  latitude: number;
  longitude: number;
}

export interface ResolvedBirth {
  birthDate: CalendarDate;
  birthTime?: { hour: number; minute: number };
  utcInstant: Date | null;
  latitude: number;
  longitude: number;
  timeNote: string;
}

export function resolveBirth(birth: BirthInput): ResolvedBirth {
  const date = parseDateOnly(birth.birthDate, 'birthDate');
  if (!Number.isFinite(birth.latitude) || birth.latitude < -90 || birth.latitude > 90) {
    throw new ValidationError('latitude must be a decimal degree between -90 and 90 (south negative).');
  }
  if (!Number.isFinite(birth.longitude) || birth.longitude < -180 || birth.longitude > 180) {
    throw new ValidationError('longitude must be a decimal degree between -180 and 180 (west negative).');
  }
  if (birth.timezone !== undefined && birth.utcOffset !== undefined) {
    throw new ValidationError('Provide either timezone (IANA) or utcOffset (±HH:MM), not both.');
  }
  if (birth.timezone !== undefined && !isValidTimeZone(birth.timezone)) {
    throw new ValidationError(`timezone is not a valid IANA time zone: ${birth.timezone}.`);
  }
  if (birth.utcOffset !== undefined) parseUtcOffset(birth.utcOffset);

  if (birth.birthTime === undefined) {
    return {
      birthDate: date,
      utcInstant: null,
      latitude: birth.latitude,
      longitude: birth.longitude,
      timeNote: 'Birth time required for Ascendant, houses and sect — as Moira notes on its site.',
    };
  }

  const time = parseTimeOnly(birth.birthTime);
  if (birth.timezone === undefined && birth.utcOffset === undefined) {
    throw new ValidationError(
      'When birthTime is provided, specify either timezone (IANA, e.g. Asia/Shanghai) or utcOffset (e.g. +08:00).',
    );
  }
  const utcInstant = birth.timezone !== undefined
    ? resolveZonedWallTime(date, time, birth.timezone)
    : new Date(Date.UTC(date.year, date.month - 1, date.day, time.hour, time.minute) - parseUtcOffset(birth.utcOffset!) * 60000);

  return {
    birthDate: date,
    birthTime: time,
    utcInstant,
    latitude: birth.latitude,
    longitude: birth.longitude,
    timeNote: `Local time ${birth.birthDate} ${birth.birthTime} (${birth.timezone ?? `UTC${birth.utcOffset}`}) = ${utcInstant.toISOString()} UTC.`,
  };
}

/** Parse a target date (YYYY-MM-DD → 12:00 UTC) or explicit ISO datetime. */
export function parseTargetInstant(value?: string): { instant: Date; label: string } {
  if (value === undefined) {
    const now = new Date();
    return { instant: now, label: `${now.toISOString()} (current UTC)` };
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const d = parseDateOnly(value, 'date');
    return { instant: new Date(Date.UTC(d.year, d.month - 1, d.day, 12, 0, 0)), label: `${value} 12:00 UTC` };
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(Z|[+-]\d{2}:\d{2})$/.test(value)) {
    const instant = new Date(value);
    if (!Number.isFinite(instant.getTime())) {
      throw new ValidationError(`date is not a valid ISO datetime: ${value}.`);
    }
    const d = instant.toISOString().slice(0, 10);
    parseDateOnly(d, 'date');
    return { instant, label: `${instant.toISOString()} UTC` };
  }
  throw new ValidationError(
    'date must be YYYY-MM-DD (interpreted as 12:00 UTC) or an ISO datetime with Z / explicit UTC offset, e.g. 2026-06-15T18:30:00Z.',
  );
}

// ---------- Geocentric tropical ecliptic positions ----------

export interface PlanetPosition {
  name: PlanetName;
  longitude: number;
  sign: SignName;
  degreeInSign: number;
  retrograde: boolean;
}

export function eclipticLongitude(body: A.Body, time: Date): number {
  return norm360(A.Ecliptic(A.GeoVector(body, A.MakeTime(time), true)).elon);
}

export function isRetrograde(body: A.Body, time: Date): boolean {
  const before = eclipticLongitude(body, new Date(time.getTime() - 0.5 * DAY_MS));
  const after = eclipticLongitude(body, new Date(time.getTime() + 0.5 * DAY_MS));
  return signedDelta(after, before) < 0;
}

export function planetPositions(time: Date): PlanetPosition[] {
  return PLANETS.map((name) => {
    const lon = eclipticLongitude(BODY[name], time);
    return {
      name,
      longitude: round(lon, 4),
      sign: signName(lon),
      degreeInSign: round(signDegree(lon), 4),
      retrograde: isRetrograde(BODY[name], time),
    };
  });
}

function raToEclipticLon(raDeg: number, obliquity: number): number {
  const sinRa = Math.sin(raDeg * RAD);
  const cosRa = Math.cos(raDeg * RAD);
  return norm360(Math.atan2(sinRa, cosRa * Math.cos(obliquity * RAD)) * DEG);
}

export interface ChartAngles {
  ascendant: number;
  midheaven: number;
  /** Alcabitius cusps in house order 1..12 (index 0 = cusp 1 = Asc, index 9 = cusp 10 = MC). */
  cusps: number[];
  houseSystem: 'Alcabitius';
  sect: 'diurnal' | 'nocturnal';
}

/**
 * Alcabitius house cusps: trisect the semi-diurnal and semi-nocturnal arcs of
 * the Ascendant along the celestial equator and project onto the ecliptic.
 * Asc and MC are the true horizon/meridian intersections with the ecliptic.
 */
export function calculateAlcabitius(time: Date, latitude: number, longitude: number): ChartAngles {
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
    throw new ValidationError('latitude must be between -90 and 90.');
  }
  if (Math.abs(latitude) >= 66) {
    throw new ValidationError('Alcabitius houses are not defined at polar latitudes (|latitude| >= 66°).');
  }
  const t = A.MakeTime(time);
  // astronomy-engine returns Greenwich Apparent Sidereal Time in hours [0,24).
  const theta = norm360(A.SiderealTime(t) * 15 + longitude);
  const eps = A.e_tilt(t).tobl;
  const tanPhi = Math.tan(latitude * RAD);
  const sinEps = Math.sin(eps * RAD);

  // Fixed-point solution for the eastern horizon intersection with the ecliptic.
  let asc = raToEclipticLon(theta + 90, eps);
  for (let i = 0; i < 40; i++) {
    const dec = Math.asin(clamp(sinEps * Math.sin(asc * RAD), -1, 1)) * DEG;
    const ad = Math.asin(clamp(tanPhi * Math.tan(dec * RAD), -1, 1)) * DEG;
    const next = raToEclipticLon(theta + 90 + ad, eps);
    if (Math.abs(signedDelta(next, asc)) < 1e-10) {
      asc = next;
      break;
    }
    asc = next;
  }
  const mc = raToEclipticLon(theta, eps);

  const decAsc = Math.asin(clamp(sinEps * Math.sin(asc * RAD), -1, 1)) * DEG;
  const ad = Math.asin(clamp(tanPhi * Math.tan(decAsc * RAD), -1, 1)) * DEG;
  const sda = 90 + ad;
  const sna = 90 - ad;
  const d = sda / 3;
  const n = sna / 3;

  // Walk RA from cusp 10 (RA = theta) through all 12 cusps, alternating D / N thirds.
  const cusps = new Array<number>(12);
  let ra = theta;
  for (let step = 0; step < 12; step++) {
    const idx = (9 + step) % 12;
    cusps[idx] = round(raToEclipticLon(ra, eps), 6);
    const increment = step < 3 || (step >= 6 && step < 9) ? d : n;
    ra += increment;
  }
  // Pin the angular cusps to the exact horizon/meridian intersections.
  cusps[0] = round(norm360(asc), 6);
  cusps[9] = round(norm360(mc), 6);

  // Sect: Sun above the geometric horizon at birth.
  const sunLon = eclipticLongitude(A.Body.Sun, time);
  const sunDec = Math.asin(clamp(sinEps * Math.sin(sunLon * RAD), -1, 1)) * DEG;
  // tan(alpha) = tan(lambda) * cos(eps) -> alpha = atan2(sin(lambda)*cos(eps), cos(lambda))
  const sunAlpha = norm360(Math.atan2(Math.sin(sunLon * RAD) * Math.cos(eps * RAD), Math.cos(sunLon * RAD)) * DEG);
  const hourAngle = (theta - sunAlpha) * RAD;
  const sinAlt = Math.sin(latitude * RAD) * Math.sin(sunDec * RAD)
    + Math.cos(latitude * RAD) * Math.cos(sunDec * RAD) * Math.cos(hourAngle);
  const sect = sinAlt > 0 ? 'diurnal' : 'nocturnal';

  return {
    ascendant: round(norm360(asc), 6),
    midheaven: round(norm360(mc), 6),
    cusps,
    houseSystem: 'Alcabitius',
    sect,
  };
}

export function houseForLongitude(lon: number, cusps: number[]): number {
  const target = norm360(lon);
  for (let i = 0; i < 12; i++) {
    const span = norm360(cusps[(i + 1) % 12] - cusps[i]);
    if (norm360(target - cusps[i]) < span) return i + 1;
  }
  return 12;
}

export function formatPlanetLine(p: PlanetPosition, house?: number): string {
  const houseText = house === undefined ? '' : ` · ${ordinal(house)} house`;
  return `- **${p.name}:** ${formatZodiac(p.longitude)}${houseText}${p.retrograde ? ' — Rx (retrograde)' : ''}`;
}

// ---------- Aspects ----------

export const ASPECTS = [
  { name: 'conjunction', angle: 0 },
  { name: 'sextile', angle: 60 },
  { name: 'square', angle: 90 },
  { name: 'trine', angle: 120 },
  { name: 'opposition', angle: 180 },
] as const;
export type AspectName = (typeof ASPECTS)[number]['name'];

export interface AspectHit {
  aspect: AspectName;
  orb: number;
  separation: number;
}

export function findAspect(transitLon: number, natalLon: number, orbLimit = 3): AspectHit | null {
  const separation = angularSeparation(transitLon, natalLon);
  let best: AspectHit | null = null;
  for (const a of ASPECTS) {
    const orb = Math.abs(separation - a.angle);
    if (orb <= orbLimit && (best === null || orb < best.orb)) {
      best = { aspect: a.name, orb: round(orb, 2), separation: round(separation, 2) };
    }
  }
  return best;
}

// ---------- Moon phase ----------

export interface MoonPhaseInfo {
  name: string;
  elongation: number;
  illumination: number;
  nextNewMoonUtc: string;
  nextFullMoonUtc: string;
}

const PHASE_NAMES = [
  'New Moon', 'Waxing Crescent', 'First Quarter', 'Waxing Gibbous',
  'Full Moon', 'Waning Gibbous', 'Last Quarter', 'Waning Crescent',
];

export function moonPhaseAt(time: Date): MoonPhaseInfo {
  const elongation = norm360(A.MoonPhase(A.MakeTime(time)));
  const index = Math.floor(((elongation + 22.5) % 360) / 45);
  const illumination = A.Illumination(A.Body.Moon, A.MakeTime(time)).phase_fraction;
  const start = new Date(time.getTime() + 60000); // strictly after `time`
  const nextNew = A.SearchMoonPhase(0, start, 40);
  const nextFull = A.SearchMoonPhase(180, start, 40);
  return {
    name: PHASE_NAMES[index],
    elongation: round(elongation, 2),
    illumination: round(illumination, 4),
    nextNewMoonUtc: nextNew ? nextNew.date.toISOString().slice(0, 10) : 'not found within 40 days',
    nextFullMoonUtc: nextFull ? nextFull.date.toISOString().slice(0, 10) : 'not found within 40 days',
  };
}

// ---------- Annual profection ----------

export interface ProfectionInfo {
  age: number;
  profectionYear: number;
  house: number;
  sign: SignName;
  lord: PlanetName;
  periodStartUtc: string;
  periodEndUtc: string;
  houseSystemNote: string;
}

function anniversaryDate(birth: CalendarDate, yearsLater: number): Date {
  // Feb 29 in a non-leap year resolves to Feb 28.
  const y = birth.year + yearsLater;
  const maxDay = new Date(Date.UTC(y, birth.month, 0)).getUTCDate();
  return new Date(Date.UTC(y, birth.month - 1, Math.min(birth.day, maxDay)));
}

export function annualProfection(birth: CalendarDate, ascendantLon: number, targetDate: CalendarDate): ProfectionInfo {
  const ascSignIndex = Math.floor(norm360(ascendantLon) / 30) % 12;
  const birthdayThisYear = anniversaryDate(birth, targetDate.year - birth.year);
  const targetUtc = Date.UTC(targetDate.year, targetDate.month - 1, targetDate.day);
  let age = targetDate.year - birth.year;
  if (targetUtc < birthdayThisYear.getTime()) age -= 1;
  if (age < 0) throw new ValidationError('date cannot be earlier than birthDate.');

  const house = (age % 12) + 1;
  const sign = SIGNS[(ascSignIndex + house - 1) % 12];
  return {
    age,
    profectionYear: age + 1,
    house,
    sign,
    lord: CLASSICAL_RULERS[sign],
    periodStartUtc: anniversaryDate(birth, age).toISOString().slice(0, 10),
    periodEndUtc: anniversaryDate(birth, age + 1).toISOString().slice(0, 10),
    houseSystemNote:
      'Annual profection counts whole-sign houses from the natal Ascendant sign (standard Hellenistic timing method), independently of the Alcabitius natal house cusps.',
  };
}
