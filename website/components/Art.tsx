// The site's creatives: flat isometric drawings, one per topic, all built from the same few pieces (blocks with three shades,
// coin stacks, sparkles, a floating white tag), so every page looks like one family. Pure SVG: sharp at any size, no image files.
import type { ReactNode } from "react";

const C = Math.cos(Math.PI / 6);
const S = 0.5;

export type ToneName = "green" | "blue" | "orange" | "navy" | "sky" | "white";
const TONES: Record<ToneName, { top: string; left: string; right: string }> = {
  green: { top: "#bfe8cd", left: "#17a34a", right: "#12823b" },
  blue: { top: "#c9dbff", left: "#2563eb", right: "#1c4ec0" },
  orange: { top: "#ffe1bd", left: "#fd8d05", right: "#d87503" },
  navy: { top: "#c4cee9", left: "#1e3a8a", right: "#132a68" },
  sky: { top: "#e3eeff", left: "#8fb6ea", right: "#699de1" },
  white: { top: "#ffffff", left: "#eef2f8", right: "#dbe3ef" },
};

/** The ground point the drawing is measured from. */
const OX = 260;
const OY = 190;
const px = (x: number, y: number) => OX + (x - y) * C;
const py = (x: number, y: number, z: number) => OY + (x + y) * S - z;
const pts = (list: [number, number, number][]) => list.map(([x, y, z]) => `${px(x, y).toFixed(1)},${py(x, y, z).toFixed(1)}`).join(" ");

/** A block standing at (x, y, z), w wide (towards the right), d deep (towards the left), h tall. */
function Box({ x, y, z = 0, w, d, h, tone }: { x: number; y: number; z?: number; w: number; d: number; h: number; tone: ToneName }) {
  const t = TONES[tone];
  return (
    <g>
      <polygon points={pts([[x, y + d, z], [x + w, y + d, z], [x + w, y + d, z + h], [x, y + d, z + h]])} fill={t.left} />
      <polygon points={pts([[x + w, y, z], [x + w, y + d, z], [x + w, y + d, z + h], [x + w, y, z + h]])} fill={t.right} />
      <polygon points={pts([[x, y, z + h], [x + w, y, z + h], [x + w, y + d, z + h], [x, y + d, z + h]])} fill={t.top} />
    </g>
  );
}

/** Flat drawing laid on the left-facing side of a block: (0,0) is its top-left corner at (x, y, z), u runs along it, v down. */
function OnLeft({ x, y, z, children }: { x: number; y: number; z: number; children: ReactNode }) {
  return <g transform={`matrix(${C},${S},0,1,${px(x, y)},${py(x, y, z)})`}>{children}</g>;
}
/** The same on the right-facing side: (0,0) at the face's front corner (x, y, z), u runs towards the back. */
function OnRight({ x, y, z, children }: { x: number; y: number; z: number; children: ReactNode }) {
  return <g transform={`matrix(${C},${-S},0,1,${px(x, y)},${py(x, y, z)})`}>{children}</g>;
}
/** The same on a top: u runs to the right-down, v to the left-down. */
function OnTop({ x, y, z, children }: { x: number; y: number; z: number; children: ReactNode }) {
  return <g transform={`matrix(${C},${S},${-C},${S},${px(x, y)},${py(x, y, z)})`}>{children}</g>;
}

function Sparkle({ x, y, r, color = "#17a34a", opacity = 1 }: { x: number; y: number; r: number; color?: string; opacity?: number }) {
  const k = r * 0.22;
  return <path d={`M${x} ${y - r}L${x + k} ${y - k}L${x + r} ${y}L${x + k} ${y + k}L${x} ${y + r}L${x - k} ${y + k}L${x - r} ${y}L${x - k} ${y - k}Z`} fill={color} opacity={opacity} />;
}

