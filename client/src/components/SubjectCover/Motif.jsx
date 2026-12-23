import styles from './SubjectCover.module.scss';

/**
 * The pictures a subject can have, cut from the same paper: white sheets, one ink, the ground in the colour of the subject.
 * Every picture is drawn for a box of 214 x 112 and stands on its lower edge. A new one also needs its name in
 * `utils/subjectCovers.js` and in `i18n/locales/<language>/covers.js`.
 */
const { sheet, ink, soft, line, thin, way, fine } = styles;

const At = ({ x, y, turn = 0, children }) => <g transform={`translate(${x} ${y}) rotate(${turn})`}>{children}</g>;

/** A sheet of paper, `w` x `h` around its middle. */
const Paper = ({ x, y, turn, w, h, children }) => (
  <At x={x} y={y} turn={turn}>
    <rect x={-w / 2} y={-h / 2} width={w} height={h} rx="8" className={sheet} />
    {children}
  </At>
);

const Person = ({ x, y, scale = 1, front = false }) => (
  <g transform={`translate(${x} ${y}) scale(${scale})`}>
    <path d="M-31 52c0-34 11-46 31-46s31 12 31 46z" className={front ? ink : sheet} />
    <circle cy="-17" r="17" className={sheet} />
  </g>
);

const Gear = ({ x, y, r, teeth, turn = 0 }) => {
  const step = 360 / teeth;
  const tooth = r * 0.42;
  return (
    <At x={x} y={y} turn={turn}>
      {Array.from({ length: teeth }, (_, i) => (
        <rect key={i} x={-tooth / 2} y={-r * 1.24} width={tooth} height={r * 0.5} rx="3" transform={`rotate(${i * step})`} className={sheet} />
      ))}
      <circle r={r} className={sheet} />
      <circle r={r * 0.62} className={thin} />
      <circle r={r * 0.3} className={ink} />
    </At>
  );
};

const Coins = ({ x, count }) =>
  Array.from({ length: count }, (_, i) => (
    <g key={i}>
      <rect x={x - 24} y={94 - i * 13} width="48" height="13" rx="6.500" className={sheet} />
      <path d={`M${x - 10} ${100.5 - i * 13}h20`} className={fine} />
    </g>
  ));

const slides = (
  <>
    <path d="M118 58q16-14 32-4" className={way} />
    <Paper x={64} y={64} turn={-5} w={112} h={74}>
      <rect x="-43" y="-24" width="50" height="8" rx="2" className={ink} />
      <path d="M-43-5h86M-43 8h70M-43 21h46" className={thin} />
    </Paper>
    <At x={176} y={58} turn={5}>
      <rect x="-31" y="-41" width="62" height="82" rx="13" className={sheet} />
      <path d="M-10-11c0-14 21-14 21 0 0 9-10.500 8-10.500 17M.5 17v.5" className={line} />
    </At>
  </>
);

const ideas = (
  <>
    <Paper x={40} y={74} turn={-9} w={58} h={58}>
      <path d="M-17-10h34M-17 3h24" className={thin} />
    </Paper>
    <Paper x={98} y={64} turn={5} w={58} h={58}>
      <rect x="-17" y="-15" width="26" height="7" rx="2" className={ink} />
      <path d="M-17 4h34M-17 16h20" className={thin} />
    </Paper>
    <path d="M170 21a29 29 0 0 0-16 53c3 2 4 5 4 9h24c0-4 1-7 4-9a29 29 0 0 0-16-53z" className={sheet} />
    <path d="M161 52l9 8 9-8M170 60v20" className={fine} />
    <path d="M160 91h20M164 100h12" className={line} />
    <path d="M170 5V-3M136 18l-6-6M204 18l6-6M210 49h7" className={fine} />
  </>
);

const summit = (
  <>
    <path d="M6 116 66 50l58 66z" className={sheet} />
    <path d="M66 50 46 72l12 6 9-7 11 9 7-9z" className={soft} />
    <path d="M62 116 140 26l70 90z" className={sheet} />
    <path d="m140 26-27 31 14 8 12-9 14 11 11-10z" className={soft} />
    <path d="M118 108q32-4 22-18t10-20" className={way} />
    <path d="M140 27V-2" className={fine} />
    <path d="M141-3l25 8-25 9z" className={ink} />
  </>
);

