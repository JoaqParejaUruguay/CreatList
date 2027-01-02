import { useState } from 'react'
import {
  BATTLEPACKS,
  BATTLEPACK_INTRO,
  GRAND_ALLIANCES,
  factionColor,
  findFactionByName,
  type AbilityIcon,
  type AbilityPhaseColor,
  type BattleFormation,
  type Faction,
  type FormationAbility,
} from './data'
import type { GameSystem, NewListInput } from './db'

type Step = 'faction' | 'battlepack' | 'points' | 'formation' | 'review'

export function Wizard({
  onCancel,
  onCreate,
  existingNames,
}: {
  onCancel: () => void
  onCreate: (input: NewListInput) => Promise<void>
  existingNames: string[]
}) {
  const [step, setStep] = useState<Step>('faction')
  const [battlepack, setBattlepack] = useState<string | null>(null)
  const [faction, setFaction] = useState<string | null>(null)
  const [formation, setFormation] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [pointsCap, setPointsCap] = useState(2000)
  const [battleFormation, setBattleFormation] = useState<string | null>(null)

  const factionData = faction ? findFactionByName(faction) : null
  const factionFormations = factionData?.battleFormations ?? []
  const hasFormations = factionFormations.length > 0

  return (
    <WizardShell>
      {step === 'faction' && (
        <FactionStep
          onBack={onCancel}
          onPick={(f, aor) => {
            setFaction(f)
            setFormation(aor ?? null)
            setStep('battlepack')
          }}
        />
      )}
      {step === 'battlepack' && (
        <BattlepackStep
          onBack={() => setStep('faction')}
          onPick={(id) => {
            setBattlepack(id)
            setStep('points')
          }}
        />
      )}
      {step === 'points' && (
        <PointsStep
          initialPointsCap={pointsCap}
          onBack={() => setStep('battlepack')}
          onPick={(p) => {
            setPointsCap(p)
            setStep(hasFormations ? 'formation' : 'review')
          }}
        />
      )}
      {step === 'formation' && (
        <BattleFormationStep
          formations={factionFormations}
          onBack={() => setStep('points')}
          onPick={(bf) => {
            setBattleFormation(bf)
            setStep('review')
          }}
        />
      )}
      {step === 'review' && (
        <ReviewStep
          faction={faction!}
          formation={formation}
          battlepack={battlepack!}
          pointsCap={pointsCap}
          battleFormation={battleFormation}
          initialName={name}
          existingNames={existingNames}
          onBack={() => setStep(hasFormations ? 'formation' : 'points')}
          onCreate={async (n) => {
            setName(n)
            await onCreate({
              name: n,
              battlepack: battlepack!,
              faction: faction!,
              formation: formation ?? undefined,
              battleFormation: battleFormation ?? undefined,
              pointsCap,
            })
          }}
        />
      )}
    </WizardShell>
  )
}

// Primer paso al tocar +: elegir juego. Después sigue el wizard de ese juego.
export function GameStep({
  onBack,
  onPick,
}: {
  onBack: () => void
  onPick: (game: GameSystem) => void
}) {
  return (
    <WizardShell>
      <WizardHeader title="CHOOSE GAME" onBack={onBack} />
      <main className="flex-1 px-4 py-5 space-y-4">
        <GameCard
          title="AGE OF SIGMAR"
          subtitle="4ª edición"
          colorId="order"
          onClick={() => onPick('aos')}
        />
        <GameCard
          title="WARHAMMER 40,000"
          subtitle="10ª edición · powered by Wahapedia"
          colorId="imperium"
          onClick={() => onPick('40k')}
        />
      </main>
    </WizardShell>
  )
}

function GameCard({
  title,
  subtitle,
  colorId,
  onClick,
}: {
  title: string
  subtitle: string
  colorId: string
  onClick: () => void
}) {
  const [h, s, l] = factionColor(colorId)
  const dark = `hsl(${h}, ${Math.max(s - 10, 10)}%, ${Math.max(l - 14, 6)}%)`
  const mid = `hsl(${h}, ${s}%, ${l}%)`
  const hi = `hsl(${h}, ${Math.min(s + 10, 65)}%, ${Math.min(l + 12, 50)}%)`
  return (
    <button
      onClick={onClick}
      className="relative w-full overflow-hidden rounded-xl ring-1 ring-white/5 active:scale-[0.99] transition shadow-lg min-h-[140px]"
      style={{ background: '#0e0e10' }}
    >
      <div
        className="absolute inset-0 opacity-40 pointer-events-none"
        style={{ backgroundImage: GRUNGE_NOISE, backgroundSize: '200px 200px' }}
        aria-hidden
      />
      <div
        className="absolute inset-y-0 right-0 w-[60%]"
        style={{ clipPath: TORN_CLIP, background: `linear-gradient(115deg, ${dark} 0%, ${mid} 65%, ${hi} 100%)` }}
        aria-hidden
      />
      <div className="relative px-5 py-6 flex flex-col justify-center gap-1 text-left min-h-[140px]">
        <h3 className="text-white font-serif font-extrabold text-2xl tracking-wide drop-shadow">{title}</h3>
        <p className="text-sm text-slate-300">{subtitle}</p>
      </div>
    </button>
  )
}