/** A stack of coins at a point of the picture (not of the ground), with a sign on the top one. */
function Coins({ cx, cy, n, r = 32, tone = "green", sign }: { cx: number; cy: number; n: number; r?: number; tone?: ToneName; sign?: string }) {
  const t = TONES[tone];
  const ry = r * 0.45;
  return (
    <g>
      {Array.from({ length: n }, (_, i) => {
        const y = cy - i * 12;
        return (
          <g key={i}>
            <path d={`M${cx - r} ${y}v8a${r} ${ry} 0 0 0 ${2 * r} 0v-8z`} fill={t.right} />
            <ellipse cx={cx} cy={y} rx={r} ry={ry} fill={t.top} stroke={t.left} strokeWidth="2.5" />
          </g>
        );
      })}
      {sign && (
        <text x={cx} y={cy - (n - 1) * 12 + r * 0.17} textAnchor="middle" fontSize={r * 0.55} fontWeight="700" fill={t.right}>
          {sign}
        </text>
      )}
    </g>
  );
}

/** The floating white card that says what the drawing is about. */
function Tag({ x, y, title, sub, color = "#12823b" }: { x: number; y: number; title: string; sub: string; color?: string }) {
  const w = Math.max(title.length * 13.5, sub.length * 7.6) + 28;
  return (
    <g className="art-float" transform={`rotate(-4 ${x + w / 2} ${y + 34})`}>
      <rect x={x} y={y} width={w} height="68" rx="16" fill="#fff" stroke="#e2e8f0" strokeWidth="2" />
      <text x={x + 14} y={y + 32} fontSize="24" fontWeight="700" fill={color}>
        {title}
      </text>
      <text x={x + 14} y={y + 54} fontSize="14.5" fontWeight="500" fill="#64748b">
        {sub}
      </text>
    </g>
  );
}

const Ground = ({ rx = 160, cy = 330 }: { rx?: number; cy?: number }) => <ellipse cx="260" cy={cy} rx={rx} ry={rx * 0.2} fill="#dfe5ee" />;

/** Lowers the blocks of a drawing until they stand on its ground. */
const Down = ({ by, children }: { by: number; children: ReactNode }) => <g transform={`translate(0 ${by})`}>{children}</g>;

function Gift() {
  return (
    <>
      <Ground rx={145} cy={318} />
      <Down by={55}>
      <Box x={-70} y={-70} w={140} d={140} h={105} tone="green" />
      <OnLeft x={-70} y={70} z={105}>
        <rect x="56" y="0" width="28" height="105" fill="#fff" />
      </OnLeft>
      <OnRight x={70} y={70} z={105}>
        <rect x="56" y="0" width="28" height="105" fill="#e6f6ec" />
      </OnRight>
      <Box x={-80} y={-80} z={105} w={160} d={160} h={28} tone="green" />
      <OnTop x={-80} y={-80} z={133}>
        <rect x="66" y="0" width="28" height="160" fill="#fff" />
        <rect x="0" y="66" width="160" height="28" fill="#fff" opacity="0.9" />
      </OnTop>
      <g stroke="#12823b" strokeWidth="5" fill="#fff">
        <path d="M258 62c-22-30-58-30-54-8 3 17 33 16 54 8z" />
        <path d="M262 62c22-30 58-30 54-8-3 17-33 16-54 8z" />
        <circle cx="260" cy="62" r="11" fill="#17a34a" />
      </g>
      </Down>
      <Coins cx={104} cy={312} n={4} sign="₹" />
      <Coins cx={412} cy={236} n={2} r={23} />
      <Sparkle x={112} y={108} r={17} />
      <Sparkle x={178} y={38} r={10} opacity={0.35} />
      <Sparkle x={382} y={296} r={11} opacity={0.35} />
    </>
  );
}