const globe = (
  <>
    <path d="M52 78q26 24 48 4" className={way} />
    <path d="M8 62 60 36 46 88 34 72z" className={sheet} />
    <path d="M60 36 34 72v17l9-12z" className={soft} />
    <circle cx="156" cy="58" r="46" className={sheet} />
    <path d="M156 12c-28 26-28 66 0 92M156 12c28 26 28 66 0 92M156 12v92M110 58h92M117 35q39 16 78 0M117 81q39-16 78 0" className={fine} />
    <circle cx="137" cy="42" r="6" className={ink} />
    <circle cx="176" cy="72" r="6" className={ink} />
  </>
);

const team = (
  <>
    <Person x={56} y={66} scale={0.86} />
    <Person x={176} y={66} scale={0.86} />
    <Person x={116} y={56} scale={1.1} front />
  </>
);

const wellbeing = (
  <>
    <path d="M42 116V60" className={fine} />
    <path d="M42 90C16 90 6 74 6 60c22 0 36 10 36 30z" className={sheet} />
    <path d="M42 74c0-22 12-36 34-36 0 22-12 36-34 36z" className={sheet} />
    <path d="M42 90 21 71M42 74l20-23" className={fine} />
    <path d="M148 104C92 68 100 18 126 18c12 0 19 8 22 16 3-8 10-16 22-16 26 0 34 50-22 86z" className={sheet} />
    <path d="M112 58h18l8-17 12 32 9-15h25" className={line} />
  </>
);

const research = (
  <>
    <Paper x={76} y={68} turn={-6} w={86} h={106}>
      <rect x="-31" y="-40" width="42" height="8" rx="2" className={ink} />
      <path d="M-31-20h62M-31-6h62M-31 8h48M-31 22h58" className={thin} />
    </Paper>
    <path d="m169 78 24 25" className={styles.handle} />
    <circle cx="146" cy="54" r="33" className={sheet} />
    <circle cx="146" cy="54" r="30" className={line} />
    <path d="M132 46h28M132 61h18" className={thin} />
  </>
);

const chart = (
  <Paper x={112} y={62} turn={-3} w={176} h={100}>
    <rect x="-70" y="8" width="20" height="28" rx="3" className={soft} />
    <rect x="-38" y="-6" width="20" height="42" rx="3" className={soft} />
    <rect x="-6" y="0" width="20" height="36" rx="3" className={soft} />
    <rect x="26" y="-18" width="20" height="54" rx="3" className={soft} />
    <path d="M-60-6-28-22 4-15 36-35 66-38" className={line} />
    <circle cx="-28" cy="-22" r="6" className={ink} />
    <circle cx="36" cy="-35" r="6" className={ink} />
  </Paper>
);

const code = (
  <>
    <Paper x={76} y={66} turn={-5} w={128} h={92}>
      <path d="M-48-28h30M-34-12h44M-34 4h62M-34 20h28" className={thin} />
      <path d="M-4-28h30M-48 34h14" className={line} />
    </Paper>
    <Paper x={168} y={60} turn={6} w={76} h={76}>
      <path d="M-15-13-28 0l13 13M15-13 28 0 15 13M6-19-6 19" className={line} />
    </Paper>
  </>
);

const science = (
  <>
    {[0, 60, 120].map((turn) => (
      <ellipse key={turn} cx="54" cy="58" rx="44" ry="16" transform={`rotate(${turn} 54 58)`} className={styles.orbit} />
    ))}
    <circle cx="54" cy="58" r="9" className={ink} />
    <circle cx="98" cy="58" r="6" className={sheet} />
    <circle cx="32" cy="20" r="6" className={sheet} />
    <path d="M140 12v32l-31 50a9 9 0 0 0 8 14h70a9 9 0 0 0 8-14l-31-50V12z" className={sheet} />
    <path d="M126 74h52l13 21a6 6 0 0 1-5 9h-68a6 6 0 0 1-5-9z" className={soft} />
    <path d="M134 11h36" className={line} />
    <circle cx="146" cy="89" r="5" className={sheet} />
    <circle cx="162" cy="80" r="4" className={sheet} />
  </>
);

const maths = (
  <>
    <Paper x={74} y={66} turn={-5} w={120} h={92}>
      <path d="M-46-28v58h92M-46 10h92M-46-10h92M-23-28v58M0-28v58M23-28v58" className={styles.grid} />
      <path d="M-42-24C-24 44 20 44 40-28" className={line} />
    </Paper>
    <Paper x={170} y={60} turn={6} w={68} h={80}>
      <path d="M-20-14h40M-9-14v32M9-14v24q0 8 9 7" className={line} />
    </Paper>
  </>
);

