(function () {
  'use strict';

  const ESPN_URL = 'https://site.api.espn.com/apis/v2/sports';
  const CACHE_TTL_MS = 5 * 60 * 1000;
  const cache = new Map();
  const leagues = {
    nba: { name: 'NBA', path: 'basketball/nba', columns: ['W', 'L', 'GB'] },
    nfl: { name: 'NFL', path: 'football/nfl', columns: ['W', 'L', 'T', 'PCT', 'GB'], divisionSpots: 1 },
    nhl: { name: 'NHL', path: 'hockey/nhl', columns: ['W', 'L', 'OTL', 'PTS', 'GB'], divisionSpots: 3 },
    mlb: { name: 'MLB', path: 'baseball/mlb', columns: ['W', 'L', 'PCT', 'GB'], divisionSpots: 1 },
    soccer: { name: 'Premier League', path: 'soccer/eng.1', columns: ['MP', 'W', 'D', 'L', 'GD', 'PTS'] }
  };

  function getLeague(key) {
    if (!Object.hasOwn(leagues, key)) throw new Error(`Unsupported standings league: ${key}`);
    return leagues[key];
  }

  function numeric(value) {
    return (typeof value === 'number' || (typeof value === 'string' && value.trim())) &&
      Number.isFinite(Number(value)) ? Number(value) : null;
  }

  function readTeam(entry) {
    const raw = new Map((entry.stats || []).map(stat => [stat.name, stat]));
    const stat = name => numeric(raw.get(name)?.value) ?? numeric(raw.get(name)?.displayValue);
    const w = stat('wins');
    const l = stat('losses');
    const t = stat('ties');
    const played = w + l + t;
    const team = entry.team;
    return {
      name: team.displayName || team.name || team.abbreviation,
      abbr: team.abbreviation || '',
      logo: team.logos?.[0]?.href || null,
      stats: {
        w,
        l,
        t,
        pct: stat('winPercent') ?? (w != null && l != null && played > 0 ? (w + t / 2) / played : null),
        otl: stat('otLosses') ?? stat('overtimeLosses'),
        pts: stat('points'),
        mp: stat('gamesPlayed'),
        d: t,
        gd: stat('pointDifferential')
      },
      rank: stat('rank'),
      seed: stat('playoffSeed') || Infinity,
      eliminated: raw.get('clincher')?.displayValue === 'e'
    };
  }

  function entries(group) {
    return (group.standings?.entries || []).map(readTeam);
  }

  function byRecord(a, b) {
    return (b.stats.pct ?? -1) - (a.stats.pct ?? -1) || a.seed - b.seed || b.stats.w - a.stats.w;
  }

  function byPoints(a, b) {
    return (b.stats.pts ?? -1) - (a.stats.pts ?? -1) || a.seed - b.seed;
  }

  function bySeed(a, b) {
    return a.seed - b.seed || byRecord(a, b);
  }

  function gap(reference, team, leagueKey) {
    if (!reference) return null;
    const a = reference.stats;
    const b = team.stats;
    if (leagueKey === 'nhl') {
      return a.pts == null || b.pts == null ? null : Math.max(0, a.pts - b.pts);
    }
    if ([a.w, a.l, b.w, b.l].some(value => value == null)) return null;
    return Math.max(0, (a.w - b.w + b.l - a.l) / 2);
  }

  function table(group, league, teams, cutlines, badge, leagueKey, reference, note = () => null) {
    const columns = league.columns.map(label => ({ key: label.toLowerCase(), label }));
    const hasGamesBack = league.columns.includes('GB');
    return {
      id: String(group.id || leagueKey),
      name: group.name || league.name,
      columns,
      cutlines,
      teams: teams.map((team, index) => ({
        rank: index + 1,
        name: team.name,
        abbr: team.abbr,
        logo: team.logo,
        stats: Object.fromEntries(columns.filter(({ key }) => key !== 'gb').map(({ key }) => [key, team.stats[key]])),
        ...(hasGamesBack ? { gb: gap(reference, team, leagueKey) } : {}),
        statusBadge: badge(team, index + 1),
        note: note(team)
      }))
    };
  }

  function cutline(afterRank, label) {
    return { afterRank, label };
  }

  function chaseBadge(team) {
    return team.eliminated ? 'Eliminated' : 'In the Hunt';
  }

  function normalizeConference(leagueKey, league, group) {
    if (leagueKey === 'soccer') {
      const teams = entries(group).sort((a, b) => (a.rank || Infinity) - (b.rank || Infinity) ||
        byPoints(a, b) || b.stats.gd - a.stats.gd);
      const badges = (_, rank) => rank <= 4 ? 'UCL' : rank === 5 ? 'Europa' : rank > 17 ? 'Relegation' : null;
      const cutlines = [cutline(4, 'Champions League'), cutline(5, 'Europa League'), cutline(17, 'Relegation')];
      return { conference: table(group, league, teams, cutlines, badges, leagueKey) };
    }

    if (leagueKey === 'nba') {
      const teams = entries(group).sort(bySeed);
      const candidates = teams.slice(6);
      const badges = (team, rank) => rank <= 6 ? 'Playoff' : rank <= 10 ? 'Play-In' : chaseBadge(team);
      return {
        conference: table(group, league, teams, [cutline(6, 'Playoffs'), cutline(10, 'Play-In')], badges,
          leagueKey, teams[0]),
        race: table(group, league, candidates, [cutline(4, 'Play-In')], (team, rank) => badges(team, rank + 6),
          leagueKey, candidates[3], team => `Conference seed: ${teams.indexOf(team) + 1}`)
      };
    }

    // ESPN's level=3 response supplies the divisions used to determine automatic qualifiers.
    const compare = leagueKey === 'nhl' ? byPoints : byRecord;
    const divisions = (group.children || []).map(division =>
      entries(division).sort(leagueKey === 'nhl' ? byPoints : bySeed));
    if (!divisions.length && group.standings?.entries?.length) {
      throw new Error(`Missing divisions for ${group.name || league.name}`);
    }
    const qualifiers = divisions.flatMap(division => division.slice(0, league.divisionSpots)).sort(
      leagueKey === 'nfl' ? bySeed : compare
    );
    const candidates = divisions.flatMap(division => division.slice(league.divisionSpots)).sort(
      leagueKey === 'nhl' ? byPoints : bySeed
    );
    const spots = leagueKey === 'nhl' ? 2 : 3;
    const wildCards = candidates.slice(0, spots);
    const teams = [...qualifiers, ...candidates];
    if (leagueKey !== 'nfl') teams.sort(compare);

    const badge = team => {
      if (qualifiers.includes(team)) return leagueKey === 'nhl' ? 'Division Top 3' : 'Division Leader';
      if (wildCards.includes(team)) return 'Wild Card';
      return chaseBadge(team);
    };
    const cutlines = leagueKey === 'nfl' ? [cutline(4, 'Division Leaders'), cutline(7, 'Wild Cards')] : [];
    const leader = leagueKey === 'nfl' ? [...teams].sort(byRecord)[0] : teams[0];
    return {
      conference: table(group, league, teams, cutlines, badge, leagueKey, leader),
      race: table(group, league, candidates, [cutline(spots, 'Wild Cards')], badge, leagueKey, candidates[spots - 1])
    };
  }

  function normalizeStandings(leagueKey, payload, updatedAt = null) {
    const league = getLeague(leagueKey);
    if (!payload || (!Array.isArray(payload.children) && !Array.isArray(payload.standings?.entries))) {
      throw new Error(`Invalid ESPN standings response for ${league.name}`);
    }

    let groups = payload.children || [];
    if (leagueKey === 'soccer') {
      const group = payload.standings ? payload : groups.find(child => child.standings);
      groups = group ? [{ ...group, name: league.name }] : [];
    }
    const tables = groups.map(group => normalizeConference(leagueKey, league, group));
    const races = tables.map(({ race }) => race).filter(Boolean);
    const tableSeason = groups.flatMap(group => [group, ...(group.children || [])])
      .map(({ standings }) => standings?.seasonDisplayName || String(standings?.season ?? ''))
      .find(Boolean);
    return {
      leagueKey,
      leagueName: league.name,
      seasonLabel: tableSeason || payload.season?.displayName || String(payload.season?.year ?? ''),
      updatedAt,
      conferences: tables.map(({ conference }) => conference),
      wildCard: leagueKey === 'soccer' ? null : {
        enabled: races.some(({ teams }) => teams.length > 0),
        title: leagueKey === 'nba' ? 'Play-In Race' : 'Wild Card Race',
        conferences: races
      }
    };
  }

  async function fetchLeagueStandings(leagueKey, { forceRefresh = false } = {}) {
    const league = getLeague(leagueKey);
    const cached = cache.get(leagueKey);
    if (!forceRefresh && cached && cached.expiresAt > Date.now()) return cached.promise;

    const level = league.divisionSpots ? '?level=3' : '';
    const entry = { expiresAt: Infinity };
    entry.promise = Promise.resolve().then(async () => {
      const response = await fetch(`${ESPN_URL}/${league.path}/standings${level}`);
      if (!response.ok) throw new Error(`ESPN standings request failed for ${league.name} (HTTP ${response.status})`);
      const payload = await response.json();
      const now = Date.now();
      const standings = normalizeStandings(leagueKey, payload, new Date(now).toISOString());
      entry.expiresAt = now + CACHE_TTL_MS;
      return standings;
    });
    cache.set(leagueKey, entry);
    try {
      return await entry.promise;
    } catch (error) {
      if (cache.get(leagueKey) === entry) cache.delete(leagueKey);
      throw error;
    }
  }

  function clearCache() {
    cache.clear();
  }

  const api = { fetchLeagueStandings, clearCache, normalizeStandings };
  if (typeof window !== 'undefined') window.StandingsData = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