function Fees() {
  return (
    <>
      <Ground cy={320} />
      <Down by={85}>
      <Box x={-95} y={-10} w={140} d={20} h={190} tone="white" />
      <OnLeft x={-95} y={10} z={190}>
        <rect x="0" y="0" width="140" height="36" fill="#17a34a" />
        <text x="14" y="25" fontSize="17" fontWeight="700" fill="#fff">
          RECEIPT
        </text>
        {[58, 80, 102].map((v) => (
          <g key={v}>
            <rect x="14" y={v} width="66" height="8" rx="4" fill="#cbd5e1" />
            <rect x="100" y={v} width="26" height="8" rx="4" fill="#94a3b8" />
          </g>
        ))}
        <rect x="14" y="132" width="112" height="3" fill="#e2e8f0" />
        <text x="14" y="166" fontSize="24" fontWeight="700" fill="#12823b">
          ₹ Paid ✓
        </text>
      </OnLeft>
      </Down>
      <Coins cx={352} cy={310} n={7} sign="₹" />
      <Coins cx={420} cy={326} n={4} r={27} sign="₹" />
      <Coins cx={290} cy={338} n={2} r={24} />
      <Tag x={330} y={74} title="Receipt ready" sub="PDF in one click" />
      <Sparkle x={106} y={120} r={15} />
      <Sparkle x={448} y={196} r={10} opacity={0.4} />
    </>
  );
}

function Attendance() {
  const marks = ["#17a34a", "#17a34a", "#17a34a", "#17a34a", "#dc2626", "#17a34a", "#17a34a", "#fd8d05", "#17a34a", "#17a34a", "#17a34a", "#17a34a"];
  return (
    <>
      <Ground cy={290} />
      <Box x={-100} y={-15} w={170} d={30} h={165} tone="white" />
      <OnLeft x={-100} y={15} z={165}>
        <rect width="170" height="38" fill="#2563eb" />
        <text x="16" y="26" fontSize="18" fontWeight="700" fill="#fff">
          TODAY
        </text>
        {marks.map((m, i) => (
          <g key={i} transform={`translate(${16 + (i % 4) * 37},${52 + Math.floor(i / 4) * 36})`}>
            <rect width="28" height="28" rx="7" fill={m} />
            <path d={m === "#dc2626" ? "M9 9l10 10M19 9L9 19" : "M7 15l5 5 9-11"} stroke="#fff" strokeWidth="3.5" fill="none" strokeLinecap="round" />
          </g>
        ))}
      </OnLeft>
      <Box x={60} y={70} w={44} d={44} h={26} tone="green" />
      <Box x={112} y={24} w={40} d={40} h={46} tone="orange" />
      <Tag x={318} y={60} title="Class-wise" sub="who is pending, live" color="#1c4ec0" />
      <Sparkle x={104} y={104} r={15} color="#2563eb" />
      <Sparkle x={420} y={262} r={10} color="#2563eb" opacity={0.4} />
    </>
  );
}

function Timetable() {
  const tones: ToneName[] = ["blue", "green", "orange", "sky", "orange", "blue", "green", "blue", "green", "sky", "blue", "orange"];
  return (
    <>
      <Ground rx={185} cy={285} />
      <Box x={-105} y={-80} w={210} d={160} h={18} tone="white" />
      {tones.map((tone, i) => {
        const col = i % 4;
        const row = Math.floor(i / 4);
        return <Box key={i} x={-95 + col * 50} y={-70 + row * 50} z={18} w={40} d={40} h={14 + ((i * 7) % 4) * 12} tone={tone} />;
      })}
      <g transform="translate(120 112)">
        <circle r="40" fill="#fff" stroke="#2563eb" strokeWidth="7" />
        <path d="M0-22V0l16 10" stroke="#1e3a8a" strokeWidth="6" fill="none" strokeLinecap="round" />
      </g>
      <Tag x={308} y={54} title="No clashes" sub="one teacher, one place" color="#1c4ec0" />
      <Sparkle x={214} y={62} r={11} color="#fd8d05" />
      <Sparkle x={448} y={232} r={10} color="#2563eb" opacity={0.4} />
    </>
  );
}

