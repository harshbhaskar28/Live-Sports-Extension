const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { fetchLeagueStandings, clearCache, normalizeStandings } = require('./standings-data');
const { formatPercentage } = require('./standings-ui');

function team(abbr, wins, losses, extras = {}) {
  return {
    team: { displayName: `Team ${abbr}`, abbreviation: abbr, logos: [{ href: `https://example.com/${abbr}.png` }] },
    stats: Object.entries({ wins, losses, ...extras }).map(([name, value]) =>
      typeof value === 'number' ? { name, value } : { name, displayValue: value })
  };
}

function group(name, entries, id = name) {
  return { id, name, standings: { entries } };
}

function conference(id, name, divisions) {
  return { id, name, children: divisions.map((teams, index) => group(`Division ${index}`, teams)) };
}

function payload(...children) {
  return { season: { displayName: '2026-27' }, children };
}

function seeded(prefix, length) {
  return Array.from({ length }, (_, index) => team(`${prefix}${index + 1}`, 40 - index, 10 + index,
    { playoffSeed: index + 1 }));
}

test('NBA: conference seeds decide playoff and play-in spots, including record ties', () => {
  const east = seeded('E', 12);
  east[10] = team('E11', 31, 19, { playoffSeed: 11 });
  const data = normalizeStandings('nba',
    payload(group('Eastern Conference', east.reverse(), '5'), group('Western Conference', seeded('W', 12), '6')),
    '2026-12-01T00:00:00.000Z');
  assert.equal(data.seasonLabel, '2026-27');
  assert.equal(data.updatedAt, '2026-12-01T00:00:00.000Z');
  assert.deepEqual(data.conferences.map(({ id }) => id), ['5', '6']);
  const [conf] = data.conferences;
  assert.deepEqual(conf.columns.map(({ label }) => label), ['W', 'L', 'GB']);
  assert.deepEqual(conf.cutlines.map(({ afterRank }) => afterRank), [6, 10]);
  assert.deepEqual(conf.teams[0], {
    rank: 1, name: 'Team E1', abbr: 'E1', logo: 'https://example.com/E1.png',
    stats: { w: 40, l: 10 }, gb: 0, statusBadge: 'Playoff', note: null
  });
  assert.equal(conf.teams[6].statusBadge, 'Play-In');
  assert.equal(conf.teams[9].abbr, 'E10');
  assert.equal(conf.teams[10].statusBadge, 'In the Hunt');
  assert.equal(conf.teams[10].gb, 9);
  const [race] = data.wildCard.conferences;
  assert.equal(data.wildCard.enabled, true);
  assert.equal(race.teams[0].note, 'Conference seed: 7');
  assert.equal(race.cutlines[0].afterRank, 4);
  assert.equal(race.teams[5].gb, 2);
});

test('NFL: division leaders get seeds 1–4, even when a wild card has a better record', () => {
  const divisionLeader = (abbr, wins, seed) => team(abbr, wins, 16 - wins, { playoffSeed: seed });
  const data = normalizeStandings('nfl', payload(conference('8', 'American Football Conference', [
    [divisionLeader('WC1', 12, 5), divisionLeader('D1', 13, 1)],
    [divisionLeader('D2', 11, 2), divisionLeader('WC2', 10, 6)],
    [divisionLeader('D3', 9, 3), team('HUNT', 8, 7, { ties: 1, playoffSeed: 8 })],
    [divisionLeader('WC3', 9, 7), divisionLeader('D4', 10, 4), team('OUT', 3, 13, { clincher: 'e' })]
  ])));
  const [conf] = data.conferences;
  assert.deepEqual(conf.cutlines.map(({ afterRank }) => afterRank), [4, 7]);
  assert.deepEqual(conf.teams.map(({ abbr }) => abbr), ['D1', 'D2', 'D3', 'D4', 'WC1', 'WC2', 'WC3', 'HUNT', 'OUT']);
  assert.deepEqual(conf.teams.map(({ statusBadge }) => statusBadge), [
    ...Array(4).fill('Division Leader'), ...Array(3).fill('Wild Card'), 'In the Hunt', 'Eliminated'
  ]);
  assert.equal(conf.teams[7].stats.t, 1);
  assert.equal(conf.teams[7].stats.pct, 8.5 / 16);
  const [race] = data.wildCard.conferences;
  assert.equal(race.cutlines[0].afterRank, 3);
  assert.deepEqual(race.teams.map(({ abbr }) => abbr), ['WC1', 'WC2', 'WC3', 'HUNT', 'OUT']);
  assert.equal(race.teams[3].gb, 0.5);
});

