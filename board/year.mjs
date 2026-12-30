// Draws the contributions tile of the profile board, assets/year.svg, from the
// account's contribution calendar. A scheduled job runs it every night.
//
//   GITHUB_TOKEN=... node board/year.mjs            asks GitHub for the calendar
//   node board/year.mjs --data calendar.json        draws from a saved answer
//   node board/year.mjs --query                     prints the question it asks
//
// A README can show only pictures, and a picture cannot load anything, so the
// font and the chrome digits are written into the SVG itself. The digits are
// sprites of the portfolio's liquid chrome (board/digits). The font is a
// cut-down, renamed copy of Mona Sans (SIL Open Font License 1.1,
// https://github.com/github/mona-sans).
import { readFile, writeFile } from 'node:fs/promises';

const LOGIN = process.env.BOARD_LOGIN ?? 'zainulwahaj';
const QUERY = `query($login: String!) { user(login: $login) { contributionsCollection {
  totalCommitContributions totalPullRequestContributions totalRepositoriesWithContributedCommits restrictedContributionsCount
  contributionCalendar { totalContributions weeks { contributionDays { contributionCount } } } } } }`;
const arg = (name) => { const i = process.argv.indexOf(name); return i < 0 ? null : process.argv[i + 1] ?? ''; };

if (process.argv.includes('--query')) { console.log(QUERY); process.exit(0); }

async function ask() {
  const saved = arg('--data');
  if (saved) return JSON.parse(await readFile(saved, 'utf8'));
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new Error('GITHUB_TOKEN is not set. Use --data with a saved answer to draw without it.');
  const answer = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: `bearer ${token}`, 'content-type': 'application/json', 'user-agent': 'profile-board' },
    body: JSON.stringify({ query: QUERY, variables: { login: LOGIN } }),
  });
  if (!answer.ok) throw new Error(`GitHub answered ${answer.status}`);
  return answer.json();
}

const answer = await ask();
if (answer.errors || !answer.data?.user) throw new Error(`no calendar in the answer: ${JSON.stringify(answer.errors ?? answer).slice(0, 300)}`);
const year = answer.data.user.contributionsCollection, calendar = year.contributionCalendar;
const weeks = calendar.weeks.map((w) => w.contributionDays.map((d) => d.contributionCount));
const counts = weeks.flat(), total = calendar.totalContributions, hidden = year.restrictedContributionsCount;
if (!counts.length) throw new Error('the calendar is empty');
const say = (n) => n.toLocaleString('en-US');

// The job's own token cannot see inside private repositories. GitHub then gives the size of that
// share and nothing more, so the three lines say what any visitor can check on the profile.
const lines = hidden > 0
  ? [[say(hidden), 'in private repositories'], [say(total - hidden), 'in public repositories'], [say(counts.filter(Boolean).length), 'active days']]
  : [[say(year.totalCommitContributions), 'commits'], [say(year.totalPullRequestContributions), 'pull requests'], [say(year.totalRepositoriesWithContributedCommits), 'repositories']];

const here = new URL('.', import.meta.url);
const base64 = async (file) => (await readFile(new URL(file, here))).toString('base64');

// ---- the tile: 558 x 326.64 with a 5px clear margin, the same cell as the picture it replaces
const W = 568, H = 336.64, TILE = { x: 5, y: 5, w: 558, h: 326.64 }, INK = '#fff', QUIET = '#9aa3ad';

// ---- the number, set from chrome sprites. Sizes are those of the files in board/digits; digits stand 132px tall in them.
const GLYPH = { 0: 185, 1: 94, 2: 158, 3: 134, 4: 164, 5: 127, 6: 136, 7: 126, 8: 152, 9: 148, ',': 58 }, GLYPH_H = 187;
const figure = say(total), natural = [...figure].reduce((sum, c) => sum + GLYPH[c], 0);
const scale = Math.min(0.5, 300 / natural);          // digits 66px tall, smaller only if the number grows too long for its side
let pen = 21.6;
const used = new Map(), digits = [];
for (const c of figure) {
  if (!used.has(c)) used.set(c, await base64(`digits/${c === ',' ? 'comma' : c}.webp`));
  digits.push(`<use href="#g${c === ',' ? 'c' : c}" x="${pen.toFixed(1)}" y="20.9"/>`);
  pen += GLYPH[c] * scale - 1;
}
const sprites = [...used].map(([c, data]) => `<image id="g${c === ',' ? 'c' : c}" width="${(GLYPH[c] * scale).toFixed(1)}" height="${(GLYPH_H * scale).toFixed(1)}" href="data:image/webp;base64,${data}"/>`).join('');

