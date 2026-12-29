(() => {
  const leagues = { nba: 'NBA', nfl: 'NFL', nhl: 'NHL', mlb: 'MLB', soccer: 'EPL' };
  const aliases = {
    w: ['wins'], l: ['losses'], t: ['ties'], d: ['draws', 'ties'],
    p: ['gp', 'played', 'gamesPlayed'], pct: ['winPercent', 'winPct', 'winningPercentage'],
    gb: ['gamesBack', 'gamesBehind'], otl: ['otLosses', 'overtimeLosses'],
    pts: ['points'], gd: ['goalDifference', 'pointDifferential'],
    diff: ['differential', 'runDifferential', 'pointDifferential'], strk: ['streak']
  };
  const badgeLabels = {
    BYE: 'First-round bye', PLAYOFF: 'Playoff position', 'PLAY-IN': 'Play-in position',
    WC: 'Wild Card position', UCL: 'Champions League position',
    UEL: 'Europa League position', REL: 'Relegation position'
  };

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function buttonGroup(className, label) {
    const group = element('div', className);
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', label);
    return group;
  }

  function setButtons(group, options, selected, onSelect) {
    const focused = group.contains(document.activeElement) && document.activeElement.dataset.key;
    group.replaceChildren(...options.map(([key, label]) => {
      const button = element('button', '', label);
      button.type = 'button';
      button.dataset.key = key;
      button.setAttribute('aria-pressed', selected === key);
      button.addEventListener('click', () => onSelect(key));
      return button;
    }));
    if (focused) [...group.children].find(button => button.dataset.key === focused)?.focus();
    group.hidden = options.length < 2;
  }

  function normalize(value) {
    return String(value).toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  function formatPercentage(value) {
    if (value == null) return '—';
    if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return value;
    const number = Number(value);
    return Number.isFinite(number) ? number.toFixed(3).replace(/^0\./, '.') : value;
  }

  function statValue(team, { key, label }) {
    const keys = [key, label].map(normalize);
    const statKey = Object.keys(team.stats || {}).find(name => keys.includes(normalize(name)));
    const alternative = Object.keys(team.stats || {}).find(name =>
      keys.some(columnKey => aliases[columnKey]?.some(alias => normalize(alias) === normalize(name))));
    if (keys.some(value => value === 'gb' || ['gamesback', 'gamesbehind'].includes(value))) {
      return team.gb ?? team.stats?.[statKey ?? alternative] ?? '—';
    }
    const value = team.stats?.[statKey ?? alternative];
    return keys.includes('pct') ? formatPercentage(value) : value ?? '—';
  }

  function teamLabel(team) {
    const label = element('div', 'standings-team');
    const fallback = element('span', 'team-color', team.abbr || team.name?.slice(0, 3) || '–');
    fallback.setAttribute('aria-hidden', 'true');
    if (team.logo) {
      const logo = element('img', 'team-logo');
      logo.alt = '';
      logo.addEventListener('error', () => logo.replaceWith(fallback), { once: true });
      logo.src = team.logo;
      label.append(logo);
    } else {
      label.append(fallback);
    }
    const name = element('span', 'standings-team-name', team.name || team.abbr || 'Unknown team');
    name.title = name.textContent;
    const badgeText = team.statusBadge?.label ?? team.statusBadge;
    const note = team.note || team.statusBadge?.title || badgeLabels[badgeText];
    label.append(name);
    if (typeof badgeText === 'string' && badgeText) {
      const badge = element('span', 'standings-badge', badgeText);
      if (note) badge.title = note;
      label.append(badge);
    } else if (note) {
      name.title += ` · ${note}`;
    }
    if (note) label.append(element('span', 'standings-sr-only', note));
    return label;
  }

  function renderTable(conference) {
    const columns = (conference.columns || []).map(column =>
      typeof column === 'string' ? { key: column, label: column } : column);
    const table = element('table', 'standings-table');
    table.setAttribute('aria-label', conference.name);
    const headings = table.createTHead().insertRow();
    for (const { key, label = key } of [{ label: '#' }, { label: 'Team' }, ...columns]) {
      const heading = element('th', normalize(key ?? label) === 'pct' ? 'standings-pct' : '', label);
      heading.scope = 'col';
      headings.append(heading);
    }
    const body = table.createTBody();
    for (const [index, team] of conference.teams.entries()) {
      const rank = team.rank ?? index + 1;
      const row = body.insertRow();
      row.insertCell().textContent = rank;
      const name = element('th');
      name.scope = 'row';
      name.append(teamLabel(team));
      row.append(name);
      for (const column of columns) row.insertCell().textContent = statValue(team, column);
      for (const cutline of conference.cutlines || []) {
        if (Number(cutline.afterRank) !== Number(rank) || !cutline.label) continue;
        const divider = body.insertRow();
        divider.className = 'standings-cutline';
        divider.dataset.type = cutline.type || '';
        const cell = divider.insertCell();
        cell.colSpan = headings.cells.length;
        cell.append(element('span', '', cutline.label));
      }
    }
    return table;
  }

  function init(root) {
    let league = 'nba';
    let requestId = 0;
    let data;
    let sample;
    const selections = new Map();
    const tabs = buttonGroup('standings-leagues', 'Standings league');
    const card = element('div', 'standings-card');
    const meta = element('div', 'standings-meta');
    const modes = buttonGroup('standings-modes', 'Standings format');
    const conferences = buttonGroup('standings-conferences', 'Conference');
    const content = element('div', 'standings-content');
    card.append(meta, modes, conferences, content);
    root.append(tabs, card);

    function setMessage(message, role = 'status') {
      const status = element('p', 'standings-message', message);
      status.setAttribute('role', role);
      content.replaceChildren(status);
    }

    function render() {
      const state = selections.get(league) || { mode: 'conference' };
      selections.set(league, state);
      const hasWildCard = Boolean(data.wildCard?.enabled);
      const mode = hasWildCard ? state.mode : 'conference';
      const groups = (mode === 'wildCard' ? data.wildCard.conferences : data.conferences) || [];
      const group = groups.find(item => String(item.id) === state[mode]) || groups[0];
      const id = group && String(group.id);
      const heading = element('h2', '', data.leagueName || leagues[league]);
      const updated = data.updatedAt && new Date(data.updatedAt);
      const time = updated && Number.isFinite(updated.getTime())
        ? `Updated ${updated.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
        : '';
      const subheading = element('p', '', [data.seasonLabel, !sample && time].filter(Boolean).join(' · '));
      const metaText = element('div');
      metaText.append(heading, subheading);
      meta.replaceChildren(metaText);
      if (sample) meta.append(element('span', 'standings-preview', 'Sample data'));

      setButtons(modes, hasWildCard ? [
        ['conference', 'Conference'], ['wildCard', data.wildCard.title || 'Wild Card']
      ] : [], mode, next => {
        state.mode = next;
        render();
      });
      setButtons(conferences, groups.map(item => [String(item.id), item.name]), id, next => {
        state[mode] = next;
        render();
      });

      if (!group?.teams?.length) {
        setMessage('No standings available for this selection yet.');
        return;
      }
      content.replaceChildren(renderTable(group));
    }

    async function refresh() {
      const id = ++requestId;
      setButtons(tabs, Object.entries(leagues), league, next => {
        if (next === league) return;
        league = next;
        refresh();
      });
      data = null;
      meta.replaceChildren(element('h2', '', league === 'soccer' ? 'Premier League' : leagues[league]));
      modes.hidden = true;
      conferences.hidden = true;
      setMessage('Loading standings…');

      try {
        const provider = window.StandingsData;
        sample = typeof provider?.fetchLeagueStandings !== 'function';
        const result = sample ? fixtureFor(league) : await provider.fetchLeagueStandings(league);
        if (id !== requestId) return;
        data = result || {};
        render();
      } catch {
        if (id === requestId) setMessage('Could not load standings. Use refresh to try again.', 'alert');
      }
    }

    return { show: () => { if (!requestId) refresh(); }, refresh };
  }

  const samples = {
    nba: {
      name: 'NBA', season: '2024–25 season', sport: 'nba',
      columns: ['W', 'L', 'PCT', 'GB', 'STRK'],
      cutlines: [[6, 'Playoff Cutline', 'playoff'], [10, 'Play-In Cutline', 'play-in']],
      groups: [
        ['Eastern', [
          ['Cleveland Cavaliers', 'CLE', 'cle', 64, 18, '.780', '—', 'L2'],
          ['Boston Celtics', 'BOS', 'bos', 61, 21, '.744', 3, 'W2'],
          ['New York Knicks', 'NYK', 'ny', 51, 31, '.622', 13, 'W1'],
          ['Indiana Pacers', 'IND', 'ind', 50, 32, '.610', 14, 'W2'],
          ['Milwaukee Bucks', 'MIL', 'mil', 48, 34, '.585', 16, 'W8'],
          ['Detroit Pistons', 'DET', 'det', 44, 38, '.537', 20, 'L2'],
          ['Orlando Magic', 'ORL', 'orl', 41, 41, '.500', 23, 'L1'],
          ['Atlanta Hawks', 'ATL', 'atl', 40, 42, '.488', 24, 'W3'],
          ['Chicago Bulls', 'CHI', 'chi', 39, 43, '.476', 25, 'W3'],
          ['Miami Heat', 'MIA', 'mia', 37, 45, '.451', 27, 'L1'],
          ['Toronto Raptors', 'TOR', 'tor', 30, 52, '.366', 34, 'L2']
        ]],
        ['Western', [
          ['Oklahoma City Thunder', 'OKC', 'okc', 68, 14, '.829', '—', 'W4'],
          ['Houston Rockets', 'HOU', 'hou', 52, 30, '.634', 16, 'L3'],
          ['Los Angeles Lakers', 'LAL', 'lal', 50, 32, '.610', 18, 'L1'],
          ['Denver Nuggets', 'DEN', 'den', 50, 32, '.610', 18, 'W3'],
          ['LA Clippers', 'LAC', 'lac', 50, 32, '.610', 18, 'W8'],
          ['Minnesota Timberwolves', 'MIN', 'min', 49, 33, '.598', 19, 'W3'],
          ['Golden State Warriors', 'GSW', 'gs', 48, 34, '.585', 20, 'L1'],
          ['Memphis Grizzlies', 'MEM', 'mem', 48, 34, '.585', 20, 'W1'],
          ['Sacramento Kings', 'SAC', 'sac', 40, 42, '.488', 28, 'W2'],
          ['Dallas Mavericks', 'DAL', 'dal', 39, 43, '.476', 29, 'L1'],
          ['Phoenix Suns', 'PHX', 'phx', 36, 46, '.439', 32, 'L1']
        ]]
      ]
    },
    nfl: {
      name: 'NFL', season: '2024 season', sport: 'nfl',
      columns: ['W', 'L', 'T', 'PCT', 'GB'],
      wildTitle: 'Playoff Picture',
      wildCutlines: [[1, 'First-Round Bye', 'bye'], [4, 'Wild Card Seeds Below', 'wild-card'], [7, 'Playoff Cutline', 'playoff']],
      groups: [
        ['AFC', [
          ['Kansas City Chiefs', 'KC', 'kc', 15, 2, 0, '.882', '—'],
          ['Buffalo Bills', 'BUF', 'buf', 13, 4, 0, '.765', 2],
          ['Baltimore Ravens', 'BAL', 'bal', 12, 5, 0, '.706', 3],
          ['Houston Texans', 'HOU', 'hou', 10, 7, 0, '.588', 5],
          ['Los Angeles Chargers', 'LAC', 'lac', 11, 6, 0, '.647', 4],
          ['Pittsburgh Steelers', 'PIT', 'pit', 10, 7, 0, '.588', 5],
          ['Denver Broncos', 'DEN', 'den', 10, 7, 0, '.588', 5],
          ['Cincinnati Bengals', 'CIN', 'cin', 9, 8, 0, '.529', 6]
        ]],
        ['NFC', [
          ['Detroit Lions', 'DET', 'det', 15, 2, 0, '.882', '—'],
          ['Philadelphia Eagles', 'PHI', 'phi', 14, 3, 0, '.824', 1],
          ['Tampa Bay Buccaneers', 'TB', 'tb', 10, 7, 0, '.588', 5],
          ['Los Angeles Rams', 'LAR', 'lar', 10, 7, 0, '.588', 5],
          ['Minnesota Vikings', 'MIN', 'min', 14, 3, 0, '.824', 1],
          ['Washington Commanders', 'WAS', 'wsh', 12, 5, 0, '.706', 3],
          ['Green Bay Packers', 'GB', 'gb', 11, 6, 0, '.647', 4],
          ['Seattle Seahawks', 'SEA', 'sea', 10, 7, 0, '.588', 5]
        ]]
      ],
      wildBadge: rank => rank === 1 ? 'BYE' : rank <= 4 ? 'PLAYOFF' : rank <= 7 ? 'WC' : null
    },
    nhl: {
      name: 'NHL', season: '2024–25 season', sport: 'nhl',
      columns: ['W', 'L', 'OTL', 'PTS'],
      wildTitle: 'Wild Card Race',
      wildCutlines: [[2, 'Wild Card Cutline', 'wild-card']],
      wildAfter: 6,
      groups: [
        ['Eastern', [
          ['Washington Capitals', 'WSH', 'wsh', 51, 22, 9, 111],
          ['Toronto Maple Leafs', 'TOR', 'tor', 52, 26, 4, 108],
          ['Tampa Bay Lightning', 'TB', 'tb', 47, 27, 8, 102],
          ['Carolina Hurricanes', 'CAR', 'car', 47, 30, 5, 99],
          ['Florida Panthers', 'FLA', 'fla', 47, 31, 4, 98],
          ['New Jersey Devils', 'NJD', 'nj', 42, 33, 7, 91],
          ['Ottawa Senators', 'OTT', 'ott', 45, 30, 7, 97],
          ['Montreal Canadiens', 'MTL', 'mtl', 40, 31, 11, 91],
          ['Columbus Blue Jackets', 'CBJ', 'cbj', 40, 33, 9, 89],
          ['Detroit Red Wings', 'DET', 'det', 39, 35, 8, 86]
        ]],
        ['Western', [
          ['Winnipeg Jets', 'WPG', 'wpg', 56, 22, 4, 116],
          ['Vegas Golden Knights', 'VGK', 'vgk', 50, 22, 10, 110],
          ['Dallas Stars', 'DAL', 'dal', 50, 26, 6, 106],
          ['Los Angeles Kings', 'LA', 'la', 48, 25, 9, 105],
          ['Colorado Avalanche', 'COL', 'col', 49, 29, 4, 102],
          ['Edmonton Oilers', 'EDM', 'edm', 48, 29, 5, 101],
          ['Minnesota Wild', 'MIN', 'min', 45, 30, 7, 97],
          ['St. Louis Blues', 'STL', 'stl', 44, 30, 8, 96],
          ['Calgary Flames', 'CGY', 'cgy', 41, 27, 14, 96],
          ['Vancouver Canucks', 'VAN', 'van', 38, 30, 14, 90]
        ]]
      ],
      wildBadge: rank => rank <= 2 ? 'WC' : null
    },
    mlb: {
      name: 'MLB', season: '2024 season', sport: 'mlb',
      columns: ['W', 'L', 'PCT', 'GB', 'DIFF'],
      wildTitle: 'Wild Card Race',
      wildCutlines: [[3, 'Wild Card Cutline', 'wild-card']],
      wildAfter: 3,
      groups: [
        ['AL', [
          ['New York Yankees', 'NYY', 'nyy', 94, 68, '.580', '—', '+147'],
          ['Cleveland Guardians', 'CLE', 'cle', 92, 69, '.571', 1.5, '+87'],
          ['Houston Astros', 'HOU', 'hou', 88, 73, '.547', 5.5, '+91'],
          ['Baltimore Orioles', 'BAL', 'bal', 91, 71, '.562', 3, '+87'],
          ['Kansas City Royals', 'KC', 'kc', 86, 76, '.531', 8, '+91'],
          ['Detroit Tigers', 'DET', 'det', 86, 76, '.531', 8, '+40'],
          ['Seattle Mariners', 'SEA', 'sea', 85, 77, '.525', 9, '+69'],
          ['Minnesota Twins', 'MIN', 'min', 82, 80, '.506', 12, '+7'],
          ['Boston Red Sox', 'BOS', 'bos', 81, 81, '.500', 13, '+4']
        ]],
        ['NL', [
          ['Los Angeles Dodgers', 'LAD', 'lad', 98, 64, '.605', '—', '+156'],
          ['Philadelphia Phillies', 'PHI', 'phi', 95, 67, '.586', 3, '+113'],
          ['Milwaukee Brewers', 'MIL', 'mil', 93, 69, '.574', 5, '+136'],
          ['San Diego Padres', 'SD', 'sd', 93, 69, '.574', 5, '+91'],
          ['Atlanta Braves', 'ATL', 'atl', 89, 73, '.549', 9, '+97'],
          ['New York Mets', 'NYM', 'nym', 89, 73, '.549', 9, '+71'],
          ['Arizona Diamondbacks', 'ARI', 'ari', 89, 73, '.549', 9, '+98'],
          ['Chicago Cubs', 'CHC', 'chc', 83, 79, '.512', 15, '+67'],
          ['St. Louis Cardinals', 'STL', 'stl', 83, 79, '.512', 15, '−47']
        ]]
      ],
      wildBadge: rank => rank <= 3 ? 'WC' : null
    },
    soccer: {
      name: 'Premier League', season: '2024–25 season', sport: 'soccer',
      columns: ['MP', 'W', 'D', 'L', 'GD', 'PTS'],
      cutlines: [[5, 'Champions League Places', 'champions-league'], [6, 'Europa League Place', 'europa-league'], [17, 'Relegation Zone Below', 'relegation']],
      groups: [['Premier League', [
        ['Liverpool', 'LIV', '364', 38, 25, 9, 4, '+45', 84],
        ['Arsenal', 'ARS', '359', 38, 20, 14, 4, '+35', 74],
        ['Manchester City', 'MCI', '382', 38, 21, 8, 9, '+28', 71],
        ['Chelsea', 'CHE', '363', 38, 20, 9, 9, '+21', 69],
        ['Newcastle United', 'NEW', '361', 38, 20, 6, 12, '+21', 66],
        ['Aston Villa', 'AVL', '362', 38, 19, 9, 10, '+7', 66],
        ['Nottingham Forest', 'NFO', '393', 38, 19, 8, 11, '+12', 65],
        ['Brighton & Hove Albion', 'BHA', '331', 38, 16, 13, 9, '+7', 61],
        ['Bournemouth', 'BOU', '349', 38, 15, 11, 12, '+12', 56],
        ['Brentford', 'BRE', '337', 38, 16, 8, 14, '+9', 56],
        ['Fulham', 'FUL', '370', 38, 15, 9, 14, '0', 54],
        ['Crystal Palace', 'CRY', '384', 38, 13, 14, 11, '0', 53],
        ['Everton', 'EVE', '368', 38, 11, 15, 12, '−2', 48],
        ['West Ham United', 'WHU', '371', 38, 11, 10, 17, '−16', 43],
        ['Manchester United', 'MUN', '360', 38, 11, 9, 18, '−10', 42],
        ['Wolverhampton Wanderers', 'WOL', '380', 38, 12, 6, 20, '−15', 42],
        ['Tottenham Hotspur', 'TOT', '367', 38, 11, 5, 22, '−1', 38],
        ['Leicester City', 'LEI', '375', 38, 6, 7, 25, '−47', 25],
        ['Ipswich Town', 'IPS', '373', 38, 4, 10, 24, '−46', 22],
        ['Southampton', 'SOU', '376', 38, 2, 6, 30, '−60', 12]
      ]]]
    }
  };

  function fixtureFor(leagueKey) {
    const sample = samples[leagueKey];
    function buildGroups(wild) {
      return sample.groups.map(([name, entries]) => {
        let rows = entries;
        if (wild) {
          rows = entries.slice(sample.wildAfter || 0);
        } else if (leagueKey === 'nfl' || leagueKey === 'nhl' || leagueKey === 'mlb') {
          rows = [...entries].sort((a, b) => leagueKey === 'nhl'
            ? b[6] - a[6]
            : Number(b[leagueKey === 'nfl' ? 6 : 5]) - Number(a[leagueKey === 'nfl' ? 6 : 5]));
        }
        return {
          id: name.toLowerCase(),
          name,
          columns: sample.columns,
          cutlines: ((wild ? sample.wildCutlines : sample.cutlines) || [])
            .map(([afterRank, label, type]) => ({ afterRank, label, type })),
          teams: rows.map(([name, abbr, logoId, ...values], index) => {
            const rank = index + 1;
            const stats = Object.fromEntries(sample.columns.map((column, i) => [column, values[i]]));
            if (wild && leagueKey === 'mlb') {
              const [, , , wins, losses] = rows[2];
              const gb = ((wins - stats.W) + (stats.L - losses)) / 2;
              stats.GB = gb <= 0 ? '—' : gb;
            }
            const statusBadge = wild ? sample.wildBadge(rank)
              : leagueKey === 'nba' ? (rank <= 6 ? 'PLAYOFF' : rank <= 10 ? 'PLAY-IN' : null)
              : leagueKey === 'soccer' ? (rank <= 5 ? 'UCL' : rank === 6 ? 'UEL' : rank >= 18 ? 'REL' : null)
              : null;
            return {
              rank, name, abbr, stats, statusBadge,
              ...('GB' in stats ? { gb: stats.GB } : {}),
              logo: `https://a.espncdn.com/i/teamlogos/${sample.sport}/500/${logoId}.png`,
              note: leagueKey === 'mlb' && wild ? 'GB is measured from the last Wild Card spot.' : null
            };
          })
        };
      });
    }
    return {
      leagueKey,
      leagueName: sample.name,
      seasonLabel: sample.season,
      updatedAt: null,
      conferences: buildGroups(false),
      wildCard: sample.wildTitle
        ? { enabled: true, title: sample.wildTitle, conferences: buildGroups(true) }
        : null
    };
  }

  if (typeof window !== 'undefined') window.StandingsUI = { init };
  if (typeof module !== 'undefined' && module.exports) module.exports = { formatPercentage };
})();
