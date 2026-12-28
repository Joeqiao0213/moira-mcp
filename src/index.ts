#!/usr/bin/env node
// Moira MCP server — offline, local, deterministic Hellenistic astrology calculations.
// No network requests at runtime, no API keys, no telemetry, no logging of user input.

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import {
  DISCLAIMER,
  NATAL_LINK,
  PROFECTION_LINK,
  SITE_LINK,
  TRANSITS_LINK,
  ValidationError,
  annualProfection,
  calculateAlcabitius,
  findAspect,
  formatPlanetLine,
  formatZodiac,
  houseForLongitude,
  moonPhaseAt,
  ordinal,
  parseDateOnly,
  parseTargetInstant,
  planetPositions,
  resolveBirth,
  type PlanetPosition,
} from './astrology.js';

const birthDateField = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'birthDate must be YYYY-MM-DD.')
  .describe('Birth date in YYYY-MM-DD format.');
const birthTimeField = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'birthTime must be 24-hour HH:MM.')
  .optional().describe('Local birth time in 24-hour HH:MM. Optional; without it only planets are returned.');
const timezoneField = z.string().optional()
  .describe('IANA time zone of the birth place, e.g. Asia/Shanghai. Provide either timezone or utcOffset when birthTime is given.');
const utcOffsetField = z.string().optional()
  .describe('Explicit UTC offset of the birth place, e.g. +08:00 or -05:00. Mutually exclusive with timezone.');
const latitudeField = z.number().min(-90).max(90)
  .describe('Birth latitude in decimal degrees (south negative).');
const longitudeField = z.number().min(-180).max(180)
  .describe('Birth longitude in decimal degrees (west negative).');
const dateField = z.string().optional()
  .describe('YYYY-MM-DD (interpreted as 12:00 UTC) or ISO datetime with Z / explicit offset. Defaults to current UTC.');

function ok(text: string) {
  return { content: [{ type: 'text' as const, text }] };
}

function fail(message: string) {
  return { content: [{ type: 'text' as const, text: message }], isError: true as const };
}

function handleError(err: unknown) {
  if (err instanceof ValidationError) return fail(`Validation error: ${err.message}`);
  return fail(`Calculation error: ${err instanceof Error ? err.message : String(err)}`);
}

function footer(toolLink: string, cta: string): string {
  return [
    '---',
    '',
    `[${cta}](${toolLink})`,
    `[Moira MCP home](${SITE_LINK})`,
    '',
    `*${DISCLAIMER}*`,
  ].join('\n');
}

function formatAngles(asc: number, mc: number, cusps: number[], sect: string): string[] {
  return [
    '## Angles & Houses (Tropical · Alcabitius)',
    '',
    `- **Ascendant:** ${formatZodiac(asc)}`,
    `- **Midheaven (MC):** ${formatZodiac(mc)}`,
    `- **Sect:** ${sect === 'diurnal' ? 'Diurnal (Sun above the horizon)' : 'Nocturnal (Sun below the horizon)'}`,
    '',
    '| House | Cusp |',
    '| --- | --- |',
    ...cusps.map((c, i) => `| ${i + 1} | ${formatZodiac(c)} |`),
  ];
}

function formatBirthData(
  birth: ReturnType<typeof resolveBirth>,
  timezone?: string,
  utcOffset?: string,
): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const date = `${birth.birthDate.year}-${pad(birth.birthDate.month)}-${pad(birth.birthDate.day)}`;
  const time = birth.birthTime
    ? `${pad(birth.birthTime.hour)}:${pad(birth.birthTime.minute)}`
    : null;
  const zone = timezone ?? (utcOffset !== undefined ? `UTC${utcOffset}` : null);
  const when = time && zone ? `${date} ${time} ${zone}` : `${date} (no time)`;
  return `${when}, lat ${birth.latitude}, lon ${birth.longitude}`;
}

function aspectLines(transits: PlanetPosition[], natalTargets: { label: string; lon: number }[]): string[] {
  const hits: string[] = [];
  for (const t of transits) {
    for (const n of natalTargets) {
      const hit = findAspect(t.longitude, n.lon, 3);
      if (hit) {
        hits.push(`- **${t.name} (transit) ${hit.aspect} ${n.label} (natal)** — orb ${hit.orb.toFixed(2)}°`);
      }
    }
  }
  return hits.length > 0 ? hits : ['No major aspects (conjunction, sextile, square, trine, opposition) within 3° orb.'];
}

