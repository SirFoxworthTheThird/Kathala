/**
 * Static, theme-aware schematic miniatures shown on empty secondary Story tools
 * screens so a writer can see at a glance what each view becomes once populated,
 * without installing a Library book or leaving their world.
 *
 * Purely decorative (`aria-hidden="true"`, `pointer-events-none`, no interactive
 * elements and no English placeholder words) so they stay language-agnostic,
 * invisible to screen readers, and inert to keyboard/pointer interaction.
 */

export const PREVIEW_KINDS = [
  'calendar',
  'structure',
  'items',
  'relations',
  'family',
  'arc',
  'lore',
  'factions',
  'knowledge',
  'research',
] as const

export type PreviewKind = (typeof PREVIEW_KINDS)[number]

const SURFACE = 'hsl(var(--background))'
const CARD = 'hsl(var(--card))'
const MUTED = 'hsl(var(--muted))'
const BORDER = 'hsl(var(--border))'
const INK = 'hsl(var(--muted-foreground))'
const ACCENT = 'hsl(var(--primary))'

function CalendarMini() {
  const cols = 7
  const rows = 4
  const cellW = 32
  const cellH = 18
  const startX = 28
  const startY = 36
  const sceneCells = new Set(['0-2', '1-4', '2-1', '2-5', '3-3'])
  return (
    <svg viewBox="0 0 280 120" className="h-full w-full" aria-hidden="true">
      {/* Month header bar */}
      <rect x="28" y="14" width="64" height="7" rx="3.5" fill={INK} opacity="0.45" />
      <rect x="216" y="14" width="16" height="7" rx="3.5" fill={MUTED} />
      <rect x="236" y="14" width="16" height="7" rx="3.5" fill={MUTED} />
      {/* Weekday tick bars */}
      {Array.from({ length: cols }, (_, c) => (
        <rect key={`w-${c}`} x={startX + c * cellW + 8} y="27" width="14" height="3" rx="1.5" fill={INK} opacity="0.28" />
      ))}
      {/* Day grid */}
      {Array.from({ length: rows }, (_, r) =>
        Array.from({ length: cols }, (_, c) => {
          const x = startX + c * cellW
          const y = startY + r * cellH
          const active = sceneCells.has(`${r}-${c}`)
          return (
            <g key={`d-${r}-${c}`}>
              <rect
                x={x + 1.5}
                y={y + 1.5}
                width={cellW - 3}
                height={cellH - 3}
                rx="3"
                fill={active ? ACCENT : SURFACE}
                fillOpacity={active ? 0.16 : 0.65}
                stroke={active ? ACCENT : BORDER}
                strokeOpacity={active ? 0.5 : 0.8}
                strokeWidth="1"
              />
              <rect x={x + 5} y={y + 4.5} width="6" height="2.5" rx="1" fill={INK} opacity={active ? 0.6 : 0.25} />
              {active && <rect x={x + 5} y={y + 10} width="18" height="3.5" rx="1.75" fill={ACCENT} opacity="0.72" />}
            </g>
          )
        })
      )}
    </svg>
  )
}

function StructureMini() {
  const acts = [
    { x: 16, w: 68, beats: [1, 2], tone: '#6366f1' },
    { x: 92, w: 108, beats: [1, 2, 3], tone: '#f59e0b' },
    { x: 208, w: 56, beats: [1, 2], tone: '#10b981' },
  ]
  return (
    <svg viewBox="0 0 280 120" className="h-full w-full" aria-hidden="true">
      {/* Pacing / tension curve */}
      <path
        d="M 20 34 C 55 34, 72 22, 108 26 C 145 30, 174 14, 212 16 C 236 17, 248 26, 260 30"
        fill="none"
        stroke={ACCENT}
        strokeWidth="1.75"
        strokeOpacity="0.65"
        strokeLinecap="round"
      />
      {[
        [20, 34], [96, 25], [148, 22], [212, 16], [260, 30],
      ].map(([cx, cy], idx) => (
        <circle key={idx} cx={cx} cy={cy} r="2.75" fill={CARD} stroke={ACCENT} strokeWidth="1.5" />
      ))}
      {/* Act columns & beat cards */}
      {acts.map((act, ai) => (
        <g key={ai}>
          <rect x={act.x} y="42" width={act.w} height="66" rx="5" fill={SURFACE} stroke={BORDER} strokeWidth="1" />
          <rect x={act.x + 6} y="48" width={Math.min(34, act.w - 12)} height="4.5" rx="2" fill={act.tone} opacity="0.65" />
          {act.beats.map((_, bi) => {
            const by = 58 + bi * 15
            return (
              <g key={bi}>
                <rect x={act.x + 6} y={by} width={act.w - 12} height="11" rx="3" fill={CARD} stroke={BORDER} strokeWidth="0.9" />
                <rect x={act.x + 10} y={by + 3.5} width={act.w - 26} height="3.5" rx="1.5" fill={INK} opacity="0.38" />
              </g>
            )
          })}
        </g>
      ))}
    </svg>
  )
}

