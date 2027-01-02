// Piezas de UI compartidas por las pantallas de 40k.

import { useState } from 'react'

// Texto de reglas (ya sin HTML): respeta los saltos de línea.
export function RuleText({ text, className = '' }: { text: string; className?: string }) {
  if (!text) return null
  return <p className={`whitespace-pre-line leading-relaxed ${className}`}>{text}</p>
}

export function Collapsible({
  title,
  subtitle,
  defaultOpen = false,
  children,
}: {
  title: string
  subtitle?: string
  defaultOpen?: boolean
  children: React.ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <section className="bg-black/60 ring-1 ring-white/10 rounded-xl overflow-hidden">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-white/5"
      >
        <div className="flex-1 min-w-0">
          <h3 className="font-serif font-bold text-white tracking-wide uppercase truncate">{title}</h3>
          {subtitle && <p className="text-xs text-slate-400 truncate">{subtitle}</p>}
        </div>
        <svg
          className={`w-4 h-4 shrink-0 text-white transition-transform ${open ? 'rotate-180' : ''}`}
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
      </button>
      {open && <div className="px-4 pb-4 space-y-3">{children}</div>}
    </section>
  )
}

// Una regla con nombre (habilidad, regla de destacamento, potenciador, estratagema).
export function RuleCard({
  name,
  tag,
  text,
}: {
  name: string
  tag?: string
  text: string
}) {
  return (
    <div className="bg-white text-slate-900 rounded-lg p-3 shadow">
      <div className="flex items-start justify-between gap-3">
        <h4 className="font-bold text-red-900 uppercase text-sm tracking-wide">{name}</h4>
        {tag && <span className="text-xs font-bold text-slate-600 shrink-0">{tag}</span>}
      </div>
      <RuleText text={text} className="text-sm text-slate-700 mt-1" />
    </div>
  )
}

export function BackHeader({
  title,
  backLabel = 'Back',
  onBack,
  right,
}: {
  title: string
  backLabel?: string
  onBack: () => void
  right?: React.ReactNode
}) {
  return (
    <header className="sticky top-0 z-20 bg-gradient-to-b from-red-900 to-red-950 px-2 pt-3 pb-3 shadow-md flex items-center gap-1">
      <button
        onClick={onBack}
        className="flex items-center gap-0.5 text-white font-medium pl-1 pr-2 py-1.5 rounded-md hover:bg-white/10 shrink-0"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M15 18l-6-6 6-6" />
        </svg>
        <span className="text-[12px] tracking-wider font-bold uppercase">{backLabel}</span>
      </button>
      <h1 className="flex-1 text-center font-serif font-extrabold text-lg tracking-wider text-white truncate uppercase">
        {title}
      </h1>
      <div className="shrink-0 min-w-[60px] flex justify-end">{right}</div>
    </header>
  )
}

// Force Disposition de un destacamento (11ª edición), como etiquetas.
export function ForceDispositionTags({ values, dark = false }: { values?: string[]; dark?: boolean }) {
  if (!values || values.length === 0) return null
  return (
    <span className="flex flex-wrap gap-1">
      {values.map((v) => (
        <span
          key={v}
          title={`Force Disposition: ${v}`}
          className={`text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded ${
            dark ? 'bg-white/15 text-white' : 'bg-slate-800 text-amber-200'
          }`}
        >
          {v}
        </span>
      ))}
    </span>
  )
}