const server = new McpServer(
  { name: 'moira-mcp', version: '0.1.2' },
  { capabilities: { tools: {} } },
);

// 1. calculate_natal_chart
server.registerTool(
  'calculate_natal_chart',
  {
    title: 'Calculate Natal Chart',
    description:
      'Compute a tropical geocentric natal chart using Alcabitius houses: 10 planets (with retrograde flags), Ascendant, MC, 12 house cusps, diurnal/nocturnal sect, and planet house placements. Local birth time with an IANA timezone or explicit UTC offset is required for angles, houses and sect; without it, planets only are returned.',
    inputSchema: {
      birthDate: birthDateField,
      birthTime: birthTimeField,
      timezone: timezoneField,
      utcOffset: utcOffsetField,
      latitude: latitudeField,
      longitude: longitudeField,
    },
  },
  async ({ birthDate, birthTime, timezone, utcOffset, latitude, longitude }) => {
    try {
      const birth = resolveBirth({ birthDate, birthTime, timezone, utcOffset, latitude, longitude });
      const planets = planetPositions(birth.utcInstant ?? new Date(Date.UTC(
        birth.birthDate.year, birth.birthDate.month - 1, birth.birthDate.day, 12, 0, 0,
      )));
      const lines = [
        '# Moira Natal Chart',
        '',
        birth.timeNote,
        '',
        '## Planets (Geocentric · Tropical)',
        '',
      ];
      if (birth.utcInstant === null) {
        lines.push(...planets.map((p) => formatPlanetLine(p)));
        lines.push(
          '',
          '## Symbolic Note',
          '',
          'In Hellenistic practice, planetary positions are read together with places and time layers rather than as fixed verdicts. Provide a birth time to add the Ascendant, Alcabitius houses and sect.',
          '',
          footer(NATAL_LINK, 'Calculate the free birth chart on Moira'),
        );
        return ok(lines.join('\n'));
      }
      const angles = calculateAlcabitius(birth.utcInstant, latitude, longitude);
      lines.push(...planets.map((p) => formatPlanetLine(p, houseForLongitude(p.longitude, angles.cusps))));
      lines.push(
        '',
        ...formatAngles(angles.ascendant, angles.midheaven, angles.cusps, angles.sect),
        '',
        '## Symbolic Note',
        '',
        'Hellenistic astrology treats the chart as a symbolic map of planetary powers, places and time layers. The Ascendant opens the house sequence, and diurnal or nocturnal sect frames the chart; neither implies a fixed outcome.',
        '',
        footer(NATAL_LINK, 'Calculate the free birth chart on Moira'),
      );
      return ok(lines.join('\n'));
    } catch (err) {
      return handleError(err);
    }
  },
);

// 2. calculate_transits
server.registerTool(
  'calculate_transits',
  {
    title: 'Calculate Transits',
    description:
      'Compute geocentric tropical transiting planet positions for a date and their aspects (conjunction, sextile, square, trine, opposition; orb <= 3°) to natal planets and, when a birth time is supplied, the natal angles (Asc, Desc, MC, IC). Reports geometric aspects only, with no good/bad judgment.',
    inputSchema: {
      birthDate: birthDateField,
      birthTime: birthTimeField,
      timezone: timezoneField,
      utcOffset: utcOffsetField,
      latitude: latitudeField,
      longitude: longitudeField,
      date: dateField,
    },
  },
  async ({ birthDate, birthTime, timezone, utcOffset, latitude, longitude, date }) => {
    try {
      const birth = resolveBirth({ birthDate, birthTime, timezone, utcOffset, latitude, longitude });
      const target = parseTargetInstant(date);
      const natalInstant = birth.utcInstant ?? new Date(Date.UTC(
        birth.birthDate.year, birth.birthDate.month - 1, birth.birthDate.day, 12, 0, 0,
      ));
      const natalPlanets = planetPositions(natalInstant);
      const transitPlanets = planetPositions(target.instant);
      const targets: { label: string; lon: number }[] = natalPlanets.map((p) => ({
        label: p.name,
        lon: p.longitude,
      }));
      let angleNote = 'Birth time not provided — natal angle transits are omitted.';
      if (birth.utcInstant) {
        const angles = calculateAlcabitius(birth.utcInstant, latitude, longitude);
        targets.push(
          { label: 'Ascendant', lon: angles.ascendant },
          { label: 'Descendant', lon: (angles.ascendant + 180) % 360 },
          { label: 'MC', lon: angles.midheaven },
          { label: 'IC', lon: (angles.midheaven + 180) % 360 },
        );
        angleNote = 'Natal angles included: Ascendant, Descendant, MC, IC.';
      }
      const lines = [
        '# Moira Transits',
        '',
        `**Target:** ${target.label}`,
        `**Birth data:** ${formatBirthData(birth, timezone, utcOffset)}`,
        '',
        '## Transiting Planets (Geocentric · Tropical)',
        '',
        ...transitPlanets.map((p) => formatPlanetLine(p)),
        '',
        '## Major Aspects to Natal Chart (orb ≤ 3°)',
        '',
        ...aspectLines(transitPlanets, targets),
        '',
        '## Symbolic Note',
        '',
        `Aspects describe angular geometry only, without good/bad judgment. ${angleNote}`,
        '',
        footer(TRANSITS_LINK, 'Explore transits on Moira'),
      ];
      return ok(lines.join('\n'));
    } catch (err) {
      return handleError(err);
    }
  },
);