function ItemsMini() {
  const cards = [
    { x: 18, y: 14, tone: '#f59e0b', held: true },
    { x: 146, y: 14, tone: '#6366f1', held: true },
    { x: 18, y: 64, tone: '#10b981', held: false },
    { x: 146, y: 64, tone: '#ec4899', held: true },
  ]
  return (
    <svg viewBox="0 0 280 120" className="h-full w-full" aria-hidden="true">
      {cards.map((c, i) => (
        <g key={i}>
          <rect x={c.x} y={c.y} width="116" height="42" rx="6" fill={SURFACE} stroke={BORDER} strokeWidth="1" />
          <rect x={c.x + 8} y={c.y + 8} width="18" height="18" rx="4" fill={c.tone} opacity="0.22" stroke={c.tone} strokeOpacity="0.55" strokeWidth="1" />
          <rect x={c.x + 32} y={c.y + 10} width="56" height="5" rx="2.5" fill={INK} opacity="0.55" />
          <rect x={c.x + 32} y={c.y + 19} width="38" height="3.5" rx="1.75" fill={INK} opacity="0.26" />
          {/* Holder / whereabouts pill */}
          <rect x={c.x + 8} y={c.y + 30} width="46" height="6" rx="3" fill={MUTED} />
          <circle cx={c.x + 13} cy={c.y + 33} r="2" fill={c.held ? c.tone : INK} opacity="0.75" />
          <rect x={c.x + 18} y={c.y + 31.75} width="28" height="2.5" rx="1.25" fill={INK} opacity="0.45" />
        </g>
      ))}
    </svg>
  )
}

function RelationsMini() {
  return (
    <svg viewBox="0 0 280 120" className="h-full w-full" aria-hidden="true">
      {/* Edges */}
      <path d="M 68 42 Q 140 16, 212 42" fill="none" stroke="#10b981" strokeWidth="1.6" strokeOpacity="0.65" />
      <path d="M 68 46 Q 112 84, 152 86" fill="none" stroke="#f59e0b" strokeWidth="1.6" strokeOpacity="0.65" strokeDasharray="3.5 2.5" />
      <path d="M 212 46 Q 192 78, 158 86" fill="none" stroke="#6366f1" strokeWidth="1.6" strokeOpacity="0.65" />
      <line x1="68" y1="44" x2="212" y2="44" stroke={BORDER} strokeWidth="1.2" opacity="0.7" />
      {/* Edge label pills */}
      <rect x="122" y="21" width="36" height="10" rx="5" fill={CARD} stroke="#10b981" strokeOpacity="0.5" strokeWidth="0.9" />
      <rect x="129" y="24.5" width="22" height="3" rx="1.5" fill="#10b981" opacity="0.7" />
      <rect x="86" y="68" width="32" height="10" rx="5" fill={CARD} stroke="#f59e0b" strokeOpacity="0.5" strokeWidth="0.9" />
      <rect x="92" y="71.5" width="20" height="3" rx="1.5" fill="#f59e0b" opacity="0.7" />
      <rect x="174" y="66" width="34" height="10" rx="5" fill={CARD} stroke="#6366f1" strokeOpacity="0.5" strokeWidth="0.9" />
      <rect x="181" y="69.5" width="20" height="3" rx="1.5" fill="#6366f1" opacity="0.7" />
      {/* Character nodes */}
      {[
        { x: 40, y: 30, tone: '#6366f1' },
        { x: 184, y: 30, tone: '#10b981' },
        { x: 126, y: 76, tone: '#f59e0b' },
      ].map((n, i) => (
        <g key={i}>
          <rect x={n.x} y={n.y} width="56" height="28" rx="7" fill={SURFACE} stroke={BORDER} strokeWidth="1.1" />
          <circle cx={n.x + 13} cy={n.y + 14} r="6.5" fill={n.tone} opacity="0.24" stroke={n.tone} strokeOpacity="0.7" strokeWidth="1.1" />
          <rect x={n.x + 24} y={n.y + 9} width="24" height="4" rx="2" fill={INK} opacity="0.55" />
          <rect x={n.x + 24} y={n.y + 16} width="16" height="3" rx="1.5" fill={INK} opacity="0.28" />
        </g>
      ))}
    </svg>
  )
}