test('NHL: points order the conference, but each division qualifies three before the wild card', () => {
  const row = (abbr, points, seed, lossesKey = 'otLosses') =>
    team(abbr, 20, 8, { points, playoffSeed: seed, [lossesKey]: 4 });
  const data = normalizeStandings('nhl', payload(conference('7', 'Eastern Conference', [
    [row('A4', 51, 4), row('A2', 53, 2), row('A1', 56, 1), row('A3', 52, 3), row('A5', 50, 6)],
    [row('B5', 44, 10), row('B1', 50, 5, 'overtimeLosses'), row('B2', 49, 7), row('B3', 48, 8), row('B4', 46, 9)]
  ])));
  const [conf] = data.conferences;
  const [race] = data.wildCard.conferences;
  assert.deepEqual(conf.columns.map(({ label }) => label), ['W', 'L', 'OTL', 'PTS', 'GB']);
  assert.equal(conf.teams[3].statusBadge, 'Wild Card');
  assert.equal(conf.teams[4].stats.otl, 4);
  assert.equal(conf.teams[4].gb, 6);
  assert.equal(conf.teams.find(({ abbr }) => abbr === 'B3').statusBadge, 'Division Top 3');
  assert.equal(race.cutlines[0].afterRank, 2);
  assert.deepEqual(race.teams.map(({ abbr, gb }) => [abbr, gb]), [['A4', 0], ['A5', 0], ['B4', 4], ['B5', 6]]);
});

test('MLB: AL/NL rank by record and division winners do not count toward three wild cards', () => {
  const data = normalizeStandings('mlb', payload(
    conference('7', 'American League', [
      [team('WC1', 99, 63, { playoffSeed: 4 }), team('D1', 101, 61, { playoffSeed: 1 })],
      [team('WC2', 94, 68, { playoffSeed: 5 }), team('D2', 96, 66, { playoffSeed: 2 })],
      [team('NEXT', 88, 74, { playoffSeed: 7 }), team('D3', 92, 70, { playoffSeed: 3 }),
        team('WC3', 90, 72, { playoffSeed: 6, winPercent: '.556' })]
    ]),
    conference('8', 'National League', [])
  ));
  assert.deepEqual(data.conferences.map(({ name }) => name), ['American League', 'National League']);
  const [conf] = data.conferences;
  assert.deepEqual(conf.columns.map(({ label }) => label), ['W', 'L', 'PCT', 'GB']);
  assert.equal(conf.teams[1].abbr, 'WC1');
  assert.equal(conf.teams[1].gb, 2);
  const [race] = data.wildCard.conferences;
  assert.equal(race.cutlines[0].afterRank, 3);
  assert.deepEqual(race.teams.map(({ abbr }) => abbr), ['WC1', 'WC2', 'WC3', 'NEXT']);
  assert.equal(race.teams[2].stats.pct, 0.556);
  assert.equal(race.teams[3].gb, 2);
});

test('MLB: the divisions’ standings season takes precedence over upcoming season metadata', () => {
  const al = conference('7', 'American League', [[team('D1', 101, 61)]]);
  const standings = al.children[0].standings;
  const response = { season: { year: 2027, displayName: '2027' }, children: [al] };
  assert.equal(normalizeStandings('mlb', response).seasonLabel, '2027');
  standings.season = 2026;
  assert.equal(normalizeStandings('mlb', response).seasonLabel, '2026');
  standings.seasonDisplayName = '2026 Regular Season';
  assert.equal(normalizeStandings('mlb', response).seasonLabel, '2026 Regular Season');
});

test('Premier League: one table with no games back, uses ESPN rank and requested qualification zones', () => {
  const teams = Array.from({ length: 20 }, (_, index) =>
    team(`EPL${index + 1}`, 10, 5, {
      gamesPlayed: 19, ties: 4, pointDifferential: 10 - index, points: 45 - index, rank: index + 1
    }));
  const data = normalizeStandings('soccer', payload(group('2026-27 English Premier League', teams.reverse(), '1')));
  assert.equal(data.wildCard, null);
  assert.equal(data.conferences.length, 1);
  const [conf] = data.conferences;
  assert.equal(conf.name, 'Premier League');
  assert.deepEqual(conf.columns.map(({ label }) => label), ['MP', 'W', 'D', 'L', 'GD', 'PTS']);
  assert.deepEqual(conf.cutlines.map(({ afterRank }) => afterRank), [4, 5, 17]);
  assert.deepEqual(conf.teams[0].stats, { mp: 19, w: 10, d: 4, l: 5, gd: 10, pts: 45 });
  assert.equal(conf.teams[3].statusBadge, 'UCL');
  assert.equal(conf.teams[4].statusBadge, 'Europa');
  assert.equal(conf.teams[16].statusBadge, null);
  assert.equal(conf.teams[17].statusBadge, 'Relegation');
  assert.ok(conf.teams.every(team => !Object.hasOwn(team, 'gb')));
});