function Exams() {
  return (
    <>
      <Ground cy={295} />
      <Box x={-20} y={-100} w={24} d={150} h={175} tone="white" />
      <OnRight x={4} y={50} z={175}>
        <text x="18" y="30" fontSize="19" fontWeight="700" fill="#1e3a8a">
          Report card
        </text>
        {[50, 72, 94, 116].map((v, i) => (
          <g key={v}>
            <rect x="18" y={v} width="72" height="9" rx="4" fill="#cbd5e1" />
            <text x="106" y={v + 10} fontSize="14" fontWeight="700" fill="#2563eb">
              {["A1", "A2", "A1", "B1"][i]}
            </text>
          </g>
        ))}
      </OnRight>
      <Box x={10} y={20} w={110} d={84} h={22} tone="blue" />
      <Box x={16} y={26} z={22} w={100} d={76} h={20} tone="orange" />
      <Box x={22} y={32} z={42} w={90} d={66} h={18} tone="green" />
      <g transform="translate(128 196)">
        <path d="M-18 24l-14 50 20-10 12 18 10-50zM18 24l14 50-20-10-12 18-10-50z" fill="#2563eb" />
        <circle r="38" fill="#fd8d05" />
        <circle r="27" fill="#ffe1bd" />
        <text y="10" textAnchor="middle" fontSize="28" fontWeight="700" fill="#d87503">
          1
        </text>
      </g>
      <Tag x={316} y={62} title="Grades + rank" sub="worked out for you" color="#d87503" />
      <Sparkle x={110} y={92} r={15} color="#fd8d05" />
      <Sparkle x={432} y={300} r={10} color="#fd8d05" opacity={0.45} />
    </>
  );
}

function Wheel({ x, y }: { x: number; y: number }) {
  return (
    <OnLeft x={x} y={y} z={20}>
      <circle cy="6" r="20" fill="#1e293b" />
      <circle cy="6" r="8" fill="#e2e8f0" />
    </OnLeft>
  );
}

function Transport() {
  return (
    <>
      <Ground rx={190} cy={290} />
      <Box x={-160} y={-55} w={320} d={120} h={8} tone="white" />
      <OnTop x={-160} y={-55} z={8}>
        {[10, 80, 150, 220, 290].map((u) => (
          <rect key={u} x={u} y="103" width="28" height="6" fill="#fd8d05" />
        ))}
      </OnTop>
      <Box x={-105} y={-35} z={22} w={180} d={70} h={88} tone="orange" />
      <Box x={75} y={-35} z={22} w={34} d={70} h={46} tone="orange" />
      <OnLeft x={-105} y={35} z={110}>
        {[12, 54, 96, 138].map((u) => (
          <rect key={u} x={u} y="14" width="32" height="30" rx="5" fill="#e3eeff" />
        ))}
        <rect x="0" y="58" width="180" height="9" fill="#1e3a8a" />
      </OnLeft>
      <OnRight x={75} y={35} z={110}>
        <rect x="8" y="10" width="54" height="30" rx="5" fill="#e3eeff" />
      </OnRight>
      <Wheel x={-66} y={37} />
      <Wheel x={52} y={37} />
      <g transform="translate(134 78)">
        <path d="M0 64C-20 38-30 24-30 8a30 30 0 1 1 60 0c0 16-10 30-30 56z" fill="#17a34a" />
        <circle cy="7" r="11" fill="#fff" />
      </g>
      <path d="M150 150c40 30 70-20 110-10" stroke="#17a34a" strokeWidth="4" strokeDasharray="3 10" fill="none" strokeLinecap="round" />
      <Tag x={330} y={60} title="● Live" sub="bus on the map" />
      <Sparkle x={440} y={176} r={12} color="#fd8d05" />
    </>
  );
}