function FamilyMini() {
  const node = (x: number, y: number, tone: string, w = 54) => (
    <g>
      <rect x={x} y={y} width={w} height="22" rx="5" fill={SURFACE} stroke={BORDER} strokeWidth="1" />
      <circle cx={x + 10} cy={y + 11} r="4.5" fill={tone} opacity="0.28" stroke={tone} strokeOpacity="0.7" strokeWidth="1" />
      <rect x={x + 18} y={y + 7} width={w - 25} height="3.5" rx="1.75" fill={INK} opacity="0.55" />
      <rect x={x + 18} y={y + 13} width={w - 33} height="2.5" rx="1.25" fill={INK} opacity="0.28" />
    </g>
  )
  return (
    <svg viewBox="0 0 280 120" className="h-full w-full" aria-hidden="true">
      {/* Partner connector + orthogonal branches */}
      <line x1="128" y1="25" x2="152" y2="25" stroke={ACCENT} strokeWidth="1.5" strokeOpacity="0.7" />
      <line x1="140" y1="25" x2="140" y2="46" stroke={INK} strokeWidth="1.2" strokeOpacity="0.45" />
      <line x1="78" y1="46" x2="202" y2="46" stroke={INK} strokeWidth="1.2" strokeOpacity="0.45" />
      <line x1="78" y1="46" x2="78" y2="56" stroke={INK} strokeWidth="1.2" strokeOpacity="0.45" />
      <line x1="202" y1="46" x2="202" y2="56" stroke={INK} strokeWidth="1.2" strokeOpacity="0.45" />
      <line x1="78" y1="78" x2="78" y2="90" stroke={INK} strokeWidth="1.2" strokeOpacity="0.45" />
      {/* Generation 1 */}
      {node(74, 14, '#6366f1')}
      {node(152, 14, '#ec4899')}
      {/* Generation 2 */}
      {node(51, 56, '#10b981')}
      {node(175, 56, '#f59e0b')}
      {/* Generation 3 */}
      {node(51, 90, '#6366f1')}
    </svg>
  )
}

function ArcMini() {
  const rows = [
    { tone: '#6366f1', cells: [0.22, 0.22, 0.45, 0.45], changed: [0, 2] },
    { tone: '#10b981', cells: [0.18, 0.36, 0.36, 0.14], changed: [0, 1, 3] },
    { tone: '#f59e0b', cells: [0, 0.25, 0.25, 0.45], changed: [1, 3] },
  ]
  return (
    <svg viewBox="0 0 280 120" className="h-full w-full" aria-hidden="true">
      {/* Chapter column headers */}
      {[0, 1, 2, 3].map((c) => (
        <rect key={c} x={86 + c * 46} y="14" width="38" height="7" rx="3.5" fill={MUTED} />
      ))}
      <line x1="16" y1="26" x2="264" y2="26" stroke={BORDER} strokeWidth="1" />
      {/* Character rows */}
      {rows.map((r, ri) => {
        const y = 33 + ri * 27
        return (
          <g key={ri}>
            <circle cx="24" cy={y + 10} r="5.5" fill={r.tone} opacity="0.28" stroke={r.tone} strokeOpacity="0.7" strokeWidth="1" />
            <rect x="34" y={y + 7.5} width="42" height="5" rx="2.5" fill={INK} opacity="0.5" />
            {r.cells.map((op, ci) => {
              const cx = 86 + ci * 46
              const isChange = r.changed.includes(ci)
              return (
                <g key={ci}>
                  <rect
                    x={cx}
                    y={y}
                    width="38"
                    height="20"
                    rx="4"
                    fill={op > 0 ? r.tone : SURFACE}
                    fillOpacity={op > 0 ? op : 0.6}
                    stroke={isChange ? r.tone : BORDER}
                    strokeOpacity={isChange ? 0.65 : 0.7}
                    strokeWidth="1"
                  />
                  {op > 0 && (
                    <rect x={cx + 6} y={y + 8} width={isChange ? 22 : 16} height="3.5" rx="1.75" fill={INK} opacity={isChange ? 0.6 : 0.3} />
                  )}
                </g>
              )
            })}
          </g>
        )
      })}
    </svg>
  )
}

