// Wizard para crear una lista de Warhammer 40k: facción (agrupada por bando, como las
// Grand Alliances de Sigmar) → destacamento → tamaño de partida → nombre.

import { useState } from 'react'
import type { NewListInput } from '../db'
import {
  FactionReviewCard,
  FactionRow,
  SummaryTile,
  WizardHeader,
  WizardShell,
} from '../wizard'
import {
  WH40K_ALLIANCES,
  WH40K_BATTLE_SIZES,
  battleSizeName,
  useWh40kFaction,
  type Wh40kDetachment,
  type Wh40kFactionSummary,
} from './data'
import { RuleText } from './ui'

type Step = 'faction' | 'detachment' | 'points' | 'review'

export function Wizard40k({
  onBack,
  onCreate,
  existingNames,
}: {
  onBack: () => void
  onCreate: (input: NewListInput) => Promise<void>
  existingNames: string[]
}) {
  const [step, setStep] = useState<Step>('faction')
  const [faction, setFaction] = useState<Wh40kFactionSummary | null>(null)
  const [detachment, setDetachment] = useState<string | null>(null)
  const [pointsCap, setPointsCap] = useState(2000)

  return (
    <WizardShell>
      {step === 'faction' && (
        <FactionStep
          onBack={onBack}
          onPick={(f) => {
            setFaction(f)
            setDetachment(null)
            setStep('detachment')
          }}
        />
      )}
      {step === 'detachment' && faction && (
        <DetachmentStep
          slug={faction.slug}
          onBack={() => setStep('faction')}
          onPick={(d) => {
            setDetachment(d)
            setStep('points')
          }}
        />
      )}
      {step === 'points' && (
        <PointsStep
          current={pointsCap}
          onBack={() => setStep('detachment')}
          onPick={(p) => {
            setPointsCap(p)
            setStep('review')
          }}
        />
      )}
      {step === 'review' && faction && detachment && (
        <ReviewStep
          faction={faction}
          detachment={detachment}
          pointsCap={pointsCap}
          existingNames={existingNames}
          onBack={() => setStep('points')}
          onCreate={(name) =>
            onCreate({
              name,
              game: '40k',
              faction: faction.name,
              wh40kFaction: faction.slug,
              detachment,
              pointsCap,
            })
          }
        />
      )}
    </WizardShell>
  )
}