export function WizardShell({ children }: { children: React.ReactNode }) {
  return <div className="relative flex-1 flex flex-col">{children}</div>
}

export function WizardHeader({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <header className="sticky top-0 z-20 bg-gradient-to-b from-red-900 to-red-950 px-2 pt-3 pb-4 shadow-md flex items-center">
      <button
        onClick={onBack}
        className="flex items-center gap-0.5 text-white font-medium pl-2 pr-3 py-1.5 rounded-md hover:bg-white/10"
      >
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M15 18l-6-6 6-6" />
        </svg>
        <span>Back</span>
      </button>
      <h1 className="flex-1 text-center text-lg font-bold tracking-widest text-white pr-20">{title}</h1>
    </header>
  )
}

function BattlepackStep({
  onBack,
  onPick,
}: {
  onBack: () => void
  onPick: (id: string) => void
}) {
  return (
    <>
      <WizardHeader title="CHOOSE BATTLEPACK" onBack={onBack} />
      <main className="flex-1 px-4 py-4 space-y-4">
        <p className="text-[15px] text-slate-200 leading-relaxed">{BATTLEPACK_INTRO}</p>
        <div className="space-y-3">
          {BATTLEPACKS.map((bp) => (
            <button
              key={bp.id}
              onClick={() => onPick(bp.id)}
              className="w-full text-left bg-black/70 ring-1 ring-white/10 rounded-2xl p-4 active:scale-[0.99] hover:bg-black/80 transition"
            >
              <h3 className="font-bold text-white text-lg mb-2">{bp.name}</h3>
              <p className="text-[15px] text-slate-200 leading-relaxed">{bp.description}</p>
            </button>
          ))}
        </div>
      </main>
    </>
  )
}

