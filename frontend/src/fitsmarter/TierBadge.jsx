// FitSmarter: the badge of each strength level: shields that grow wings, cut gems, a crown, a
// starred crest and a temple. Drawn here, so they are sharp at any size. The colours are BadgeDefs,
// rendered once per screen (Hub.jsx GemDefs). Part of this AGPL fork.

// light, middle, dark
export const BADGE = {
  iron: ['#C3CAD3', '#7B828C', '#343941'], bronze: ['#F0BC94', '#B97546', '#5A3018'], silver: ['#FFFFFF', '#A9B4C4', '#4B5768'],
  gold: ['#FFF1A8', '#EDB52E', '#7D5206'], ruby: ['#FFB3BC', '#EE3148', '#75081B'], emerald: ['#B4FFD0', '#23BE68', '#075230'],
  diamond: ['#FFFFFF', '#7FD0F7', '#2272B4'], champion: ['#EBC8FF', '#A24BF0', '#46148E'], symmetric: ['#CDEEFF', '#2F8CF0', '#0C2F86'],
  olympian: ['#FFF3C4', '#DDAF4B', '#76521A'],
}
const STAR = 'M32 20.5L35 27.9L43 28.4L36.9 33.5L38.9 41.3L32 37L25.1 41.3L27.1 33.5L21 28.4L29 27.9Z'
const SPARK = 'M32 20L34.8 29.2L44 32L34.8 34.8L32 44L29.2 34.8L20 32L29.2 29.2Z'
const poly = p => 'M' + p.map(x => x.join(' ')).join('L') + 'Z'

function Shield({ g, wings }) {
  const wing = <>{[[12, 17, 0, 11, 4, 21, 12, 24], [12, 26, 2, 22, 6, 31, 12.5, 33], [13, 35, 5, 32, 9, 40, 15, 41]].map((p, i) => <path key={i} d={`M${p[0]} ${p[1]}L${p[2]} ${p[3]}L${p[4]} ${p[5]}L${p[6]} ${p[7]}Z`} fill={`url(#${g})`} stroke={`var(--bd)`} strokeWidth="1" />)}</>
  return <>
    {wings && <><g>{wing}</g><g transform="translate(64) scale(-1 1)">{wing}</g></>}
    <path d="M32 5L52 12V31C52 45 43 54 32 60C21 54 12 45 12 31V12Z" fill={`url(#${g})`} />
    <path d="M32 10.5L47.5 16V31C47.5 42 40.5 49.5 32 54.3C23.5 49.5 16.5 42 16.5 31V16Z" fill="var(--bd)" />
    <path d="M32 13L45.3 17.7V31C45.3 40.7 39.3 47.4 32 51.7C24.7 47.4 18.7 40.7 18.7 31V17.7Z" fill={`url(#${g})`} opacity=".62" />
    <path d="M32 5L52 12V31C52 45 43 54 32 60Z" fill="#000" opacity=".17" />
    <path d={STAR} fill="var(--bl)" stroke="var(--bd)" strokeWidth="1.3" strokeLinejoin="round" />
  </>
}
const OUT = [[32, 4], [56, 18], [56, 46], [32, 60], [8, 46], [8, 18]], IN = [[32, 15], [46.5, 23.5], [46.5, 40.5], [32, 49], [17.5, 40.5], [17.5, 23.5]]
const Cut = () => <>
  {OUT.map((p, i) => <path key={i} d={poly([p, OUT[(i + 1) % 6], IN[(i + 1) % 6], IN[i]])} fill={['var(--bm)', 'var(--bd)', 'var(--bd)', 'var(--bd)', 'var(--bm)', 'var(--bl)'][i]} opacity={[1, .92, .78, .95, .85, .9][i]} />)}
  <path d={poly(IN)} fill="var(--bm)" /><path d={poly([IN[5], IN[0], IN[1], [32, 32]])} fill="var(--bl)" opacity=".55" /><path d={poly([IN[2], IN[3], IN[4], [32, 32]])} fill="var(--bd)" opacity=".45" />
  <path d={poly(OUT)} fill="none" stroke="var(--bl)" strokeWidth="1.4" strokeLinejoin="round" opacity=".8" />
  <path d={SPARK} fill="#fff" opacity=".9" />
</>
const Brilliant = () => <>
  {[[[[14, 12], [32, 12], [21, 26]], 'var(--bl)', .85], [[[32, 12], [50, 12], [43, 26]], 'var(--bm)', .9], [[[32, 12], [43, 26], [21, 26]], '#fff', .95], [[[14, 12], [21, 26], [2, 26]], 'var(--bm)', .95], [[[50, 12], [62, 26], [43, 26]], 'var(--bd)', .9],
    [[[2, 26], [21, 26], [32, 58]], 'var(--bm)', 1], [[[21, 26], [43, 26], [32, 58]], 'var(--bl)', .92], [[[43, 26], [62, 26], [32, 58]], 'var(--bd)', 1]].map(([p, f, o], i) => <path key={i} d={poly(p)} fill={f} opacity={o} />)}
  <path d="M14 12H50L62 26L32 58L2 26Z" fill="none" stroke="#fff" strokeWidth="1.3" strokeLinejoin="round" opacity=".85" />