test('standings display rounds numeric and string win percentages to three decimals', () => {
  assert.equal(formatPercentage(0.619047619), '.619');
  assert.equal(formatPercentage('0.5294117647'), '.529');
  assert.equal(formatPercentage('.6196'), '.620');
  assert.equal(formatPercentage(1), '1.000');
  assert.equal(formatPercentage(0.5), '.500');
  assert.equal(formatPercentage(0), '.000');
  assert.equal(formatPercentage(0.9999), '1.000');
});

test('missing or non-numeric win percentages are not displayed as zero', () => {
  assert.equal(formatPercentage(null), '—');
  assert.equal(formatPercentage(undefined), '—');
  assert.equal(formatPercentage(''), '');
  assert.equal(formatPercentage('-'), '-');
});

test('empty standings and incomplete records do not invent teams or numeric stats', () => {
  const empty = normalizeStandings('nba', payload(group('Eastern Conference', [])));
  assert.deepEqual(empty.conferences[0].teams, []);
  assert.equal(empty.wildCard.enabled, false);
  assert.deepEqual(normalizeStandings('soccer', payload()).conferences, []);
  const incomplete = normalizeStandings('nba', payload(group('Eastern Conference', [
    { team: { name: 'No data' } }
  ]))).conferences[0].teams[0];
  assert.deepEqual(incomplete.stats, { w: null, l: null });
  assert.equal(incomplete.gb, null);
  assert.equal(incomplete.logo, null);
});

test('supports a classic extension script without CommonJS globals', () => {
  const window = {};
  vm.runInNewContext(fs.readFileSync(require.resolve('./standings-data'), 'utf8'), { window });
  assert.equal(typeof window.StandingsData.fetchLeagueStandings, 'function');
});

test('coalesces requests, caches per league, and honors expiry, forceRefresh and clearCache', async t => {
  clearCache();
  t.after(clearCache);
  let count = 0;
  let time = 1000;
  t.mock.method(Date, 'now', () => time);
  t.mock.method(globalThis, 'fetch', async url => {
    count++;
    assert.match(url, /\/standings(?:\?level=3)?$/);
    return { ok: true, json: async () => payload() };
  });
  const [first, concurrent] = await Promise.all([fetchLeagueStandings('nba'), fetchLeagueStandings('nba')]);
  assert.equal(first, concurrent);
  assert.equal(await fetchLeagueStandings('nba'), first);
  assert.equal(count, 1);
  await fetchLeagueStandings('nhl');
  assert.equal(count, 2);
  time += 1000;
  const forced = await fetchLeagueStandings('nba', { forceRefresh: true });
  assert.notEqual(forced.updatedAt, first.updatedAt);
  assert.equal(count, 3);
  time += 5 * 60 * 1000;
  assert.notEqual(await fetchLeagueStandings('nba'), forced);
  assert.equal(count, 4);
  clearCache();
  await fetchLeagueStandings('nba');
  assert.equal(count, 5);
});

test('rejects unsupported leagues and retries after HTTP, network, or malformed responses', async t => {
  clearCache();
  t.after(clearCache);
  let count = 0;
  t.mock.method(globalThis, 'fetch', async url => {
    assert.match(url, /\/football\/nfl\/standings\?level=3$/);
    switch (++count) {
      case 1: return { ok: false, status: 503 };
      case 2: throw new Error('offline');
      case 3: return { ok: true, json: async () => ({ error: 'unexpected response' }) };
      default: return { ok: true, json: async () => payload() };
    }
  });
  await assert.rejects(fetchLeagueStandings('constructor'), /Unsupported standings league/);
  assert.equal(count, 0);
  await assert.rejects(fetchLeagueStandings('nfl'), /HTTP 503/);
  await assert.rejects(fetchLeagueStandings('nfl'), /offline/);
  await assert.rejects(fetchLeagueStandings('nfl'), /Invalid ESPN standings response/);
  assert.equal((await fetchLeagueStandings('nfl')).leagueKey, 'nfl');
  assert.equal(count, 4);
});