function FactionStep({
  onBack,
  onPick,
}: {
  onBack: () => void
  onPick: (faction: string, armyOfRenown?: string) => void
}) {
  const [expandedAlliance, setExpandedAlliance] = useState<string | null>(null)
  const [expandedFaction, setExpandedFaction] = useState<string | null>(null)

  function toggleAlliance(id: string) {
    setExpandedAlliance((cur) => (cur === id ? null : id))
    setExpandedFaction(null)
  }
  function toggleFaction(id: string) {
    setExpandedFaction((cur) => (cur === id ? null : id))
  }

  return (
    <>
      <WizardHeader title="CHOOSE FACTION" onBack={onBack} />
      <main className="flex-1 px-3 py-3 space-y-2">
        {GRAND_ALLIANCES.map((ga) => {
          const expanded = expandedAlliance === ga.id
          return (
            <div key={ga.id} className="space-y-2">
              <FactionRow
                title={ga.name.toUpperCase()}
                colorId={ga.id}
                variant={expanded ? 'expanded' : 'expandable'}
                onClick={() => toggleAlliance(ga.id)}
              />
              {expanded && (
                <div className="space-y-1.5">
                  {ga.factions.map((f) => (
                    <FactionEntry
                      key={f.id}
                      faction={f}
                      expanded={expandedFaction === f.id}
                      onToggle={() => toggleFaction(f.id)}
                      onPick={onPick}
                      nested
                    />
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </main>
    </>
  )
}

function FactionEntry({
  faction,
  expanded,
  onToggle,
  onPick,
  nested,
}: {
  faction: Faction
  expanded: boolean
  onToggle: () => void
  onPick: (faction: string, armyOfRenown?: string) => void
  nested?: boolean
}) {
  const hasAor = faction.armiesOfRenown.length > 0

  if (!hasAor) {
    return (
      <FactionRow
        title={faction.name.toUpperCase()}
        colorId={faction.id}
        art={faction.art}
        variant="selectable"
        onClick={() => onPick(faction.name)}
        nested={nested}
      />
    )
  }

  return (
    <>
      <FactionRow
        title={faction.name.toUpperCase()}
        colorId={faction.id}
        art={faction.art}
        variant={expanded ? 'expanded' : 'expandable'}
        onClick={onToggle}
        nested={nested}
      />
      {expanded && (
        <>
          <FactionRow
            title={faction.name.toUpperCase()}
            colorId={faction.id}
            art={faction.art}
            variant="selectable"
            onClick={() => onPick(faction.name)}
            nested={nested}
          />
          {faction.armiesOfRenown.map((aor) => {
            const aorName = typeof aor === 'string' ? aor : aor.name
            return (
              <FactionRow
                key={aorName}
                title={aorName.toUpperCase()}
                colorId={faction.id}
                art={faction.art}
                variant="selectable"
                badge="ARMY OF RENOWN"
                onClick={() => onPick(faction.name, aorName)}
                nested={nested}
              />
            )
          })}
        </>
      )}
    </>
  )
}

const TORN_CLIP =
  'polygon(20% 0, 16% 12%, 22% 24%, 14% 38%, 22% 50%, 14% 64%, 22% 78%, 14% 90%, 20% 100%, 100% 100%, 100% 0)'

const GRUNGE_NOISE =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 200 200'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0.55 0'/></filter><rect width='100%25' height='100%25' filter='url(%23n)'/></svg>\")"

export function FactionRow({
  title,
  colorId,
  art,
  variant,
  badge,
  onClick,
  nested,
}: {
  title: string
  colorId: string
  art?: string
  variant: 'expandable' | 'expanded' | 'selectable'
  badge?: string
  onClick: () => void
  nested?: boolean
}) {
  const [h, s, l] = factionColor(colorId)
  const dark = `hsl(${h}, ${Math.max(s - 10, 10)}%, ${Math.max(l - 14, 6)}%)`
  const mid = `hsl(${h}, ${s}%, ${l}%)`
  const hi = `hsl(${h}, ${Math.min(s + 10, 65)}%, ${Math.min(l + 12, 50)}%)`

  return (
    <button
      onClick={onClick}
      className="relative w-full overflow-hidden rounded-lg ring-1 ring-white/5 active:scale-[0.99] transition shadow-md"
      style={{ background: '#0e0e10' }}
    >
      <div
        className="absolute inset-0 opacity-40 pointer-events-none"
        style={{ backgroundImage: GRUNGE_NOISE, backgroundSize: '200px 200px' }}
        aria-hidden
      />

      <div
        className="absolute inset-y-0 right-0 w-[60%]"
        style={
          art
            ? {
                clipPath: TORN_CLIP,
                backgroundImage: `url('${art}')`,
                backgroundSize: 'cover',
                backgroundPosition: 'center',
              }
            : {
                clipPath: TORN_CLIP,
                background: `linear-gradient(115deg, ${dark} 0%, ${mid} 65%, ${hi} 100%)`,
              }
        }
        aria-hidden
      />
      <div
        className="absolute inset-y-0 right-0 w-[60%] pointer-events-none mix-blend-overlay"
        style={{
          clipPath: TORN_CLIP,
          backgroundImage: GRUNGE_NOISE,
          backgroundSize: '180px 180px',
          opacity: 0.5,
        }}
        aria-hidden
      />
      <div
        className="absolute inset-y-0 right-0 w-[60%] pointer-events-none"
        style={{
          clipPath: TORN_CLIP,
          background:
            'radial-gradient(circle at 65% 50%, rgba(255,255,255,0.10) 0%, rgba(0,0,0,0) 55%), linear-gradient(to right, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0) 35%)',
        }}
        aria-hidden
      />

      <div
        className={`relative ${nested ? 'px-3.5 py-2.5 pr-14 min-h-[54px]' : 'px-4 py-3.5 pr-16 min-h-[64px]'} flex flex-col justify-center gap-1.5 text-left`}
      >
        <h3
          className={`text-white font-bold tracking-wide drop-shadow ${nested ? 'text-[13px]' : 'text-[15px]'}`}
        >
          {title}
        </h3>
        {badge && (
          <span className="self-start text-[9px] font-bold bg-red-700 text-white px-1.5 py-0.5 rounded tracking-wider">
            {badge}
          </span>
        )}
      </div>

      <span
        className={`absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-red-700 text-white flex items-center justify-center shadow-lg ring-1 ring-black/30 ${nested ? 'w-8 h-8' : 'w-10 h-10'}`}
        aria-hidden
      >
        {variant === 'expanded' && (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M18 15l-6-6-6 6" />
          </svg>
        )}
        {variant === 'expandable' && (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M6 9l6 6 6-6" />
          </svg>
        )}
        {variant === 'selectable' && (
          <span className="font-serif italic font-bold text-lg leading-none">i</span>
        )}
      </span>
    </button>
  )
}

function PointsStep({
  initialPointsCap,
  onBack,
  onPick,
}: {
  initialPointsCap: number
  onBack: () => void
  onPick: (pointsCap: number) => void
}) {
  const options = [1000, 2000, 3000]
  return (
    <>
      <WizardHeader title="CHOOSE POINTS" onBack={onBack} />
      <main className="flex-1 px-4 py-6 space-y-3">
        {options.map((p) => (
          <button
            key={p}
            onClick={() => onPick(p)}
            className={`w-full py-5 bg-white text-slate-900 rounded-xl shadow-lg ring-1 ring-black/10 font-serif font-bold text-2xl active:scale-[0.99] hover:bg-slate-50 transition ${
              p === initialPointsCap ? 'ring-2 ring-amber-400' : ''
            }`}
          >
            {p.toLocaleString('es-AR')} Points
          </button>
        ))}
      </main>
    </>
  )
}

function ReviewStep({
  faction,
  formation,
  battlepack,
  pointsCap,
  battleFormation,
  initialName,
  existingNames,
  onBack,
  onCreate,
}: {
  faction: string
  formation: string | null
  battlepack: string
  pointsCap: number
  battleFormation: string | null
  initialName: string
  existingNames: string[]
  onBack: () => void
  onCreate: (name: string) => Promise<void> | void
}) {
  const [name, setName] = useState(initialName)
  const [submitting, setSubmitting] = useState(false)

  const factionData = findFactionByName(faction)
  const battlepackName = BATTLEPACKS.find((b) => b.id === battlepack)?.name ?? battlepack
  const trimmedName = name.trim()
  const lowerName = trimmedName.toLowerCase()
  const nameTaken =
    !!trimmedName &&
    existingNames.some((n) => n.trim().toLowerCase() === lowerName)
  const canSubmit = !!trimmedName && !nameTaken && !submitting

  async function submit() {
    if (!canSubmit) return
    setSubmitting(true)
    try {
      await onCreate(trimmedName)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <WizardHeader title="STORM FORGE" onBack={onBack} />
      <main className="flex-1 px-4 pt-5 pb-3 space-y-6">
        <section>
          <h2 className="font-serif font-extrabold text-4xl tracking-wide text-white mb-3 uppercase">
            Name
          </h2>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Unnamed Army"
            aria-invalid={nameTaken}
            className={`w-full px-4 py-3.5 bg-white text-slate-900 placeholder:text-slate-400 rounded-md outline-none font-medium focus:ring-2 ${
              nameTaken ? 'ring-2 ring-red-500 focus:ring-red-500' : 'focus:ring-amber-400'
            }`}
          />
          {nameTaken && (
            <p className="mt-2 text-sm text-red-300">
              Ya existe una lista con ese nombre. Elegí otro.
            </p>
          )}
        </section>

        <section>
          <h2 className="font-serif font-extrabold text-4xl tracking-wide text-white mb-3 uppercase">
            Army
          </h2>
          <div className="space-y-2.5">
            <FactionReviewCard faction={faction} art={factionData?.art} colorId={factionData?.id ?? ''} />
            {formation && <SummaryTile label={formation} />}
            <SummaryTile label={battlepackName} />
            <SummaryTile label={`${pointsCap.toLocaleString('es-AR')} Points`} />
            {battleFormation && <SummaryTile label={battleFormation} />}
          </div>
        </section>
      </main>

      <div className="px-4 pt-3 pb-6">
        <button
          onClick={submit}
          disabled={!canSubmit}
          className={`w-full py-4 rounded-full font-bold tracking-widest transition ${
            canSubmit
              ? 'bg-amber-300 hover:bg-amber-200 text-amber-950 shadow-lg'
              : 'bg-amber-100/70 text-slate-400 cursor-not-allowed'
          }`}
        >
          {submitting ? 'CREATING...' : 'CREATE ARMY'}
        </button>
      </div>
    </>
  )
}

export function FactionReviewCard({
  faction,
  art,
  colorId,
}: {
  faction: string
  art?: string
  colorId: string
}) {
  const [h, s, l] = factionColor(colorId)
  const dark = `hsl(${h}, ${Math.max(s - 10, 10)}%, ${Math.max(l - 14, 6)}%)`
  const mid = `hsl(${h}, ${s}%, ${l}%)`
  const hi = `hsl(${h}, ${Math.min(s + 10, 65)}%, ${Math.min(l + 12, 50)}%)`

  return (
    <div
      className="relative w-full overflow-hidden rounded-lg ring-1 ring-white/5 shadow-md min-h-[110px]"
      style={{ background: '#0e0e10' }}
    >
      <div
        className="absolute inset-0 opacity-40 pointer-events-none"
        style={{ backgroundImage: GRUNGE_NOISE, backgroundSize: '200px 200px' }}
        aria-hidden
      />
      <div
        className="absolute inset-y-0 right-0 w-[65%]"
        style={
          art
            ? {
                clipPath: TORN_CLIP,
                backgroundImage: `url('${art}')`,
                backgroundSize: 'cover',
                backgroundPosition: 'center',
              }
            : {
                clipPath: TORN_CLIP,
                background: `linear-gradient(115deg, ${dark} 0%, ${mid} 65%, ${hi} 100%)`,
              }
        }
        aria-hidden
      />
      <div
        className="absolute inset-y-0 right-0 w-[65%] pointer-events-none"
        style={{
          clipPath: TORN_CLIP,
          background:
            'linear-gradient(to right, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0) 35%)',
        }}
        aria-hidden
      />
      <div className="relative px-4 py-5 flex items-center min-h-[110px]">
        <h3 className="text-white font-serif font-extrabold text-xl tracking-wide drop-shadow uppercase">
          {faction}
        </h3>
      </div>
    </div>
  )
}

export function SummaryTile({ label }: { label: string }) {
  return (
    <div className="bg-white text-slate-900 rounded-lg px-4 py-3.5 font-bold shadow-md">
      {label}
    </div>
  )
}

function BattleFormationStep({
  formations,
  onBack,
  onPick,
}: {
  formations: BattleFormation[]
  onBack: () => void
  onPick: (name: string) => void
}) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [submitting, setSubmitting] = useState(false)

  function toggle(id: string) {
    setExpanded((cur) => {
      const next = new Set(cur)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function select(name: string) {
    if (submitting) return
    setSubmitting(true)
    onPick(name)
  }

  return (
    <>
      <WizardHeader title="CHOOSE BATTLE FORMATION" onBack={onBack} />
      <main className="flex-1 px-4 py-5 space-y-3">
        {formations.map((f) => {
          const isExpanded = expanded.has(f.id)
          const hasAbilities = (f.abilities?.length ?? 0) > 0
          return (
            <div key={f.id} className="space-y-3">
              <div className="bg-white text-slate-900 rounded-xl shadow-lg ring-1 ring-black/10 overflow-hidden">
                <button
                  onClick={() => {
                    if (hasAbilities) toggle(f.id)
                    else select(f.name)
                  }}
                  className="w-full text-left px-5 py-4 flex items-center gap-3 active:bg-slate-100"
                >
                  <svg
                    className={`w-4 h-4 shrink-0 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden
                  >
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                  <span className="font-serif font-bold text-lg leading-tight">{f.name}</span>
                </button>
              </div>
              {isExpanded && hasAbilities && (
                <div
                  role="button"
                  tabIndex={0}
                  aria-label={`Use ${f.name}`}
                  aria-disabled={submitting}
                  onClick={() => select(f.name)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      select(f.name)
                    }
                  }}
                  className={`space-y-3 ${submitting ? 'opacity-60 pointer-events-none' : 'cursor-pointer active:opacity-90'}`}
                >
                  {f.abilities!.map((a, i) => (
                    <AbilityCard key={i} ability={a} />
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </main>
    </>
  )
}

export const PHASE_BG: Record<AbilityPhaseColor, string> = {
  red: 'bg-red-800',
  purple: 'bg-violet-400',
  blue: 'bg-sky-700',
  green: 'bg-emerald-700',
  amber: 'bg-yellow-700',
  orange: 'bg-orange-600',
  gray: 'bg-neutral-500',
  navy: 'bg-slate-700',
}

function AbilityCard({ ability }: { ability: FormationAbility }) {
  const bg = PHASE_BG[ability.phaseColor]
  return (
    <div className="rounded-xl overflow-hidden ring-1 ring-black/10 shadow-md bg-white text-slate-900">
      <div className={`${bg} text-white px-4 py-3 flex items-start gap-3`}>
        <span className="mt-0.5 shrink-0">
          <PhaseIcon icon={ability.icon} />
        </span>
        <span className="flex-1 font-bold text-[15px] leading-snug">
          {ability.header}
        </span>
        <svg
          className="w-5 h-5 shrink-0 mt-0.5"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <path d="M18 15l-6-6-6 6" />
        </svg>
      </div>
      <div className="px-4 pt-3 pb-4">
        <p className="font-bold text-[15px] mb-3">{ability.abilityName}</p>
        <div className="border-t border-slate-200 -mx-4 mb-3" />
        {ability.locked ? (
          <LockedContent />
        ) : (
          <div className="space-y-3 text-[14px] leading-relaxed">
            {ability.declare && (
              <p>
                <strong>Declare:</strong> {renderInlineMd(ability.declare)}
              </p>
            )}
            {ability.effect && (
              <p>
                <strong>Effect:</strong> {renderInlineMd(ability.effect)}
              </p>
            )}
            {ability.keywordsUsed && ability.keywordsUsed.length > 0 && (
              <div className="pt-1">
                <p className="font-bold mb-2">Keywords Used:</p>
                <div className="flex flex-wrap gap-2">
                  {ability.keywordsUsed.map((k) => (
                    <span
                      key={k}
                      className="px-3 py-1 ring-1 ring-slate-400 rounded-full text-[12px] font-semibold tracking-wider text-slate-800"
                    >
                      {k}
                    </span>
                  ))}
                </div>
              </div>
            )}
            {ability.hasLore && (
              <button
                type="button"
                onClick={(e) => e.stopPropagation()}
                className="w-full mt-1 px-3 py-2.5 ring-1 ring-slate-300 rounded-md flex items-center gap-3 text-slate-800 font-medium hover:bg-slate-50"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
                  <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
                </svg>
                <span className="flex-1 text-left">Lore</span>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function PhaseIcon({ icon }: { icon: AbilityIcon }) {
  if (icon === 'swords') {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <polyline points="14.5 17.5 3 6 3 3 6 3 17.5 14.5" />
        <line x1="13" y1="19" x2="19" y2="13" />
        <line x1="16" y1="16" x2="20" y2="20" />
        <line x1="19" y1="21" x2="21" y2="19" />
        <polyline points="14.5 6.5 18 3 21 3 21 6 17.5 9.5" />
        <line x1="5" y1="14" x2="9" y2="18" />
        <line x1="7" y1="17" x2="4" y2="20" />
        <line x1="3" y1="19" x2="5" y2="21" />
      </svg>
    )
  }
  if (icon === 'flag') {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />
        <line x1="4" y1="22" x2="4" y2="15" />
      </svg>
    )
  }
  if (icon === 'shield') {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      </svg>
    )
  }
  if (icon === 'crown') {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M2 19h20l-2-10-5 4-3-7-3 7-5-4z" />
      </svg>
    )
  }
  if (icon === 'eye') {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z" />
        <circle cx="12" cy="12" r="3" />
      </svg>
    )
  }
  if (icon === 'movement') {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <polygon points="3 11 22 2 13 21 11 13 3 11" />
      </svg>
    )
  }
  return null
}

function LockedContent() {
  return (
    <div className="bg-slate-50 -mx-4 -mb-4 px-4 py-5 rounded-b-xl">
      <div className="flex items-center gap-3 text-slate-500 mb-4">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
          <path d="M7 11V7a5 5 0 0 1 10 0v4" />
        </svg>
        <span className="font-medium text-base">Locked Content</span>
      </div>
      <div className="space-y-2">
        <div className="h-2.5 rounded bg-slate-200 w-full" />
        <div className="h-2.5 rounded bg-slate-200 w-full" />
        <div className="h-2.5 rounded bg-slate-200 w-4/5" />
        <div className="h-2.5 rounded bg-slate-200 w-1/3" />
      </div>
    </div>
  )
}

export function renderInlineMd(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*)/g)
  return parts.map((p, i) => {
    if (p.startsWith('**') && p.endsWith('**')) {
      return <strong key={i}>{p.slice(2, -2)}</strong>
    }
    return <span key={i}>{p}</span>
  })
}