const books = (
  <>
    <rect x="14" y="30" width="24" height="82" rx="4" className={sheet} />
    <path d="M14 46h24M14 92h24" className={fine} />
    <rect x="38" y="42" width="20" height="70" rx="4" className={ink} />
    <g transform="rotate(12 72 112)">
      <rect x="62" y="34" width="24" height="78" rx="4" className={sheet} />
      <path d="M69 52h10M69 62h10" className={thin} />
    </g>
    <rect x="106" y="82" width="102" height="24" rx="5" className={sheet} />
    <path d="M124 82v24M190 82v24" className={fine} />
    <rect x="114" y="60" width="86" height="22" rx="5" className={ink} />
    <rect x="108" y="36" width="94" height="24" rx="5" className={sheet} />
    <path d="M130 48h48" className={thin} />
  </>
);

const languages = (
  <>
    <path d="M22 26h70a12 12 0 0 1 12 12v40a12 12 0 0 1-12 12H48L28 106V90h-6a12 12 0 0 1-12-12V38a12 12 0 0 1 12-12z" className={sheet} />
    <path d="M40 75 57 38l17 37M46 63h22" className={line} />
    <path d="M134 12h56a12 12 0 0 1 12 12v44a12 12 0 0 1-12 12h-6v17l-21-17h-29a12 12 0 0 1-12-12V24a12 12 0 0 1 12-12z" className={sheet} />
    <path d="M176 31a16 16 0 1 0 0 22" className={line} />
    <path d="M164 58q7 5 0 11" className={fine} />
  </>
);

const law = (
  <>
    <path d="M128 18v84" className={line} />
    <path d="M98 102h60" className={line} />
    <path d="M68 38q60-22 120 0" className={line} />
    <circle cx="128" cy="18" r="8" className={sheet} />
    <path d="M68 38 46 74h44zM188 38l-24 36h44z" className={fine} />
    <path d="M40 74h56a28 24 0 0 1-56 0zM158 74h56a28 24 0 0 1-56 0z" className={sheet} />
  </>
);

const art = (
  <>
    <g transform="rotate(-24 42 70)">
      <path d="M32 44h20v72H32z" className={sheet} />
      <path d="M32 44 42 20l10 24z" className={sheet} />
      <path d="m38 30 4-10 4 10z" className={ink} />
      <path d="M42 50v60" className={thin} />
    </g>
    <path d="M146 12c-42 0-66 24-66 50 0 25 22 44 50 44 11 0 13-7 10-15-4-10 4-17 16-17h22c16 0 26-10 26-24 0-23-24-38-58-38z" className={sheet} />
    <circle cx="106" cy="56" r="9" className={ink} />
    <circle cx="128" cy="34" r="9" className={soft} />
    <circle cx="158" cy="31" r="9" className={ink} />
    <circle cx="183" cy="48" r="9" className={soft} />
  </>
);

const gears = (
  <>
    <Gear x={74} y={64} r={36} teeth={9} />
    <Gear x={148} y={36} r={24} teeth={8} turn={8} />
    <Gear x={166} y={94} r={22} teeth={8} turn={20} />
  </>
);

const money = (
  <>
    <Coins x={40} count={2} />
    <Coins x={94} count={4} />
    <Coins x={148} count={3} />
    <circle cx="178" cy="46" r="29" className={sheet} />
    <circle cx="178" cy="46" r="21" className={fine} />
    <path d="m170 55 16-18M170 38v.5M186 54v.5" className={line} />
  </>
);

const marketing = (
  <>
    <path d="M72 76h22l8 32H82z" className={sheet} />
    <path d="M58 40h36l68-32v92L94 78H58a19 19 0 0 1 0-38z" className={sheet} />
    <path d="M94 40v38" className={fine} />
    <path d="M58 40h22v38H58a19 19 0 0 1 0-38z" className={soft} />
    <path d="M178 54h22M174 30l18-13M174 78l18 13" className={line} />
  </>
);

const MOTIFS = { slides, ideas, summit, globe, team, wellbeing, research, chart, code, science, maths, books, languages, law, art, gears, money, marketing };

/** One picture of `COVER_NAMES` (utils/subjectCovers.js). */
export const Motif = ({ name }) => MOTIFS[name] ?? null;