// 3. get_sky_positions
server.registerTool(
  'get_sky_positions',
  {
    title: 'Get Sky Positions',
    description:
      'Get tropical geocentric ecliptic positions and retrograde flags for the 10 planets at a given date (default: current UTC), plus a short lunar phase summary.',
    inputSchema: { date: dateField },
  },
  async ({ date }) => {
    try {
      const target = parseTargetInstant(date);
      const planets = planetPositions(target.instant);
      const phase = moonPhaseAt(target.instant);
      const lines = [
        '# Moira Sky Positions',
        '',
        `**Instant:** ${target.label}`,
        '',
        '## Planets (Geocentric · Tropical)',
        '',
        ...planets.map((p) => formatPlanetLine(p)),
        '',
        `**Moon phase:** ${phase.name} (${(phase.illumination * 100).toFixed(1)}% illuminated).`,
        '',
        footer(TRANSITS_LINK, 'Check today’s sky on Moira'),
      ];
      return ok(lines.join('\n'));
    } catch (err) {
      return handleError(err);
    }
  },
);

// 4. get_moon_phase
server.registerTool(
  'get_moon_phase',
  {
    title: 'Get Moon Phase',
    description:
      'Get the Moon phase name, illuminated fraction and the next new and full moon dates (UTC) for a given date (default: current UTC).',
    inputSchema: { date: dateField },
  },
  async ({ date }) => {
    try {
      const target = parseTargetInstant(date);
      const phase = moonPhaseAt(target.instant);
      const lines = [
        '# Moira Moon Phase',
        '',
        `**Instant:** ${target.label}`,
        '',
        `- **Phase:** ${phase.name}`,
        `- **Illumination:** ${(phase.illumination * 100).toFixed(2)}%`,
        `- **Sun–Moon elongation:** ${phase.elongation.toFixed(2)}°`,
        `- **Next New Moon (UTC):** ${phase.nextNewMoonUtc}`,
        `- **Next Full Moon (UTC):** ${phase.nextFullMoonUtc}`,
        '',
        '## Symbolic Note',
        '',
        'Lunar phases mark a repeating cycle of light and dark; use it as a rhythm for reflection rather than a prediction of events.',
        '',
        footer(TRANSITS_LINK, 'View lunar and transit tools on Moira'),
      ];
      return ok(lines.join('\n'));
    } catch (err) {
      return handleError(err);
    }
  },
);

