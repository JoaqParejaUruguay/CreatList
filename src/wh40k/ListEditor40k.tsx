// Editor de una lista de Warhammer 40k: reglas del ejército y de los destacamentos
// (hasta 3 DP), unidades agrupadas por rol, detalle de cada ficha y validaciones
// básicas (puntos, DP, regla de tres, Epic Hero, potenciadores, Warlord).

import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type ArmyList, type ListUnit } from '../db'
import { FactionReviewCard } from '../wizard'
import {
  MAX_DP,
  MAX_ENHANCEMENTS,
  battleSizeName,
  listDetachments,
  totalDp,
  canTakeEnhancement,
  isCharacter,
  maxCopies,
  roleGroup,
  sortRoles,
  useWh40kFaction,
  type Wh40kDetachment,
  type Wh40kFaction,
  type Wh40kUnit,
  type Wh40kWeapon,
} from './data'
import { BackHeader, Collapsible, ForceDispositionTags, RuleCard, RuleText } from './ui'
import { DetachmentPicker } from './DetachmentPicker'

export function ListEditor40k({
  list,
  total,
  onBack,
}: {
  list: ArmyList
  total: number
  onBack: () => void
}) {
  const faction = useWh40kFaction(list.wh40kFaction)
  const units = useLiveQuery(() => db.units.where('listId').equals(list.id).toArray(), [list.id])
  const [picking, setPicking] = useState(false)
  const [detailsFor, setDetailsFor] = useState<number | null>(null)
  const [editingDetachments, setEditingDetachments] = useState(false)

  if (faction === undefined) {
    return (
      <>
        <BackHeader title={list.name} onBack={onBack} />
        <p className="text-center text-slate-300 pt-10">Cargando…</p>
      </>
    )
  }
  if (faction === null) {
    return (
      <>
        <BackHeader title={list.name} onBack={onBack} />
        <p className="text-center text-slate-300 pt-10 px-6">
          No encontré los datos de {list.faction}. Corré <code>npm run fetch-wahapedia -- --faction={list.wh40kFaction}</code>{' '}
          y <code>npm run build-wh40k-data</code>.
        </p>
      </>
    )
  }

  const detachmentNames = listDetachments(list)
  const detachments = detachmentNames
    .map((n) => faction.detachments.find((d) => d.name === n))
    .filter((d): d is Wh40kDetachment => !!d)
  const selectedUnit = units?.find((u) => u.id === detailsFor)

  if (editingDetachments) {
    return (
      <DetachmentPicker
        faction={faction}
        initial={detachmentNames}
        title="DETACHMENTS"
        confirmLabel="GUARDAR"
        onBack={() => setEditingDetachments(false)}
        onConfirm={async (names) => {
          await db.lists.update(list.id, { detachments: names, detachment: undefined })
          setEditingDetachments(false)
        }}
      />
    )
  }

  if (picking) {
    return (
      <UnitPicker
        faction={faction}
        units={units ?? []}
        onBack={() => setPicking(false)}
        onPick={async (u) => {
          const size = u.points[0]
          await db.units.add({
            listId: list.id,
            name: u.name,
            wh40kUnitId: u.id,
            sizeLabel: size?.label,
            points: size?.cost ?? 0,
            qty: 1,
          } as never)
          setPicking(false)
        }}
      />
    )
  }

  if (selectedUnit) {
    const data = faction.units.find((u) => u.id === selectedUnit.wh40kUnitId)
    return (
      <UnitDetails
        unit={selectedUnit}
        data={data}
        detachments={detachments}
        allUnits={units ?? []}
        onBack={() => setDetailsFor(null)}
      />
    )
  }

  async function deleteList() {
    if (!confirm(`¿Borrar "${list.name}"?`)) return
    await db.units.where('listId').equals(list.id).delete()
    await db.lists.delete(list.id)
    onBack()
  }

  return (
    <>
      <BackHeader
        title={list.name}
        backLabel="Lists"
        onBack={onBack}
        right={
          <button
            onClick={deleteList}
            aria-label="Borrar lista"
            className="w-9 h-9 rounded-md text-white/80 hover:text-white hover:bg-white/10 flex items-center justify-center"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" />
            </svg>
          </button>
        }
      />
      <main className="flex-1 px-3 py-3 space-y-3">
        <FactionReviewCard faction={faction.name} colorId={faction.id} />
        <p className="text-xs text-slate-300 px-1">
          {battleSizeName(list.pointsCap)} ({list.pointsCap.toLocaleString('es-AR')} pts) ·{' '}
          {totalDp(faction, detachmentNames)}/{MAX_DP} DP
        </p>

        <Warnings list={list} total={total} units={units ?? []} faction={faction} detachments={detachments} />

        <Collapsible title="Army Rules" subtitle={faction.abilities.map((a) => a.name).join(' · ')}>
          {faction.abilities.map((a) => (
            <RuleCard key={a.name} name={a.name} text={a.text} />
          ))}
        </Collapsible>

        {detachments.map((d) => (
          <DetachmentSection key={d.name} detachment={d} />
        ))}
        <button
          onClick={() => setEditingDetachments(true)}
          className="w-full py-2.5 rounded-xl bg-black/60 ring-1 ring-white/10 text-white text-sm font-bold tracking-widest hover:bg-black/70"
        >
          EDITAR DESTACAMENTOS ({totalDp(faction, detachmentNames)}/{MAX_DP} DP)
        </button>

        <UnitsByRole units={units ?? []} faction={faction} onOpen={setDetailsFor} />

        <button
          onClick={() => setPicking(true)}
          className="w-full py-3.5 rounded-xl border-2 border-dashed border-white/30 text-white font-bold tracking-widest hover:bg-white/5"
        >
          + ADD UNIT
        </button>
        <p className="text-center text-[11px] text-slate-500 pt-2">{faction.source}</p>
      </main>
      <PointsFooter current={total} cap={list.pointsCap} />
    </>
  )
}