function FactionStep({
  onBack,
  onPick,
}: {
  onBack: () => void
  onPick: (f: Wh40kFactionSummary) => void
}) {
  const [expanded, setExpanded] = useState<string | null>(null)

  return (
    <>
      <WizardHeader title="CHOOSE FACTION" onBack={onBack} />
      <main className="flex-1 px-3 py-3 space-y-2">
        {WH40K_ALLIANCES.length === 0 && (
          <p className="text-center text-slate-300 pt-10 px-4">
            Todavía no hay datos de 40k. Corré <code>npm run fetch-wahapedia</code> y después{' '}
            <code>npm run build-wh40k-data</code>.
          </p>
        )}
        {WH40K_ALLIANCES.map((a) => {
          const open = expanded === a.id
          return (
            <div key={a.id} className="space-y-2">
              <FactionRow
                title={a.name.toUpperCase()}
                colorId={a.id}
                variant={open ? 'expanded' : 'expandable'}
                onClick={() => setExpanded(open ? null : a.id)}
              />
              {open && (
                <div className="space-y-1.5">
                  {a.factions.map((f) => (
                    <FactionRow
                      key={f.slug}
                      title={f.name.toUpperCase()}
                      colorId={f.id}
                      variant="selectable"
                      onClick={() => onPick(f)}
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

function DetachmentStep({
  slug,
  onBack,
  onPick,
}: {
  slug: string
  onBack: () => void
  onPick: (name: string) => void
}) {
  const faction = useWh40kFaction(slug)
  const [open, setOpen] = useState<string | null>(null)

  return (
    <>
      <WizardHeader title="CHOOSE DETACHMENT" onBack={onBack} />
      <main className="flex-1 px-4 py-5 space-y-3">
        {faction === undefined && <p className="text-center text-slate-300 pt-10">Cargando…</p>}
        {faction?.detachments.map((d) => (
          <DetachmentCard
            key={d.name}
            detachment={d}
            open={open === d.name}
            onToggle={() => setOpen(open === d.name ? null : d.name)}
            onPick={() => onPick(d.name)}
          />
        ))}
      </main>
    </>
  )
}

function DetachmentCard({
  detachment: d,
  open,
  onToggle,
  onPick,
}: {
  detachment: Wh40kDetachment
  open: boolean
  onToggle: () => void
  onPick: () => void
}) {
  return (
    <div className="bg-white text-slate-900 rounded-xl shadow-lg ring-1 ring-black/10 overflow-hidden">
      <button onClick={onToggle} className="w-full text-left px-5 py-4 flex items-center gap-3 active:bg-slate-100">
        <svg
          className={`w-4 h-4 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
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
        <span className="font-serif font-bold text-lg leading-tight">{d.name}</span>
      </button>
      {open && (
        <div className="px-5 pb-5 space-y-4 border-t border-slate-200 pt-4">
          {d.rules.map((r) => (
            <div key={r.name}>
              <h4 className="font-bold text-red-900 uppercase text-sm tracking-wide">{r.name}</h4>
              <RuleText text={r.text} className="text-sm text-slate-700 mt-1" />
            </div>
          ))}
          {d.enhancements.length > 0 && (
            <div>
              <h4 className="font-bold text-red-900 uppercase text-sm tracking-wide">Enhancements</h4>
              <ul className="text-sm text-slate-700 mt-1 space-y-0.5">
                {d.enhancements.map((e) => (
                  <li key={e.name} className="flex justify-between gap-3">
                    <span>{e.name}</span>
                    <span className="font-bold shrink-0">{e.cost} pts</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <button
            onClick={onPick}
            className="w-full py-3 rounded-full bg-amber-300 hover:bg-amber-200 text-amber-950 font-bold tracking-widest shadow"
          >
            USAR ESTE DESTACAMENTO
          </button>
        </div>
      )}
    </div>
  )
}

function PointsStep({
  current,
  onBack,
  onPick,
}: {
  current: number
  onBack: () => void
  onPick: (points: number) => void
}) {
  return (
    <>
      <WizardHeader title="CHOOSE POINTS" onBack={onBack} />
      <main className="flex-1 px-4 py-6 space-y-3">
        {WH40K_BATTLE_SIZES.map((b) => (
          <button
            key={b.points}
            onClick={() => onPick(b.points)}
            className={`w-full py-4 bg-white text-slate-900 rounded-xl shadow-lg ring-1 ring-black/10 active:scale-[0.99] hover:bg-slate-50 transition ${
              b.points === current ? 'ring-2 ring-amber-400' : ''
            }`}
          >
            <span className="block font-serif font-bold text-2xl">{b.points.toLocaleString('es-AR')} Points</span>
            <span className="block text-sm text-slate-500 font-medium">{b.name}</span>
          </button>
        ))}
      </main>
    </>
  )
}

function ReviewStep({
  faction,
  detachment,
  pointsCap,
  existingNames,
  onBack,
  onCreate,
}: {
  faction: Wh40kFactionSummary
  detachment: string
  pointsCap: number
  existingNames: string[]
  onBack: () => void
  onCreate: (name: string) => Promise<void>
}) {
  const [name, setName] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const trimmed = name.trim()
  const taken = !!trimmed && existingNames.some((n) => n.trim().toLowerCase() === trimmed.toLowerCase())
  const canSubmit = !!trimmed && !taken && !submitting

  async function submit() {
    if (!canSubmit) return
    setSubmitting(true)
    try {
      await onCreate(trimmed)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <WizardHeader title="NEW ARMY" onBack={onBack} />
      <main className="flex-1 px-4 pt-5 pb-3 space-y-6">
        <section>
          <h2 className="font-serif font-extrabold text-4xl tracking-wide text-white mb-3 uppercase">Name</h2>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && submit()}
            placeholder="Unnamed Army"
            aria-invalid={taken}
            className={`w-full px-4 py-3.5 bg-white text-slate-900 placeholder:text-slate-400 rounded-md outline-none font-medium focus:ring-2 ${
              taken ? 'ring-2 ring-red-500 focus:ring-red-500' : 'focus:ring-amber-400'
            }`}
          />
          {taken && <p className="mt-2 text-sm text-red-300">Ya existe una lista con ese nombre. Elegí otro.</p>}
        </section>
        <section>
          <h2 className="font-serif font-extrabold text-4xl tracking-wide text-white mb-3 uppercase">Army</h2>
          <div className="space-y-2.5">
            <FactionReviewCard faction={faction.name} colorId={faction.id} />
            <SummaryTile label={detachment} />
            <SummaryTile label={`${pointsCap.toLocaleString('es-AR')} Points · ${battleSizeName(pointsCap)}`} />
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