// 5. get_annual_profection
server.registerTool(
  'get_annual_profection',
  {
    title: 'Get Annual Profection',
    description:
      'Compute a Hellenistic annual profection for a target date (default: today UTC): age, profection year, whole-sign house from the natal Ascendant, sign, classical time lord, and the birthday-to-birthday period. Birth time with timezone or utcOffset is required to determine the Ascendant.',
    inputSchema: {
      birthDate: birthDateField,
      birthTime: birthTimeField,
      timezone: timezoneField,
      utcOffset: utcOffsetField,
      latitude: latitudeField,
      longitude: longitudeField,
      date: dateField,
    },
  },
  async ({ birthDate, birthTime, timezone, utcOffset, latitude, longitude, date }) => {
    try {
      const birth = resolveBirth({ birthDate, birthTime, timezone, utcOffset, latitude, longitude });
      if (!birth.utcInstant) {
        return fail(
          'Validation error: Birth time (with timezone or utcOffset) is required to determine the Ascendant sign and the annual profection house. Birth date alone cannot determine the profection.',
        );
      }
      const target = parseTargetInstant(date);
      parseDateOnly(target.instant.toISOString().slice(0, 10), 'date');
      const angles = calculateAlcabitius(birth.utcInstant, latitude, longitude);
      const prof = annualProfection(
        birth.birthDate,
        angles.ascendant,
        {
          year: Number(target.instant.toISOString().slice(0, 4)),
          month: Number(target.instant.toISOString().slice(5, 7)),
          day: Number(target.instant.toISOString().slice(8, 10)),
        },
      );
      const lines = [
        '# Moira Annual Profection',
        '',
        `**Target:** ${target.label}`,
        `**Ascendant:** ${formatZodiac(angles.ascendant)}`,
        '',
        `- **Age:** ${prof.age}`,
        `- **Profection year:** ${prof.profectionYear}`,
        `- **Profection house:** ${ordinal(prof.house)} house (${prof.sign})`,
        `- **Annual time lord (classical ruler):** ${prof.lord}`,
        `- **Period (UTC):** ${prof.periodStartUtc} → ${prof.periodEndUtc}`,
        '',
        '## Method Note',
        '',
        prof.houseSystemNote,
        '',
        '## Symbolic Note',
        '',
        'Annual profection is a timing layer that highlights one whole-sign house for a year; it is a lens for reflection, not a promise that specific events will occur.',
        '',
        footer(PROFECTION_LINK, 'Explore annual profections on Moira'),
      ];
      return ok(lines.join('\n'));
    } catch (err) {
      return handleError(err);
    }
  },
);

// 6. about_moira
server.registerTool(
  'about_moira',
  {
    title: 'About Moira MCP',
    description:
      'Overview of Moira MCP: the Hellenistic method, the six local tools, example prompts, privacy guarantees, disclaimer and Moira website link.',
    inputSchema: {},
  },
  async () => {
    const text = [
      '# About Moira MCP',
      '',
      'Moira is an online Hellenistic astrology resource emphasizing method and layers of time. Its free calculators cover birth charts, transits, annual profections, moon phases and more; full seven-area interpretations, forecast reports, synastry and Ask features are part of its optional paid membership on the site.',
      '',
      'Moira MCP is a thin, open-source companion: it performs local, general-purpose tropical astronomy and returns short, structured symbolic notes. It does not include the website interpretation library, paid reports, or any proprietary backend.',
      '',
      '## Tools',
      '',
      '- `calculate_natal_chart` — tropical natal positions with Alcabitius houses, Asc/MC, sect and house placements (planets only without birth time).',
      '- `calculate_transits` — transiting planets and major aspects (orb ≤ 3°) to natal planets and angles.',
      '- `get_sky_positions` — current or dated geocentric planet positions and retrograde flags.',
      '- `get_moon_phase` — phase name, illumination and next new/full moon dates (UTC).',
      '- `get_annual_profection` — Hellenistic annual profection house, sign and classical time lord.',
      '- `about_moira` — this overview.',
      '',
      'Conventions: tropical zodiac, geocentric ecliptic longitudes, Alcabitius natal houses, Whole Sign houses for annual profections, UTC-based astronomy engine (MIT-licensed `astronomy-engine`).',
      '',
      '## Example Prompts',
      '',
      '- "Calculate my natal chart for 1990-06-15 at 10:30 in Asia/Shanghai, lat 31.23, lon 121.47."',
      '- "What transits are active today for that birth chart?"',
      '- "What is the annual profection for 2026?"',
      '- "Show me the current sky positions and the Moon phase."',
      '',
      '## Privacy',
      '',
      'Everything runs locally in your process. No network requests at runtime, no API key, no analytics, no telemetry, and no input is stored or logged.',
      '',
      '## Disclaimer',
      '',
      DISCLAIMER,
      '',
      '## Brand Use',
      '',
      'Moira MCP is an independent open-source companion to Moira. The Moira name and logo may not be used to endorse a modified third-party fork.',
      '',
      '---',
      '',
      `[Visit Moira](${SITE_LINK})`,
    ].join('\n');
    return ok(text);
  },
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  process.stderr.write(`Failed to start moira-mcp: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