function Parent() {
  return (
    <>
      <Ground rx={140} cy={290} />
      <Down by={60}>
      <Box x={-80} y={-12} w={112} d={24} h={224} tone="navy" />
      <OnLeft x={-80} y={12} z={224}>
        <rect x="7" y="9" width="98" height="204" rx="10" fill="#fff" />
        <rect x="14" y="18" width="84" height="30" rx="7" fill="#2563eb" />
        <text x="22" y="38" fontSize="13" fontWeight="700" fill="#fff">
          My child
        </text>
        {[
          ["#17a34a", 58],
          ["#fd8d05", 96],
          ["#699de1", 134],
          ["#1e3a8a", 172],
        ].map(([color, v]) => (
          <g key={v} transform={`translate(14,${v})`}>
            <rect width="84" height="30" rx="7" fill="#f1f5f9" />
            <rect x="6" y="6" width="18" height="18" rx="5" fill={color as string} />
            <rect x="32" y="8" width="42" height="5" rx="2.5" fill="#94a3b8" />
            <rect x="32" y="18" width="28" height="5" rx="2.5" fill="#cbd5e1" />
          </g>
        ))}
      </OnLeft>
      </Down>
      <g className="art-float">
        <path d="M84 120h112a16 16 0 0 1 16 16v34a16 16 0 0 1-16 16h-66l-26 20 4-20H84a16 16 0 0 1-16-16v-34a16 16 0 0 1 16-16z" fill="#17a34a" />
        <text x="140" y="150" textAnchor="middle" fontSize="14" fontWeight="600" fill="#e6f6ec">
          Your code
        </text>
        <text x="140" y="174" textAnchor="middle" fontSize="22" fontWeight="700" fill="#fff" letterSpacing="4">
          ••••••
        </text>
      </g>
      <Tag x={322} y={72} title="No password" sub="code on WhatsApp" />
      <Box x={56} y={66} w={46} d={46} h={30} tone="orange" />
      <Sparkle x={176} y={52} r={12} />
      <Sparkle x={438} y={248} r={10} opacity={0.4} />
    </>
  );
}

function Security() {
  return (
    <>
      <Ground cy={268} />
      <Box x={-70} y={-70} w={140} d={140} h={132} tone="navy" />
      <OnLeft x={-70} y={70} z={132}>
        <rect x="16" y="16" width="108" height="100" rx="10" fill="none" stroke="#8fb6ea" strokeWidth="5" />
        <circle cx="70" cy="66" r="27" fill="#fff" />
        <circle cx="70" cy="66" r="9" fill="#2563eb" />
        <path d="M70 39v12M70 81v12M43 66h12M85 66h12" stroke="#2563eb" strokeWidth="5" />
      </OnLeft>
      <OnRight x={70} y={70} z={132}>
        <rect x="24" y="46" width="12" height="44" rx="6" fill="#8fb6ea" />
      </OnRight>
      <g transform="translate(260 84)">
        <path d="M0-52l48 18v32c0 34-22 52-48 64-26-12-48-30-48-64v-32z" fill="#17a34a" stroke="#fff" strokeWidth="6" />
        <path d="M-20 2l14 14 28-30" stroke="#fff" strokeWidth="9" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <g transform="translate(112 290) rotate(-20)">
        <circle r="24" fill="none" stroke="#fd8d05" strokeWidth="12" />
        <path d="M22 0h62M68 0v18M84 0v14" stroke="#fd8d05" strokeWidth="11" strokeLinecap="round" fill="none" />
      </g>
      <Tag x={336} y={84} title="Your school" sub="sees only its own data" color="#1c4ec0" />
      <Sparkle x={128} y={112} r={15} color="#2563eb" />
      <Sparkle x={422} y={272} r={11} color="#2563eb" opacity={0.4} />
    </>
  );
}

