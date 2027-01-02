// Selector de destacamentos de 40k (11ª edición): se suman destacamentos hasta
// MAX_DP puntos de destacamento. Se usa al crear la lista y al editarla.

import { useState } from 'react'
import { WizardHeader } from '../wizard'
import { MAX_DP, detachmentDp, totalDp, type Wh40kDetachment, type Wh40kFaction } from './data'
import { ForceDispositionTags, RuleText } from './ui'

export function DetachmentPicker({
  faction,
  initial,
  title = 'CHOOSE DETACHMENTS',
  confirmLabel = 'CONTINUAR',
  onBack,
  onConfirm,
}: {
  faction: Wh40kFaction
  initial: string[]
  title?: string
  confirmLabel?: string
  onBack: () => void
  onConfirm: (names: string[]) => void
}) {
  const [selected, setSelected] = useState<string[]>(
    initial.filter((n) => faction.detachments.some((d) => d.name === n)),
  )
  const [open, setOpen] = useState<string | null>(null)
  const used = totalDp(faction, selected)

  function toggle(d: Wh40kDetachment) {
    setSelected((cur) => (cur.includes(d.name) ? cur.filter((n) => n !== d.name) : [...cur, d.name]))
  }

  return (
    <>
      <WizardHeader title={title} onBack={onBack} />
      <div className="sticky top-[60px] z-10 px-4 py-2.5 bg-slate-950/90 backdrop-blur-sm flex items-center gap-3 border-b border-slate-800">
        <span className="text-sm font-bold text-white tracking-wider">DETACHMENT POINTS</span>
        <div className="flex gap-1" aria-label={`${used} de ${MAX_DP} DP`}>
          {Array.from({ length: MAX_DP }, (_, i) => (
            <span
              key={i}
              className={`w-5 h-5 rounded-sm ring-1 ring-white/30 ${i < used ? 'bg-amber-300' : 'bg-transparent'}`}
            />
          ))}
        </div>
        <span className="ml-auto font-serif font-bold text-white">
          {used}/{MAX_DP} DP
        </span>
      </div>
      <main className="flex-1 px-4 py-4 space-y-2.5">
        {faction.detachments.map((d) => {
          const isSelected = selected.includes(d.name)
          const fits = isSelected || used + detachmentDp(d) <= MAX_DP
          return (
            <DetachmentCard
              key={d.name}
              detachment={d}
              selected={isSelected}
              disabled={!fits}
              open={open === d.name}
              onToggleOpen={() => setOpen(open === d.name ? null : d.name)}
              onToggleSelect={() => toggle(d)}
            />
          )
        })}
      </main>
      <div className="sticky bottom-0 px-4 pt-3 pb-6 bg-slate-950/90 backdrop-blur-sm border-t border-slate-800">
        <button
          onClick={() => onConfirm(selected)}
          disabled={selected.length === 0}
          className={`w-full py-4 rounded-full font-bold tracking-widest transition ${
            selected.length > 0
              ? 'bg-amber-300 hover:bg-amber-200 text-amber-950 shadow-lg'
              : 'bg-amber-100/70 text-slate-400 cursor-not-allowed'
          }`}
        >
          {confirmLabel}
          {selected.length > 0 && ` (${selected.length})`}
        </button>
      </div>
    </>
  )
}

function DetachmentCard({
  detachment: d,
  selected,
  disabled,
  open,
  onToggleOpen,
  onToggleSelect,
}: {
  detachment: Wh40kDetachment
  selected: boolean
  disabled: boolean
  open: boolean
  onToggleOpen: () => void
  onToggleSelect: () => void
}) {
  return (
    <div
      className={`bg-white text-slate-900 rounded-xl shadow-lg overflow-hidden ${
        selected ? 'ring-4 ring-amber-300' : 'ring-1 ring-black/10'
      } ${disabled ? 'opacity-50' : ''}`}
    >
      <div className="flex items-stretch">
        <button onClick={onToggleOpen} className="flex-1 min-w-0 text-left px-4 py-3 flex items-center gap-3 active:bg-slate-100">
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
          <div className="min-w-0">
            <span className="block font-serif font-bold text-lg leading-tight">{d.name}</span>
            <span className="block mt-1">
              <ForceDispositionTags values={d.forceDisposition} />
            </span>
          </div>
        </button>
        <button
          onClick={onToggleSelect}
          disabled={disabled}
          aria-pressed={selected}
          aria-label={selected ? `Quitar ${d.name}` : `Agregar ${d.name}`}
          className={`shrink-0 w-20 flex flex-col items-center justify-center font-bold border-l border-slate-200 ${
            selected ? 'bg-amber-300 text-amber-950' : 'bg-slate-50 text-slate-900 hover:bg-slate-100'
          } disabled:cursor-not-allowed`}
        >
          <span className="text-lg leading-none">{selected ? '✓' : '+'}</span>
          <span className="text-xs mt-1">{d.dp !== undefined ? `${d.dp}DP` : '—'}</span>
        </button>
      </div>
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
          {d.stratagems.length > 0 && (
            <p className="text-xs text-slate-500">{d.stratagems.length} estratagemas</p>
          )}
        </div>
      )}
    </div>
  )
}