function DetachmentSection({ detachment }: { detachment: Wh40kDetachment }) {
  return (
    <Collapsible
      title={detachment.name}
      subtitle={detachment.dp !== undefined ? `${detachment.dp}DP` : undefined}
    >
      <ForceDispositionTags values={detachment.forceDisposition} dark />
      {detachment.rules.map((r) => (
        <RuleCard key={r.name} name={r.name} text={r.text} />
      ))}
      {detachment.enhancements.length > 0 && (
        <>
          <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider pt-2">Enhancements</h4>
          {detachment.enhancements.map((e) => (
            <RuleCard key={e.name} name={e.name} tag={`${e.cost} pts`} text={e.text} />
          ))}
        </>
      )}
      {detachment.stratagems.length > 0 && (
        <>
          <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider pt-2">Stratagems</h4>
          {detachment.stratagems.map((s) => (
            <RuleCard key={s.name} name={s.name} tag={`${s.cp} CP`} text={s.text} />
          ))}
        </>
      )}
    </Collapsible>
  )
}

function UnitsByRole({
  units,
  faction,
  onOpen,
}: {
  units: ListUnit[]
  faction: Wh40kFaction
  onOpen: (id: number) => void
}) {
  const byId = useMemo(() => new Map(faction.units.map((u) => [u.id, u])), [faction])
  const groups = new Map<string, ListUnit[]>()
  for (const u of units) {
    const data = u.wh40kUnitId ? byId.get(u.wh40kUnitId) : undefined
    const role = data ? roleGroup(data) : 'Other'
    groups.set(role, [...(groups.get(role) ?? []), u])
  }
  if (units.length === 0) {
    return <p className="text-center text-slate-400 text-sm py-6">Todavía no agregaste unidades.</p>
  }
  return (
    <div className="space-y-3">
      {sortRoles([...groups.keys()]).map((role) => (
        <section key={role}>
          <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider px-1 mb-1.5">{role}</h3>
          <div className="space-y-1.5">
            {groups.get(role)!.map((u) => (
              <button
                key={u.id}
                onClick={() => onOpen(u.id)}
                className="w-full text-left bg-white text-slate-900 rounded-lg px-3 py-2.5 shadow flex items-center gap-3 active:scale-[0.99] transition"
              >
                <div className="flex-1 min-w-0">
                  <p className="font-bold leading-tight truncate">
                    {u.isGeneral && <span title="Warlord">👑 </span>}
                    {u.name}
                  </p>
                  <p className="text-xs text-slate-500 truncate">
                    {u.sizeLabel}
                    {u.enhancement && ` · ${u.enhancement}`}
                  </p>
                </div>
                <span className="font-serif font-bold shrink-0">{u.points} pts</span>
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}

function Warnings({
  list,
  total,
  units,
  faction,
  detachments,
}: {
  list: ArmyList
  total: number
  units: ListUnit[]
  faction: Wh40kFaction
  detachments: Wh40kDetachment[]
}) {
  const problems: string[] = []
  if (total > list.pointsCap) problems.push(`Te pasaste por ${total - list.pointsCap} puntos.`)
  if (detachments.length === 0) problems.push('Elegí al menos un destacamento.')
  const dp = totalDp(faction, detachments.map((d) => d.name))
  if (dp > MAX_DP) problems.push(`Los destacamentos suman ${dp} DP (máximo ${MAX_DP}).`)
  if (units.length > 0 && !units.some((u) => u.isGeneral)) problems.push('Elegí un Warlord (un personaje).')

  const counts = new Map<string, number>()
  units.forEach((u) => u.wh40kUnitId && counts.set(u.wh40kUnitId, (counts.get(u.wh40kUnitId) ?? 0) + 1))
  for (const [id, n] of counts) {
    const data = faction.units.find((u) => u.id === id)
    if (data && n > maxCopies(data)) problems.push(`${data.name}: máximo ${maxCopies(data)} (tenés ${n}).`)
  }

  const enh = units.map((u) => u.enhancement).filter((e): e is string => !!e)
  if (enh.length > MAX_ENHANCEMENTS) problems.push(`Máximo ${MAX_ENHANCEMENTS} potenciadores (tenés ${enh.length}).`)
  const repeated = enh.filter((e, i) => enh.indexOf(e) !== i)
  for (const e of new Set(repeated)) problems.push(`"${e}" está repetido: cada potenciador va una sola vez.`)
  const available = new Set(detachments.flatMap((d) => d.enhancements.map((e) => e.name)))
  for (const e of new Set(enh))
    if (!available.has(e)) problems.push(`"${e}" no es de ninguno de tus destacamentos.`)
  if (problems.length === 0) return null
  return (
    <div className="bg-amber-400 text-slate-900 rounded-lg px-3 py-2.5 text-sm shadow space-y-0.5">
      {problems.map((p) => (
        <p key={p}>⚠ {p}</p>
      ))}
    </div>
  )
}

function UnitPicker({
  faction,
  units,
  onBack,
  onPick,
}: {
  faction: Wh40kFaction
  units: ListUnit[]
  onBack: () => void
  onPick: (u: Wh40kUnit) => void
}) {
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()
  const counts = new Map<string, number>()
  units.forEach((u) => u.wh40kUnitId && counts.set(u.wh40kUnitId, (counts.get(u.wh40kUnitId) ?? 0) + 1))

  const groups = new Map<string, Wh40kUnit[]>()
  for (const u of faction.units) {
    if (u.points.length === 0) continue
    if (q && !u.name.toLowerCase().includes(q) && !u.keywords.some((k) => k.toLowerCase().includes(q))) continue
    const role = roleGroup(u)
    groups.set(role, [...(groups.get(role) ?? []), u])
  }

  return (
    <>
      <BackHeader title="Add Unit" onBack={onBack} />
      <div className="sticky top-[60px] z-10 px-3 py-2 bg-slate-950/80 backdrop-blur-sm">
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar unidad o keyword…"
          className="w-full px-4 py-2.5 bg-white text-slate-900 rounded-md outline-none focus:ring-2 focus:ring-amber-400"
        />
      </div>
      <main className="flex-1 px-3 py-2 space-y-3">
        {sortRoles([...groups.keys()]).map((role) => (
          <section key={role}>
            <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider px-1 mb-1.5">{role}</h3>
            <div className="space-y-1.5">
              {groups.get(role)!.map((u) => {
                const n = counts.get(u.id) ?? 0
                const full = n >= maxCopies(u)
                return (
                  <button
                    key={u.id}
                    disabled={full}
                    onClick={() => onPick(u)}
                    className="w-full text-left bg-white text-slate-900 rounded-lg px-3 py-2.5 shadow flex items-center gap-3 disabled:opacity-50 active:scale-[0.99] transition"
                  >
                    <div className="flex-1 min-w-0">
                      <p className="font-bold leading-tight">{u.name}</p>
                      <p className="text-xs text-slate-500">{u.points.map((p) => `${p.label}: ${p.cost}`).join(' · ')}</p>
                    </div>
                    {n > 0 && (
                      <span className="text-xs font-bold text-slate-600 shrink-0">
                        {n}/{maxCopies(u)}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          </section>
        ))}
        {groups.size === 0 && <p className="text-center text-slate-400 py-6">Sin resultados.</p>}
      </main>
    </>
  )
}

function UnitDetails({
  unit,
  data,
  detachments,
  allUnits,
  onBack,
}: {
  unit: ListUnit
  data: Wh40kUnit | undefined
  detachments: Wh40kDetachment[]
  allUnits: ListUnit[]
  onBack: () => void
}) {
  const enhancements = detachments.flatMap((d) => d.enhancements.map((e) => ({ ...e, detachment: d.name })))
  const enhancementCost = (name?: string) => enhancements.find((e) => e.name === name)?.cost ?? 0
  const sizeCost = (label?: string) => data?.points.find((p) => p.label === label)?.cost ?? unit.points

  async function setSize(label: string) {
    await db.units.update(unit.id, { sizeLabel: label, points: sizeCost(label) + enhancementCost(unit.enhancement) })
  }
  async function setEnhancement(name: string) {
    await db.units.update(unit.id, {
      enhancement: name || undefined,
      points: sizeCost(unit.sizeLabel) + enhancementCost(name),
    })
  }
  async function makeWarlord() {
    await Promise.all(allUnits.map((u) => db.units.update(u.id, { isGeneral: u.id === unit.id })))
  }
  async function remove() {
    await db.units.delete(unit.id)
    onBack()
  }

  const takenElsewhere = new Set(allUnits.filter((u) => u.id !== unit.id).map((u) => u.enhancement))
  const ranged = data?.weapons.filter((w) => w.type === 'Ranged') ?? []
  const melee = data?.weapons.filter((w) => w.type === 'Melee') ?? []

  return (
    <>
      <BackHeader title={unit.name} backLabel="List" onBack={onBack} />
      <main className="flex-1 px-3 py-3 space-y-3">
        {!data && <p className="text-slate-300">No encontré esta ficha en los datos actuales.</p>}
        {data && (
          <>
            <StatsTable unit={data} />

            {data.points.length > 1 && (
              <Collapsible title="Unit size" subtitle={`${unit.sizeLabel} · ${sizeCost(unit.sizeLabel)} pts`} defaultOpen>
                <div className="space-y-1.5">
                  {data.points.map((p) => (
                    <button
                      key={p.label}
                      onClick={() => setSize(p.label)}
                      className={`w-full flex justify-between px-3 py-2.5 rounded-md font-bold ${
                        p.label === unit.sizeLabel ? 'bg-amber-300 text-amber-950' : 'bg-white text-slate-900'
                      }`}
                    >
                      <span>{p.label}</span>
                      <span>{p.cost} pts</span>
                    </button>
                  ))}
                </div>
              </Collapsible>
            )}

            {canTakeEnhancement(data) && enhancements.length > 0 && (
              <Collapsible title="Enhancement" subtitle={unit.enhancement ?? 'Ninguno'} defaultOpen={!!unit.enhancement}>
                <select
                  value={unit.enhancement ?? ''}
                  onChange={(e) => setEnhancement(e.target.value)}
                  className="w-full px-3 py-2.5 bg-white text-slate-900 rounded-md font-medium"
                >
                  <option value="">Ninguno</option>
                  {detachments.map((d) => (
                    <optgroup key={d.name} label={d.name}>
                      {d.enhancements.map((e) => (
                        <option key={e.name} value={e.name} disabled={takenElsewhere.has(e.name)}>
                          {e.name} (+{e.cost} pts){takenElsewhere.has(e.name) ? ' — ya usado' : ''}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                {unit.enhancement && (
                  <RuleText
                    text={enhancements.find((e) => e.name === unit.enhancement)?.text ?? ''}
                    className="text-sm text-slate-200"
                  />
                )}
              </Collapsible>
            )}

            {isCharacter(data) && (
              <button
                onClick={makeWarlord}
                disabled={unit.isGeneral}
                className="w-full py-3 rounded-xl bg-black/60 ring-1 ring-white/10 text-white font-bold tracking-widest disabled:text-amber-300"
              >
                {unit.isGeneral ? '👑 WARLORD' : 'HACER WARLORD'}
              </button>
            )}

            {ranged.length > 0 && <WeaponsTable title="Ranged weapons" weapons={ranged} />}
            {melee.length > 0 && <WeaponsTable title="Melee weapons" weapons={melee} />}

            <Collapsible title="Abilities" subtitle={data.abilities.map((a) => a.name).join(' · ')} defaultOpen>
              {data.abilities.map((a) => (
                <RuleCard key={a.name} name={a.name} tag={a.type} text={a.text} />
              ))}
            </Collapsible>

            <Collapsible title="Unit composition">
              <RuleText text={[...data.composition, data.loadout].join('\n\n')} className="text-sm text-slate-200" />
              {data.leads.length > 0 && (
                <RuleText text={`Puede liderar: ${data.leads.join(', ')}`} className="text-sm text-slate-200" />
              )}
            </Collapsible>

            <p className="text-xs text-slate-400 px-1">Keywords: {data.keywords.join(', ')}</p>
          </>
        )}
        <button
          onClick={remove}
          className="w-full py-3 rounded-xl bg-red-800 hover:bg-red-700 text-white font-bold tracking-widest"
        >
          QUITAR DE LA LISTA
        </button>
      </main>
    </>
  )
}

function StatsTable({ unit }: { unit: Wh40kUnit }) {
  const cols = ['M', 'T', 'Sv', 'W', 'Ld', 'OC'] as const
  return (
    <div className="bg-white text-slate-900 rounded-lg shadow overflow-hidden">
      {unit.models.map((m) => (
        <div key={m.name} className="px-3 py-2 border-b border-slate-200 last:border-0">
          {unit.models.length > 1 && <p className="text-xs font-bold text-slate-500 mb-1">{m.name}</p>}
          <div className="grid grid-cols-6 text-center">
            {cols.map((c) => (
              <div key={c}>
                <div className="text-[10px] font-bold text-red-900">{c}</div>
                <div className="font-serif font-bold text-lg">{m[c]}</div>
              </div>
            ))}
          </div>
          {m.invSv && <p className="text-xs text-slate-600 mt-1">Invulnerable save: {m.invSv}</p>}
        </div>
      ))}
    </div>
  )
}

function WeaponsTable({ title, weapons }: { title: string; weapons: Wh40kWeapon[] }) {
  return (
    <Collapsible title={title} subtitle={weapons.map((w) => w.name).join(' · ')}>
      <div className="bg-white text-slate-900 rounded-lg shadow overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-100 text-red-900">
            <tr>
              <th className="text-left px-2 py-1.5">Weapon</th>
              <th className="px-1">Rng</th>
              <th className="px-1">A</th>
              <th className="px-1">Skill</th>
              <th className="px-1">S</th>
              <th className="px-1">AP</th>
              <th className="px-1">D</th>
            </tr>
          </thead>
          <tbody>
            {weapons.map((w, i) => (
              <tr key={`${w.name}-${i}`} className="border-t border-slate-200 text-center">
                <td className="text-left px-2 py-1.5">
                  <span className="font-bold">{w.name}</span>
                  {w.keywords && <span className="block text-[10px] text-slate-500 uppercase">{w.keywords}</span>}
                </td>
                <td>{w.range === 'Melee' ? '—' : `${w.range}"`}</td>
                <td>{w.A}</td>
                <td>{/^\d+$/.test(w.skill) ? `${w.skill}+` : w.skill}</td>
                <td>{w.S}</td>
                <td>{w.AP}</td>
                <td>{w.D}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Collapsible>
  )
}

function PointsFooter({ current, cap }: { current: number; cap: number }) {
  const over = current > cap
  return (
    <div className="sticky bottom-0 z-10 px-3 py-3 bg-slate-950/90 backdrop-blur-sm border-t border-slate-800">
      <div
        className={`inline-flex items-center px-4 h-10 rounded-md font-serif font-bold tracking-wide text-white ${
          over ? 'bg-red-700' : 'bg-red-900'
        }`}
      >
        {current.toLocaleString('es-AR')}/{cap.toLocaleString('es-AR')}
        <span className="ml-1 text-xs tracking-wider">POINTS</span>
      </div>
    </div>
  )
}