function Admission() {
  return (
    <>
      <Ground rx={175} cy={285} />
      <Down by={40}>
      <Box x={-130} y={-10} w={120} d={18} h={150} tone="white" />
      <OnLeft x={-130} y={8} z={150}>
        <rect width="120" height="26" fill="#17a34a" />
        <text x="10" y="18" fontSize="13" fontWeight="700" fill="#fff">
          students.xlsx
        </text>
        {[36, 56, 76, 96, 116].map((v) => (
          <g key={v}>
            <rect x="10" y={v} width="44" height="12" fill="#e2e8f0" />
            <rect x="58" y={v} width="52" height="12" fill={v === 76 ? "#fecaca" : "#e6f6ec"} />
          </g>
        ))}
      </OnLeft>
      <path d="M232 188h46m-16-14 16 14-16 14" stroke="#fd8d05" strokeWidth="10" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      {[
        [10, -70, "blue"],
        [66, -36, "green"],
        [24, 2, "orange"],
      ].map(([x, y, tone]) => {
        const bx = x as number;
        const by = y as number;
        return (
          <g key={tone as string}>
            <Box x={bx} y={by} w={46} d={46} h={50} tone={tone as ToneName} />
            <circle cx={px(bx + 23, by + 23)} cy={py(bx + 23, by + 23, 76)} r="20" fill="#ffd9b0" stroke="#1e3a8a" strokeWidth="4" />
          </g>
        );
      })}
      </Down>
      <Tag x={318} y={52} title="Excel upload" sub="mistakes shown first" />
      <Sparkle x={130} y={92} r={14} />
      <Sparkle x={438} y={290} r={10} opacity={0.4} />
    </>
  );
}

function Person({ x, y, tone }: { x: number; y: number; tone: ToneName }) {
  const cx = px(x + 26, y + 26);
  const top = py(x + 26, y + 26, 30);
  const t = TONES[tone];
  return (
    <>
      <Box x={x} y={y} w={52} d={52} h={30} tone={tone} />
      <path d={`M${cx - 24} ${top}c0-46 48-46 48 0z`} fill={t.left} />
      <circle cx={cx} cy={top - 52} r="17" fill="#ffd9b0" stroke={t.right} strokeWidth="4" />
    </>
  );
}

function Team() {
  return (
    <>
      <Ground rx={180} cy={285} />
      <Down by={50}>
      <Box x={-105} y={-105} w={140} d={16} h={150} tone="white" />
      <OnLeft x={-105} y={-89} z={150}>
        {[22, 58, 94].map((v, i) => (
          <g key={v}>
            <rect x="14" y={v} width="24" height="24" rx="6" fill={i === 2 ? "#e2e8f0" : "#17a34a"} />
            {i !== 2 && <path d={`M19 ${v + 12}l5 5 9-10`} stroke="#fff" strokeWidth="3.5" fill="none" />}
            <rect x="50" y={v + 8} width="70" height="9" rx="4" fill="#cbd5e1" />
          </g>
        ))}
      </OnLeft>
      <Person x={-100} y={20} tone="blue" />
      <Person x={-6} y={4} tone="orange" />
      <Person x={66} y={-52} tone="green" />
      </Down>
      <Tag x={318} y={58} title="Role-wise" sub="only what they need" color="#1c4ec0" />
      <Sparkle x={102} y={110} r={14} color="#2563eb" />
      <Sparkle x={430} y={280} r={10} color="#2563eb" opacity={0.4} />
    </>
  );
}