function LoreMini() {
  return (
    <svg viewBox="0 0 280 120" className="h-full w-full" aria-hidden="true">
      {/* Category sidebar */}
      <rect x="14" y="14" width="60" height="92" rx="5" fill={SURFACE} stroke={BORDER} strokeWidth="1" />
      {[0, 1, 2, 3].map((i) => (
        <rect
          key={i}
          x="21"
          y={23 + i * 16}
          width={i === 0 ? 44 : 36 - (i % 2) * 6}
          height="6"
          rx="3"
          fill={i === 0 ? ACCENT : INK}
          opacity={i === 0 ? 0.55 : 0.25}
        />
      ))}
      {/* Article cards */}
      {[
        { x: 84, y: 14, w: 88, tone: '#6366f1' },
        { x: 180, y: 14, w: 86, tone: '#10b981' },
        { x: 84, y: 64, w: 182, tone: '#f59e0b' },
      ].map((card, i) => (
        <g key={i}>
          <rect x={card.x} y={card.y} width={card.w} height="42" rx="6" fill={SURFACE} stroke={BORDER} strokeWidth="1" />
          <rect x={card.x + 8} y={card.y + 8} width={card.w * 0.55} height="5" rx="2.5" fill={INK} opacity="0.55" />
          <rect x={card.x + 8} y={card.y + 17} width={card.w - 18} height="3" rx="1.5" fill={INK} opacity="0.25" />
          <rect x={card.x + 8} y={card.y + 23} width={card.w * 0.72} height="3" rx="1.5" fill={INK} opacity="0.2" />
          <rect x={card.x + 8} y={card.y + 31} width="26" height="5" rx="2.5" fill={card.tone} opacity="0.3" />
        </g>
      ))}
    </svg>
  )
}

function FactionsMini() {
  const cards = [
    { x: 16, tone: '#6366f1', members: 3 },
    { x: 102, tone: '#f59e0b', members: 2 },
    { x: 188, tone: '#10b981', members: 4 },
  ]
  return (
    <svg viewBox="0 0 280 120" className="h-full w-full" aria-hidden="true">
      {cards.map((c, i) => (
        <g key={i}>
          <rect x={c.x} y="16" width="76" height="88" rx="6" fill={SURFACE} stroke={BORDER} strokeWidth="1" />
          {/* Faction color banner */}
          <rect x={c.x} y="16" width="76" height="5" rx="2.5" fill={c.tone} opacity="0.72" />
          {/* Crest */}
          <path
            d={`M ${c.x + 22} 30 L ${c.x + 31} 33 L ${c.x + 31} 42 C ${c.x + 31} 47 ${c.x + 22} 50 ${c.x + 22} 50 C ${c.x + 22} 50 ${c.x + 13} 47 ${c.x + 13} 42 L ${c.x + 13} 33 Z`}
            fill={c.tone}
            opacity="0.22"
            stroke={c.tone}
            strokeOpacity="0.65"
            strokeWidth="1"
          />
          <rect x={c.x + 10} y="57" width="52" height="5" rx="2.5" fill={INK} opacity="0.55" />
          <rect x={c.x + 10} y="66" width="40" height="3" rx="1.5" fill={INK} opacity="0.25" />
          {/* Member avatar row */}
          {Array.from({ length: c.members }, (_, m) => (
            <circle key={m} cx={c.x + 15 + m * 12} cy="87" r="4.5" fill={c.tone} opacity="0.28" stroke={CARD} strokeWidth="1.2" />
          ))}
        </g>
      ))}
    </svg>
  )
}