// ---- the skyline: one tower a day, weeks left to right, seven rows deep
const CITY = { x: 33, w: 500, top: 84 };
const p = CITY.w / (weeks.length + 3), bw = p * 0.6, dx = p * 0.4, dy = p * 0.78, most = Math.max(...counts);
const cityH = Math.ceil(CITY.top + dy * 7 + 8), cityY = TILE.y + TILE.h - 20 - cityH;
const busy = counts.filter(Boolean).sort((a, b) => a - b), at = (q) => busy[Math.floor(busy.length * q)] ?? 0;
const level = (c) => (c === 0 ? 0 : c <= at(0.25) ? 1 : c <= at(0.5) ? 2 : c <= at(0.8) ? 3 : 4);
const TONE = [['#161a20', '#222831', '#101318'], ['#7a2f14', '#a8532f', '#55200d'], ['#b9431a', '#de7248', '#812d10'], ['#e5521d', '#ff9164', '#a2380f'], ['#ff5b1f', '#ffb99b', '#b8400f']];
const f = (n) => String(Math.round(n * 10) / 10);
const faces = (x, y, h) => [`M${f(x)} ${f(y)}h${f(bw)}v${f(h)}h${f(-bw)}z`, `M${f(x)} ${f(y)}l${f(dx)} ${f(-dy)}h${f(bw)}l${f(-dx)} ${f(dy)}z`, `M${f(x + bw)} ${f(y)}l${f(dx)} ${f(-dy)}v${f(h)}l${f(-dx)} ${f(dy)}z`];
const ground = ['', '', ''], towers = [];
for (let row = 0; row < 7; row++) {
  const ox = CITY.x + (6 - row) * dx, base = cityY + cityH - 4 - (6 - row) * dy;
  weeks.forEach((days, week) => {
    const c = days[row];
    if (c === undefined) return;
    const x = week * p + ox;
    // every day gets its slab of ground, so the grid stays whole while the towers are down
    faces(x, base - 2.4, 2.4).forEach((d, i) => { ground[i] += d; });
    if (c === 0) return;
    const h = 4 + CITY.top * Math.sqrt(c / most), [front, roof, side] = TONE[level(c)], [a, b, d] = faces(x, base - h, h);
    // each tower grows from its own foot; the wave runs along the weeks
    towers.push(`<g class="t" style="transform-origin:0 ${f(base)}px;animation-delay:${(week * 0.024).toFixed(2)}s"><path fill="${front}" d="${a}"/><path fill="${roof}" d="${b}"/><path fill="${side}" d="${d}"/></g>`);
  });
}

const label = `${figure} contributions in the last year: ${lines.map(([n, what]) => `${n} ${what}`).join(', ')}.`;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${label}">
<title>${label}</title>
<style>
@font-face{font-family:"Board Sans";src:url(data:font/woff2;base64,${await base64('board-sans.woff2')}) format("woff2");font-weight:200 900}
text{font-family:"Board Sans",-apple-system,"Segoe UI",Helvetica,Arial,sans-serif}
.l{font-size:15.5px;fill:${QUIET}}
.s{font-size:14.5px;font-weight:500;fill:${QUIET};text-anchor:end}
.s tspan{font-weight:750;fill:${INK}}
.t{animation:rise 11s cubic-bezier(.2,.9,.25,1) infinite both}
@keyframes rise{0%{transform:scaleY(0)}8%{transform:scaleY(1.05)}12%,95%{transform:scaleY(1)}100%{transform:scaleY(0)}}
</style>
<defs>${sprites}</defs>
<rect x="${TILE.x}" y="${TILE.y}" width="${TILE.w}" height="${TILE.h}" rx="22" fill="#050506"/>
${digits.join('')}
<text class="l" x="33" y="125.7">contributions in the last year</text>
${lines.map(([n, what], i) => `<text class="s" x="535" y="${(82.9 + i * 21.75).toFixed(1)}"><tspan>${n}</tspan> ${what}</text>`).join('\n')}
<path fill="${TONE[0][0]}" d="${ground[0]}"/><path fill="${TONE[0][1]}" d="${ground[1]}"/><path fill="${TONE[0][2]}" d="${ground[2]}"/>
${towers.join('\n')}
</svg>
`;
await writeFile(new URL('../assets/year.svg', here), svg);
console.log(`assets/year.svg: ${figure} contributions, ${lines.map(([n, what]) => `${n} ${what}`).join(', ')} (${Math.round(svg.length / 1024)} KB)`);
