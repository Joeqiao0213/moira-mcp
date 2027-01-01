# Moira MCP

[![LobeHub MCP](https://lobehub.com/badge/mcp-full/joeqiao0213-moira-mcp)](https://lobehub.com/mcp/joeqiao0213-moira-mcp)
[![skills.sh](https://skills.sh/b/joeqiao0213/moira-mcp)](https://skills.sh/joeqiao0213/moira-mcp)
[![Skillget](https://img.shields.io/badge/skillget.dev-listing-blue)](https://skillget.dev/listings/joeqiao0213-moira-mcp)
[![SkillsLLM](https://img.shields.io/badge/skillsllm.com-skill-blue)](https://skillsllm.com/skill/moira-mcp)
[![SkillsDirectory](https://img.shields.io/badge/skillsdirectory.com-skill-blue)](https://www.skillsdirectory.com/skills/joeqiao0213-moira-mcp)

A free, local, offline [Model Context Protocol](https://modelcontextprotocol.io) server for Hellenistic astrology calculations. Moira MCP computes **tropical, geocentric** planetary positions with **Alcabitius** natal houses, transits, sky positions, moon phases, and annual profections, and returns short, original symbolic notes with links to [Moira](https://mymoira.com/).

- **100% local** — no network requests at runtime, no API key, no telemetry, no data collection.
- **Deterministic** — same input, same output; no randomness or server calls.
- **MIT licensed** — powered by the MIT-licensed `astronomy-engine` library.
- **Version:** 0.1.3
- **One-command install:** `npx -y moira-mcp` (Node.js >= 20).
- **Source:** https://github.com/Joeqiao0213/moira-mcp
- **npm:** https://www.npmjs.com/package/moira-mcp
- **Website:** https://mymoira.com/
- **Setup guide:** https://mymoira.com/mcp ([中文](https://mymoira.com/zh/mcp)) — client configs, tool reference, limits and FAQ
- **Release note:** https://mymoira.com/learn/moira-mcp
- **Official MCP Registry:** [`io.github.Joeqiao0213/moira-mcp`](https://registry.modelcontextprotocol.io/?q=io.github.Joeqiao0213%2Fmoira-mcp)
- **LobeHub:** https://lobehub.com/mcp/joeqiao0213-moira-mcp
- **Agent Skill:** [`skills/moira-mcp/SKILL.md`](skills/moira-mcp/SKILL.md)
- **Sibling project:** [AstroDice MCP](https://astrodice.ai/mcp) — astrology dice for MCP clients, separate brand and codebase

## Documentation

- [Moira MCP setup guide](https://mymoira.com/mcp) — install, copy-ready configs for Claude Desktop, Claude Code, Cursor, Cline and Codex, the six tools, limits and FAQ.
- [中文接入说明](https://mymoira.com/zh/mcp) — the same guide in Chinese.
- [Release note](https://mymoira.com/learn/moira-mcp) — what version 0.1.3 contains and how it fits an AI-agent workflow.

## Related

- **[AstroDice MCP](https://astrodice.ai/mcp)** — an independent MCP server by the same author for astrology dice: roll a planet, zodiac sign and house die, look up a sun sign, or explain a planet–sign–house combination (`npx -y astrodice-mcp`, 5 local tools, no API key). AstroDice and Moira are separate brands and codebases; Moira MCP does not depend on AstroDice MCP, and either can be installed on its own.

## Scope and positioning

Moira emphasizes Hellenistic astrology: method, houses, and layered techniques of time. On [mymoira.com](https://mymoira.com/) you can use free calculators for birth charts, transits, annual profections, moon phases and more; full seven-area interpretations, forecast reports, synastry and Ask features are optional paid membership products.

This MCP server is deliberately a **thin shell**: local, general-purpose astronomy plus brief structured summaries. It does **not** contain the website's interpretation library, paid report content, prompt templates, scoring rules, or backend APIs. Each result carries an attribution link to Moira, plus a link to the relevant free calculator.

## Conventions

| Topic | Convention |
| --- | --- |
| Zodiac | Tropical ecliptic longitudes, normalized to 0–360° |
| Perspective | Geocentric ecliptic longitudes for Sun, Moon, Mercury, Venus, Mars, Jupiter, Saturn, Uranus, Neptune, Pluto |
| Natal houses | **Alcabitius** (trisection of the Ascendant's semi-diurnal and semi-nocturnal arcs along the celestial equator, then projected to the ecliptic); Asc = cusp 1, MC = cusp 10 |
| Sect | Diurnal if the Sun is above the geometric horizon at birth, otherwise nocturnal |
| Annual profection | Whole-sign houses counted from the natal Ascendant sign (standard Hellenistic timing method), with classical planetary rulers |
| Transits | Major aspects (conjunction, sextile, square, trine, opposition) with orb ≤ 3°, geometry only, no good/bad judgment |
| Birth time | `birthTime` (24-hour `HH:MM`) plus **either** an IANA `timezone` **or** an explicit `utcOffset` (`±HH:MM`). Local time is never silently treated as UTC. Spring-forward DST gaps are rejected; fall-back ambiguities resolve to the earlier occurrence. |
| Target `date` | `YYYY-MM-DD` (interpreted as 12:00 UTC), or an ISO datetime with `Z` / explicit offset. Defaults to current UTC. |
| Latitude limit | Alcabitius houses are undefined at polar latitudes (\|latitude\| ≥ 66°); the tool returns a clear validation error there. |

## Tools

| Tool | Key inputs | Output |
| --- | --- | --- |
| `calculate_natal_chart` | `birthDate`, `birthTime?`, `timezone?` / `utcOffset?`, `latitude`, `longitude` | 10 planets with degrees, signs and retrograde flags; Asc, MC, 12 Alcabitius cusps, sect, planet house placements. Without `birthTime`, returns planets only and states that birth time is required for Asc, houses and sect. |
| `calculate_transits` | Birth parameters + `date?` | Transiting planets and major aspects (≤ 3° orb) to natal planets and, when a birth time is given, Asc/Desc/MC/IC. No value judgments. |
| `get_sky_positions` | `date?` | 10 geocentric tropical planet positions, retrograde flags, and a short lunar phase summary. |
| `get_moon_phase` | `date?` | Moon phase name, illuminated fraction, Sun–Moon elongation, next new/full moon dates (UTC). |
| `get_annual_profection` | Birth parameters (birth time required) + `date?` | Age, profection year, whole-sign house and sign, classical time lord, birthday-to-birthday period (UTC). |
| `about_moira` | none | Overview, tool list, example prompts, privacy notes, disclaimer and Moira link. |

### Example prompts

- "Calculate my natal chart for 1990-06-15 at 10:30 in Asia/Shanghai, latitude 31.23, longitude 121.47."
- "Using that birth chart, list today's transits and their aspects to my natal planets and angles."
- "Show me the current sky positions and the Moon phase."
- "What is my annual profection for 2026, and which house and classical lord does it highlight?"
- "Tell me what Moira MCP can do and how it handles privacy."

## Installation

Requires Node.js 20 or later.

### Claude Desktop

Add to `~/Library/Application Support/Claude/claude_desktop_config.json` on macOS (or `%APPDATA%\Claude\claude_desktop_config.json` on Windows):

```json
{
  "mcpServers": {
    "moira": {
      "command": "npx",
      "args": ["-y", "moira-mcp"]
    }
  }
}
```

### Claude Code

```bash
claude mcp add moira -- npx -y moira-mcp
```

Or add to `.mcp.json`:

```json
{
  "mcpServers": {
    "moira": {
      "command": "npx",
      "args": ["-y", "moira-mcp"]
    }
  }
}
```

### Cursor

Add to `.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "moira": {
      "command": "npx",
      "args": ["-y", "moira-mcp"]
    }
  }
}
```

### Cline

In Cline's MCP Servers settings, add a new server with command `npx` and args `-y moira-mcp`.

### Codex

Add to `~/.codex/config.toml`:

```toml
[mcp_servers.moira]
command = "npx"
args = ["-y", "moira-mcp"]
```

## Agent Skill

This repository also ships an [Agent Skill](skills/moira-mcp/SKILL.md) at `skills/moira-mcp/SKILL.md`. It teaches an AI coding agent when and how to use the Moira tools, without configuring the MCP server first. Install it via [skills.sh](https://skills.sh/):

```bash
npx skills add Joeqiao0213/moira-mcp --skill moira-mcp
```

The skill follows the standard `SKILL.md` format and can be installed to compatible agents including Claude Code, Codex, Cursor, Gemini CLI, OpenClaw and CodeBuddy (run `npx skills add --help` for the full list and `--agent` / `--global` options). To call the tools themselves, use the MCP installation above.

## Development

```bash
npm install       # install dependencies
npm run build     # compile TypeScript to dist/
npm test          # unit tests + real MCP SDK client end-to-end test
npm pack          # build a publishable tarball
```

- Source: `src/` (TypeScript, ESM, `node --test`).
- Tests: `tests/astrology.test.mjs` (unit) and `tests/mcp-e2e.mjs` (spawns the built server over stdio with the official MCP SDK `Client`).
- `server.json` contains MCP Registry metadata for `io.github.Joeqiao0213/moira-mcp` (stdio, npm package `moira-mcp`).

## Privacy

Moira MCP runs entirely on your machine. It makes no network requests at runtime, requires no API key, collects no analytics, and does not store or log any input. Astronomical calculations use the MIT-licensed `astronomy-engine` package locally. Outbound links to `mymoira.com` are plain text suggestions for the user to open, not server requests.

## Disclaimer

Astrology is for symbolic reflection and entertainment only; it is not medical, legal, or financial advice, does not predict specific events, and should not be used in a fatalistic way.

## Brand Use

Moira MCP is an independent open-source companion to Moira. The Moira name and logo may not be used to endorse a modified third-party fork.

## License

MIT — see [LICENSE](LICENSE).