function KnowledgeMini() {
  const rows = [
    { y: 16, tone: '#6366f1', knows: [true, true, false, false] },
    { y: 49, tone: '#f59e0b', knows: [true, false, true, false] },
    { y: 82, tone: '#10b981', knows: [true, true, true, false] },
  ]
  return (
    <svg viewBox="0 0 280 120" className="h-full w-full" aria-hidden="true">
      {rows.map((r, i) => (
        <g key={i}>
          <rect x="20" y={r.y} width="240" height="26" rx="6" fill={SURFACE} stroke={BORDER} strokeWidth="1" />
          <circle cx="34" cy={r.y + 13} r="5" fill={r.tone} opacity="0.24" stroke={r.tone} strokeOpacity="0.7" strokeWidth="1" />
          <rect x="46" y={r.y + 7.5} width={96 - i * 12} height="4.5" rx="2.25" fill={INK} opacity="0.55" />
          <rect x="46" y={r.y + 15.5} width="58" height="3" rx="1.5" fill={INK} opacity="0.24" />
          {/* Who knows vs. who doesn't yet */}
          {r.knows.map((known, k) => (
            <circle
              key={k}
              cx={198 + k * 15}
              cy={r.y + 13}
              r="4.5"
              fill={known ? r.tone : CARD}
              fillOpacity={known ? 0.72 : 1}
              stroke={known ? r.tone : BORDER}
              strokeWidth="1.1"
            />
          ))}
        </g>
      ))}
    </svg>
  )
}

function ResearchMini() {
  return (
    <svg viewBox="0 0 280 120" className="h-full w-full" aria-hidden="true">
      {/* Picture clipping card */}
      <rect x="18" y="16" width="244" height="42" rx="6" fill={SURFACE} stroke={BORDER} strokeWidth="1" />
      <rect x="26" y="23" width="38" height="28" rx="4" fill={MUTED} stroke={BORDER} strokeWidth="0.9" />
      <path d="M 28 46 L 38 35 L 46 42 L 53 36 L 62 46 Z" fill={ACCENT} opacity="0.35" />
      <circle cx="36" cy="30" r="2.5" fill={ACCENT} opacity="0.55" />
      <rect x="74" y="25" width="96" height="5" rx="2.5" fill={INK} opacity="0.55" />
      <rect x="74" y="34" width="132" height="3" rx="1.5" fill={INK} opacity="0.24" />
      <rect x="74" y="42" width="36" height="7" rx="3.5" fill="#6366f1" opacity="0.22" />
      <rect x="115" y="42" width="44" height="7" rx="3.5" fill="#10b981" opacity="0.22" />
      {/* Link / note clipping card */}
      <rect x="18" y="66" width="244" height="38" rx="6" fill={SURFACE} stroke={BORDER} strokeWidth="1" />
      <rect x="26" y="74" width="22" height="22" rx="4" fill="#f59e0b" opacity="0.18" stroke="#f59e0b" strokeOpacity="0.5" strokeWidth="1" />
      <rect x="56" y="75" width="112" height="5" rx="2.5" fill={INK} opacity="0.55" />
      <rect x="56" y="84" width="150" height="3" rx="1.5" fill={INK} opacity="0.24" />
      <rect x="56" y="92" width="42" height="6" rx="3" fill="#f59e0b" opacity="0.24" />
    </svg>
  )
}

const PREVIEW_COMPONENTS: Record<PreviewKind, () => React.JSX.Element> = {
  calendar: CalendarMini,
  structure: StructureMini,
  items: ItemsMini,
  relations: RelationsMini,
  family: FamilyMini,
  arc: ArcMini,
  lore: LoreMini,
  factions: FactionsMini,
  knowledge: KnowledgeMini,
  research: ResearchMini,
}

export function ScreenMiniPreview({ kind }: { kind: PreviewKind }) {
  const Graphic = PREVIEW_COMPONENTS[kind]
  return (
    <div
      aria-hidden="true"
      data-empty-preview={kind}
      className="pointer-events-none select-none w-full max-w-[17.5rem] aspect-[7/3] overflow-hidden rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--card))] shadow-sm"
    >
      <Graphic />
    </div>
  )
}