</>
const gem = (x, y, r) => <path key={x} d={`M${x} ${y - r}L${x + r * .75} ${y}L${x} ${y + r}L${x - r * .75} ${y}Z`} fill="var(--bl)" stroke="var(--bd)" strokeWidth=".9" />
const Crown = ({ g }) => <>
  <path d="M9 25L18.5 36L21.5 20L28 33L32 13L36 33L42.5 20L45.5 36L55 25L50.5 49H13.5Z" fill={`url(#${g})`} stroke="var(--bl)" strokeWidth="1.3" strokeLinejoin="round" />
  <path d="M32 13L36 33L42.5 20L45.5 36L55 25L50.5 49H32Z" fill="#000" opacity=".2" />
  <rect x="12.5" y="49" width="39" height="7.5" rx="2" fill={`url(#${g})`} stroke="var(--bl)" strokeWidth="1.2" />
  {gem(9, 22, 5)}{gem(21.5, 16.5, 5)}{gem(32, 8.5, 6.5)}{gem(42.5, 16.501, 5)}{gem(55, 22, 5)}<path d="M32 34L37 41L32 48L27 41Z" fill="var(--bl)" stroke="var(--bd)" />
</>
const Crest = ({ g }) => <>
  <path d="M32 2L43 9L57 9.5L57.5 25L62 32L57.5 39L55 51L42 55L32 62L22 55L9 51L6.5 39L2 32L6.5 25L7 9.5L21 9Z" fill={`url(#${g})`} stroke="var(--bl)" strokeWidth="1.2" strokeLinejoin="round" />
  <path d="M32 2L43 9L57 9.5L57.5 25L62 32L57.5 39L55 51L42 55L32 62Z" fill="#000" opacity=".18" />
  <path d={poly(OUT.map(([x, y]) => [32 + (x - 32) * .84, 32 + (y - 32) * .84]))} fill="var(--bd)" stroke="var(--bl)" strokeWidth="1.2" />
  <path d={poly(IN.map(([x, y]) => [32 + (x - 32) * 1.12, 32 + (y - 32) * 1.12]))} fill={`url(#${g})`} opacity=".75" />
  <path d={SPARK} fill="var(--bl)" opacity=".75" transform="rotate(45 32 32) translate(6.4 6.4) scale(.8)" /><path d="M32 13L35.2 28.8L51 32L35.2 35.2L32 51L28.8 35.2L13 32L28.8 28.8Z" fill="#fff" />
</>
const leaf = (x, y, a) => <ellipse key={y} cx={x} cy={y} rx="4.3" ry="1.9" transform={`rotate(${a} ${x} ${y})`} fill="var(--bm)" stroke="var(--bd)" strokeWidth=".6" />
const Laurel = () => <>{leaf(4.5, 31, 70)}{leaf(4.5, 38, 58)}{leaf(6.5, 45, 45)}{leaf(10, 51.5, 32)}{leaf(16, 57, 16)}</>
const Temple = ({ g }) => <>
  <Laurel /><g transform="translate(64) scale(-1 1)"><Laurel /></g>
  <path d="M32 6L54 20.5H10Z" fill={`url(#${g})`} stroke="var(--bl)" strokeWidth="1.2" strokeLinejoin="round" /><path d="M32 10.5L44.5 18.5H19.5Z" fill="var(--bd)" opacity=".7" />
  <rect x="11.5" y="21.5" width="41" height="4.5" rx="1" fill={`url(#${g})`} />
  {[14.5, 24, 33.8, 43.5].map(x => <g key={x}><rect x={x} y="27" width="6" height="19" rx="1" fill={`url(#${g})`} /><rect x={x + 3.3} y="27" width="2.7" height="19" fill="#000" opacity=".22" /></g>)}
  <rect x="11.5" y="47" width="41" height="3.8" rx="1" fill={`url(#${g})`} /><rect x="13" y="51.5" width="38" height="4.5" rx="1" fill={`url(#${g})`} />
</>
const ART = { iron: g => <Shield g={g} />, bronze: g => <Shield g={g} />, silver: g => <Shield g={g} wings />, gold: g => <Shield g={g} wings />, ruby: () => <Cut />, emerald: () => <Cut />,
  diamond: () => <Brilliant />, champion: g => <Crown g={g} />, symmetric: g => <Crest g={g} />, olympian: g => <Temple g={g} /> }

export function TierBadge({ id, size = 24, className = '' }) {
  const [l, m, d] = BADGE[id] || BADGE.iron
  return <svg className={'fs-gem ' + className} width={size} height={size} viewBox="0 0 64 64" style={{ '--bl': l, '--bm': m, '--bd': d }} aria-hidden="true">{(ART[id] || ART.iron)('fsb-' + id)}</svg>
}
export const BadgeDefs = () => Object.entries(BADGE).map(([id, [l, m, d]]) => <linearGradient key={id} id={'fsb-' + id} x1=".1" y1="0" x2=".75" y2="1"><stop offset="0" stopColor={l} /><stop offset=".48" stopColor={m} /><stop offset="1" stopColor={d} /></linearGradient>)
