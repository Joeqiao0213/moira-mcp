// Real MCP Client + stdio end-to-end smoke test for all 6 tools and error paths.
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const PROJECT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE_LINK = 'https://mymoira.com/?utm_source=moira-mcp&utm_medium=mcp';

const TOOLS = [
  'calculate_natal_chart',
  'calculate_transits',
  'get_sky_positions',
  'get_moon_phase',
  'get_annual_profection',
  'about_moira',
];

const client = new Client({ name: 'moira-mcp-e2e', version: '0.1.2' });
const transport = new StdioClientTransport({
  command: process.execPath,
  args: [path.join(PROJECT_DIR, 'dist', 'index.js')],
  cwd: PROJECT_DIR,
});

let failures = 0;
function ok(label, cond, detail = '') {
  if (cond) console.log(`PASS ${label}`);
  else { failures += 1; console.log(`FAIL ${label} ${detail}`); }
}
function textOf(result) {
  return result.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n');
}

const BIRTH = {
  birthDate: '1990-06-15',
  birthTime: '10:30',
  timezone: 'Asia/Shanghai',
  latitude: 31.23,
  longitude: 121.47,
};

try {
  await client.connect(transport);

  const { tools } = await client.listTools();
  const names = tools.map((t) => t.name).sort();
  ok('listTools returns exactly 6 expected tools', names.length === 6 && TOOLS.every((n) => names.includes(n)), `got ${names.join(',')}`);
  ok('every tool has a description', tools.every((t) => typeof t.description === 'string' && t.description.length > 20));
  ok('about_moira takes no required args', Object.keys(tools.find((t) => t.name === 'about_moira')?.inputSchema?.properties ?? {}).length === 0);

  // 1. calculate_natal_chart (full)
  const natal = await client.callTool({ name: 'calculate_natal_chart', arguments: BIRTH });
  const natalText = textOf(natal);
  ok('calculate_natal_chart succeeds', natal.isError !== true && natalText.length > 300);
  ok('natal includes planets, Alcabitius, Asc, MC, sect', /Sun:/.test(natalText) && /Alcabitius/.test(natalText) && /Ascendant:/.test(natalText) && /Midheaven/.test(natalText) && /Sect:/.test(natalText));
  ok('natal includes mymoira.com attribution + free tool link', natalText.includes(BASE_LINK) && natalText.includes('https://mymoira.com/free-birth-chart?utm_source=moira-mcp&utm_medium=mcp'));
  ok('natal includes disclaimer', /symbolic reflection and entertainment only/i.test(natalText));

  // natal planets-only when birthTime omitted
  const natalNoTime = await client.callTool({ name: 'calculate_natal_chart', arguments: { birthDate: '1990-06-15', latitude: 31.23, longitude: 121.47 } });
  const natalNoTimeText = textOf(natalNoTime);
  ok('natal without birthTime returns planets only', natalNoTime.isError !== true && /Birth time required for Ascendant, houses and sect/.test(natalNoTimeText) && !/## Angles & Houses/.test(natalNoTimeText) && !/Sect:/.test(natalNoTimeText));
  ok('natal without birthTime includes attribution', natalNoTimeText.includes(BASE_LINK));

  // determinism
  const natalAgain = await client.callTool({ name: 'calculate_natal_chart', arguments: BIRTH });
  ok('same input returns identical output', textOf(natalAgain) === natalText);

  // 2. calculate_transits
  const transits = await client.callTool({ name: 'calculate_transits', arguments: { ...BIRTH, date: '2026-06-15' } });
  const transitsText = textOf(transits);
  ok('calculate_transits succeeds', transits.isError !== true && /Transiting Planets/.test(transitsText) && /Major Aspects/.test(transitsText));
  ok('transits Birth data is readable text', /\*\*Birth data:\*\* 1990-06-15 10:30 Asia\/Shanghai, lat 31\.23, lon 121\.47/.test(transitsText), transitsText.split('\n').find((l) => l.includes('Birth data:')));
  ok('transits includes mymoira.com attribution + free tool link', transitsText.includes(BASE_LINK) && transitsText.includes('https://mymoira.com/transits-today?utm_source=moira-mcp&utm_medium=mcp'));
  ok('transits has no judgmental language', !/malefic|benefic|bad luck|good luck|danger/i.test(transitsText));

  // Birth data formatting variants (utcOffset and no birth time)
  const transitsOffset = await client.callTool({ name: 'calculate_transits', arguments: { birthDate: '1990-06-15', birthTime: '10:30', utcOffset: '+08:00', latitude: 31.23, longitude: 121.47, date: '2026-06-15' } });
  ok('transits Birth data supports utcOffset', /\*\*Birth data:\*\* 1990-06-15 10:30 UTC\+08:00, lat 31\.23, lon 121\.47/.test(textOf(transitsOffset)));
  const transitsNoTime = await client.callTool({ name: 'calculate_transits', arguments: { birthDate: '1990-06-15', latitude: 31.23, longitude: 121.47, date: '2026-06-15' } });
  ok('transits Birth data supports missing birth time', /\*\*Birth data:\*\* 1990-06-15 \(no time\), lat 31\.23, lon 121\.47/.test(textOf(transitsNoTime)));

  // 3. get_sky_positions
  const sky = await client.callTool({ name: 'get_sky_positions', arguments: { date: '2026-06-15' } });
  const skyText = textOf(sky);
  ok('get_sky_positions succeeds', sky.isError !== true && /Moon phase:/.test(skyText) && /Pluto:/.test(skyText));
  ok('sky includes mymoira.com attribution', skyText.includes(BASE_LINK));

  // 4. get_moon_phase
  const moon = await client.callTool({ name: 'get_moon_phase', arguments: { date: '2000-01-01' } });
  const moonText = textOf(moon);
  ok('get_moon_phase succeeds', moon.isError !== true && /Waning Crescent/.test(moonText) && /Next New Moon/.test(moonText) && /2000-01-06/.test(moonText));
  ok('moon phase includes mymoira.com attribution', moonText.includes(BASE_LINK));

  // 5. get_annual_profection
  const prof = await client.callTool({ name: 'get_annual_profection', arguments: { ...BIRTH, date: '2026-06-15' } });
  const profText = textOf(prof);
  ok('get_annual_profection succeeds', prof.isError !== true && /Profection year/.test(profText) && /Annual time lord/.test(profText) && /whole-sign houses/i.test(profText));
  ok('profection includes mymoira.com attribution + free tool link', profText.includes(BASE_LINK) && profText.includes('https://mymoira.com/annual-profections?utm_source=moira-mcp&utm_medium=mcp'));

  // 6. about_moira
  const about = await client.callTool({ name: 'about_moira', arguments: {} });
  const aboutText = textOf(about);
  ok('about_moira succeeds', about.isError !== true && /About Moira MCP/.test(aboutText));
  ok('about lists all 6 tools', TOOLS.every((n) => aboutText.includes(n)));
  ok('about includes privacy, disclaimer, brand statement and attribution', /Privacy/.test(aboutText) && /symbolic reflection/.test(aboutText) && /may not be used to endorse/.test(aboutText) && aboutText.includes(BASE_LINK));

  // Regression: no raw object interpolation or broken numeric values in any successful output
  const successTexts = [
    ['calculate_natal_chart', natalText],
    ['calculate_natal_chart (no time)', natalNoTimeText],
    ['calculate_transits', transitsText],
    ['calculate_transits (utcOffset)', textOf(transitsOffset)],
    ['calculate_transits (no time)', textOf(transitsNoTime)],
    ['get_sky_positions', skyText],
    ['get_moon_phase', moonText],
    ['get_annual_profection', profText],
    ['about_moira', aboutText],
  ];
  for (const [label, text] of successTexts) {
    ok(`${label} has no [object Object] / undefined / NaN`, !/\[object Object\]|\bundefined\b|\bNaN\b/.test(text), text.split('\n').filter((l) => /\[object Object\]|\bundefined\b|\bNaN\b/.test(l)).join(' | '));
  }

  // Error paths: clear validation errors, server stays alive
  const badDate = await client.callTool({ name: 'calculate_natal_chart', arguments: { ...BIRTH, birthDate: '2026-02-30' } });
  ok('invalid birthDate returns isError', badDate.isError === true && /Validation error/.test(textOf(badDate)));
  const badBoth = await client.callTool({ name: 'calculate_natal_chart', arguments: { ...BIRTH, utcOffset: '+08:00' } });
  ok('timezone + utcOffset returns isError', badBoth.isError === true && /not both/.test(textOf(badBoth)));
  const badDst = await client.callTool({ name: 'calculate_natal_chart', arguments: { birthDate: '2026-03-08', birthTime: '02:30', timezone: 'America/New_York', latitude: 40.71, longitude: -74.01 } });
  ok('DST spring-forward gap returns isError', badDst.isError === true && /daylight-saving time gap/i.test(textOf(badDst)));
  const badNaive = await client.callTool({ name: 'get_moon_phase', arguments: { date: '2026-06-15T12:00:00' } });
  ok('naive ISO datetime without Z/offset returns isError', badNaive.isError === true && /explicit UTC offset/i.test(textOf(badNaive)));
  const noBirthTime = await client.callTool({ name: 'get_annual_profection', arguments: { birthDate: '1990-06-15', latitude: 31.23, longitude: 121.47 } });
  ok('profection without birth time explains Asc requirement', noBirthTime.isError === true && /Birth time .* required to determine the Ascendant/i.test(textOf(noBirthTime)));
  const polar = await client.callTool({ name: 'calculate_natal_chart', arguments: { ...BIRTH, latitude: 70 } });
  ok('polar latitude returns isError', polar.isError === true && /polar latitudes/.test(textOf(polar)));
  const badPlanet = await client.callTool({ name: 'calculate_transits', arguments: { ...BIRTH, latitude: 'not-a-number' } });
  ok('wrong argument type returns isError', badPlanet.isError === true || /invalid|expected/i.test(textOf(badPlanet)));

  // Server still works after errors
  const afterErrors = await client.callTool({ name: 'about_moira', arguments: {} });
  ok('server stays healthy after validation errors', afterErrors.isError !== true && textOf(afterErrors) === aboutText);

  console.log(failures ? `\nFAILED: ${failures}` : '\nALL PASSED');
  await client.close();
  process.exit(failures ? 1 : 0);
} catch (err) {
  console.error('E2E error:', err);
  try { await client.close(); } catch (_) {}
  process.exit(1);
}