function School() {
  return (
    <>
      <Ground rx={185} cy={268} />
      <Box x={-115} y={-70} w={220} d={130} h={10} tone="green" />
      <Box x={-100} y={-55} z={10} w={60} d={100} h={80} tone="white" />
      <Box x={-40} y={-55} z={10} w={70} d={100} h={130} tone="white" />
      <Box x={30} y={-55} z={10} w={60} d={100} h={80} tone="white" />
      <Box x={-46} y={-61} z={140} w={82} d={112} h={14} tone="orange" />
      <Box x={-106} y={-61} z={90} w={66} d={112} h={12} tone="blue" />
      <Box x={30} y={-61} z={90} w={66} d={112} h={12} tone="blue" />
      <OnLeft x={-40} y={45} z={140}>
        <circle cx="35" cy="36" r="19" fill="#e3eeff" stroke="#1e3a8a" strokeWidth="4" />
        <path d="M35 26v10l8 5" stroke="#1e3a8a" strokeWidth="3" fill="none" />
        <rect x="20" y="86" width="30" height="44" rx="4" fill="#1e3a8a" />
      </OnLeft>
      {[-100, 30].map((bx) => (
        <OnLeft key={bx} x={bx} y={45} z={90}>
          {[10, 36].map((u) => (
            <rect key={u} x={u} y="22" width="15" height="24" rx="3" fill="#699de1" />
          ))}
        </OnLeft>
      ))}
      <path d="M255 66V26" stroke="#1e3a8a" strokeWidth="4" />
      <path d="M257 27h34l-8 9 8 9h-34z" fill="#fd8d05" />
      <Sparkle x={116} y={96} r={15} color="#fd8d05" />
      <Sparkle x={412} y={110} r={11} color="#2563eb" />
      <Sparkle x={430} y={300} r={10} color="#2563eb" opacity={0.4} />
    </>
  );
}

function Support() {
  return (
    <>
      <Ground cy={292} />
      <Down by={45}>
      <Box x={-110} y={-14} w={180} d={28} h={120} tone="blue" />
      <OnLeft x={-110} y={14} z={120}>
        <path d="M0 0l90 66 90-66z" fill="#c9dbff" />
        <path d="M0 120l68-70M180 120l-68-70" stroke="#c9dbff" strokeWidth="4" />
      </OnLeft>
      </Down>
      <g className="art-float">
        <path d="M312 72h106a18 18 0 0 1 18 18v42a18 18 0 0 1-18 18h-46l-28 24 5-24h-37a18 18 0 0 1-18-18V90a18 18 0 0 1 18-18z" fill="#17a34a" />
        {[336, 366, 396].map((x) => (
          <circle key={x} cx={x} cy="111" r="8" fill="#fff" />
        ))}
      </g>
      <Box x={70} y={64} w={46} d={46} h={28} tone="orange" />
      <Sparkle x={128} y={96} r={15} color="#2563eb" />
      <Sparkle x={416} y={270} r={11} color="#2563eb" opacity={0.4} />
    </>
  );
}

const ART = {
  gift: { draw: Gift, box: "60 15 430 340", label: "A gift box with coins: free months when a school starts" },
  fees: { draw: Fees, box: "60 25 488 340", label: "A fee receipt with stacks of rupee coins" },
  attendance: { draw: Attendance, box: "60 -30 460 362", label: "A calendar board with attendance marks" },
  timetable: { draw: Timetable, box: "70 30 448 300", label: "Timetable blocks with a clock" },
  exams: { draw: Exams, box: "70 -55 465 392", label: "A report card, books and a first-rank medal" },
  transport: { draw: Transport, box: "70 0 450 335", label: "A school bus on a road with a live location pin" },
  parent: { draw: Parent, box: "55 -20 462 345", label: "A phone showing the parent app with a WhatsApp sign-in code" },
  security: { draw: Security, box: "70 -22 478 340", label: "A locked safe with a shield and key" },
  admission: { draw: Admission, box: "70 10 456 320", label: "A student spreadsheet turning into student records" },
  team: { draw: Team, box: "70 -18 440 345", label: "Staff members with a permission checklist" },
  school: { draw: School, box: "65 -28 395 340", label: "A school building" },
  support: { draw: Support, box: "90 40 370 292", label: "An envelope and a chat bubble" },
} as const;

export type ArtName = keyof typeof ART;

/** `gift` carries its offer as words, so it is given here and not drawn into the picture. */
export function Art({ name, className, tag }: { name: ArtName; className?: string; tag?: { title: string; sub: string } }) {
  const { draw: Draw, label, box } = ART[name];
  return (
    <svg viewBox={box} role="img" aria-label={label} className={className} style={{ fontFamily: "inherit" }}>
      <Draw />
      {tag && <Tag x={326} y={44} title={tag.title} sub={tag.sub} />}
    </svg>
  );
}
