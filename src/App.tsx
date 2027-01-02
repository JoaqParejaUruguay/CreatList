import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type ArmyList, type GameSystem, type ListUnit, type NewListInput } from './db'
import { GameStep, Wizard, PHASE_BG, renderInlineMd } from './wizard'
import { Wizard40k } from './wh40k/Wizard40k'
import { ListEditor40k } from './wh40k/ListEditor40k'
import { listDetachments, wh40kFactionId } from './wh40k/data'
import {
  factionColor,
  findFactionByName,
  findHeroById,
  findHeroByName,
  type ArmyOfRenown,
  type Faction,
  type FactionAbility,
  type Hero,
  type HeroAbility,
  type LoreCategory,
  type Weapon,
} from './data'
import {
  BATTLE_TACTICS,
  subtacticForList,
  subtacticTypeForPoints,
  type TacticCard,
} from './battleTactics'
import { eligibleForRegiment, isHeroUnit } from './regiment'
import { UNIVERSAL_MANIFESTATION_LORES, type Manifestation } from './manifestationLores'
import { ProfileView } from './auth/ProfileView'

type Tab = 'reference' | 'forge' | 'profile'

// El Hero líder de un regimiento (el primer Hero ya agregado), o null si esta vacio.
function findRegimentLeader(
  units: ListUnit[],
  regimentNumber: number,
  factionName: string,
): Hero | null {
  const resolve = (u: ListUnit): Hero | undefined =>
    (u.heroId ? findHeroById(u.heroId) : undefined) ?? findHeroByName(u.name, factionName)
  return (
    units
      .filter((u) => (u.regimentNumber ?? 1) === regimentNumber)
      .map(resolve)
      .find((h): h is Hero => !!h && isHeroUnit(h)) ?? null
  )
}

export default function App() {
  const [tab, setTab] = useState<Tab>('forge')
  const [selectedId, setSelectedId] = useState<number | null>(null)
  // null = no se está creando; 'choose' = eligiendo juego; si no, el wizard de ese juego.
  const [creating, setCreating] = useState<null | 'choose' | GameSystem>(null)

  const lists = useLiveQuery(
    () => db.lists.orderBy('createdAt').reverse().toArray(),
    [],
  )
  const allUnits = useLiveQuery(() => db.units.toArray(), [])

  const totalByList = useMemo(() => {
    const m = new Map<number, number>()
    allUnits?.forEach((u) => {
      m.set(u.listId, (m.get(u.listId) ?? 0) + u.points * u.qty)
    })
    return m
  }, [allUnits])

  const selected = lists?.find((l) => l.id === selectedId) ?? null

  async function createList(input: NewListInput) {
    const id = await db.lists.add({ ...input, createdAt: Date.now() } as never)
    setCreating(null)
    setSelectedId(id as number)
  }

  return (
    <div className="relative min-h-screen flex flex-col bg-slate-900 text-slate-100 w-full sm:mx-auto sm:max-w-md shadow-2xl">
      <div
        className="absolute inset-0 pointer-events-none bg-cover bg-center bg-fixed"
        style={{ backgroundImage: "url('/image.png')" }}
        aria-hidden
      />
      <div
        className="absolute inset-0 pointer-events-none bg-gradient-to-b from-black/40 via-black/55 to-black/80"
        aria-hidden
      />
      <div className="relative flex-1 flex flex-col">
      {creating === 'choose' ? (
        <GameStep onBack={() => setCreating(null)} onPick={setCreating} />
      ) : creating === 'aos' ? (
        <Wizard
          onCancel={() => setCreating('choose')}
          existingNames={lists?.map((l) => l.name) ?? []}
          onCreate={createList}
        />
      ) : creating === '40k' ? (
        <Wizard40k
          onBack={() => setCreating('choose')}
          existingNames={lists?.map((l) => l.name) ?? []}
          onCreate={createList}
        />
      ) : (
        <>
          <div className="relative flex-1 flex flex-col">
            {selected?.game === '40k' ? (
              <ListEditor40k
                list={selected}
                total={totalByList.get(selected.id) ?? 0}
                onBack={() => setSelectedId(null)}
              />
            ) : selected ? (
              <ListEditor
                list={selected}
                total={totalByList.get(selected.id) ?? 0}
                onBack={() => setSelectedId(null)}
              />
            ) : (
              <>
                <Header title={tabTitle(tab)} />
                <main className="flex-1 px-4 pt-4 pb-6">
                  {tab === 'forge' && (
                    <ForgeView
                      lists={lists ?? []}
                      totals={totalByList}
                      onSelect={setSelectedId}
                    />
                  )}
                  {tab === 'reference' && <Placeholder text="Próximamente: referencia de unidades" />}
                  {tab === 'profile' && <ProfileView />}
                </main>

                {tab === 'forge' && (
                  <button
                    onClick={() => setCreating('choose')}
                    aria-label="Crear lista"
                    className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-4 z-30 w-14 h-14 rounded-full bg-slate-200 text-slate-900 shadow-xl flex items-center justify-center text-3xl font-light hover:bg-white transition active:scale-95 sm:right-[calc(50%-220px)]"
                  >
                    +
                  </button>
                )}
              </>
            )}
          </div>
          {!selected && <BottomNav active={tab} onChange={setTab} />}
        </>
      )}
      </div>
    </div>
  )
}

function tabTitle(tab: Tab): string {
  if (tab === 'reference') return 'REFERENCE'
  if (tab === 'profile') return 'PROFILE'
  return 'BATTLELISTS'
}

function Header({ title }: { title: string }) {
  return (
    <header className="sticky top-0 z-20 bg-gradient-to-b from-red-900 to-red-950 px-4 pt-3 pb-4 shadow-md">
      <h1 className="text-center text-lg font-bold tracking-widest text-white">{title}</h1>
    </header>
  )
}

function Placeholder({ text }: { text: string }) {
  return (
    <div className="h-full flex items-center justify-center text-slate-500 text-sm">
      {text}
    </div>
  )
}

function ForgeView({
  lists,
  totals,
  onSelect,
}: {
  lists: ArmyList[]
  totals: Map<number, number>
  onSelect: (id: number) => void
}) {
  if (lists.length === 0) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-center text-slate-400 gap-2 pt-20">
        <div className="text-5xl mb-2">⚔️</div>
        <p className="font-medium">Todavía no tenés listas</p>
        <p className="text-xs text-slate-500">Tocá el botón + para crear la primera</p>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {lists.map((l) => (
        <ListCard
          key={l.id}
          list={l}
          total={totals.get(l.id) ?? 0}
          onClick={() => onSelect(l.id)}
        />
      ))}
    </div>
  )
}

function ListCard({
  list,
  total,
  onClick,
}: {
  list: ArmyList
  total: number
  onClick: () => void
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const over = total > list.pointsCap
  const factionData = findFactionByName(list.faction)
  const art = factionData?.art
  const is40k = list.game === '40k'
  const [h, s, l] = factionColor(factionData?.id ?? (is40k ? wh40kFactionId(list.wh40kFaction) : ''))
  const initials = (list.faction || '?').slice(0, 2).toUpperCase()

  async function onDelete() {
    setMenuOpen(false)
    if (!confirm(`¿Borrar "${list.name}"?`)) return
    await db.units.where('listId').equals(list.id).delete()
    await db.lists.delete(list.id)
  }

  async function onDuplicate() {
    setMenuOpen(false)
    const { id: _id, ...rest } = list
    const newId = await db.lists.add({
      ...rest,
      name: `${list.name} (copia)`,
      createdAt: Date.now(),
    } as never)
    const units = await db.units.where('listId').equals(list.id).toArray()
    if (units.length > 0) {
      await db.units.bulkAdd(
        units.map(({ id: _u, ...u }) => ({ ...u, listId: newId as number })) as never,
      )
    }
  }

  function onEdit() {
    setMenuOpen(false)
    onClick()
  }

  function onExport() {
    setMenuOpen(false)
    alert('Export — próximamente')
  }

  function handleKey(e: React.KeyboardEvent) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onClick()
    }
  }

  return (
    <div className="relative">
      <div
        role="button"
        tabIndex={0}
        onClick={onClick}
        onKeyDown={handleKey}
        aria-label={`Abrir ${list.name}`}
        className="relative w-full text-left rounded-2xl overflow-hidden bg-slate-950 shadow-lg ring-1 ring-white/5 active:scale-[0.99] transition cursor-pointer"
      >
        <div
          className="absolute inset-y-0 right-0 w-1/2 opacity-90"
          style={
            art
              ? {
                  backgroundImage: `url('${art}')`,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                }
              : {
                  background: `radial-gradient(circle at 70% 50%, hsl(${h}, ${Math.min(s + 10, 65)}%, ${Math.min(l + 15, 45)}%) 0%, hsl(${h}, ${s}%, ${l}%) 50%, #020617 100%)`,
                }
          }
          aria-hidden
        />
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'linear-gradient(to right, rgba(2,6,23,0.95) 0%, rgba(2,6,23,0.75) 45%, rgba(2,6,23,0) 70%)',
          }}
          aria-hidden
        />
        {!art && (
          <div
            className="absolute right-6 top-1/2 -translate-y-1/2 text-5xl font-black text-white/15 tracking-tighter select-none"
            aria-hidden
          >
            {initials}
          </div>
        )}

        <div className="relative p-4 pr-14 min-h-[120px] flex flex-col justify-between">
          <div>
            <h2 className="text-xl font-bold text-white tracking-wide">{list.name}</h2>
            <p className="text-sm text-slate-300 leading-tight mt-0.5">{list.faction}</p>
            {is40k && listDetachments(list).length > 0 && (
              <p className="text-sm text-slate-300 leading-tight">{listDetachments(list).join(' + ')}</p>
            )}
            {list.formation && (
              <p className="text-sm text-slate-300 leading-tight">{list.formation}</p>
            )}
          </div>
          <div className="mt-3 flex items-center gap-2">
            <span className="inline-flex items-baseline gap-1 px-3 py-1 rounded-md bg-slate-100 text-slate-900">
              <strong className="text-base">{list.pointsCap}</strong>
              <span className="text-xs text-slate-600">points</span>
            </span>
            <span className="text-[10px] font-bold tracking-wider px-2 py-1 rounded bg-red-800 text-white">
              {is40k ? '40K' : 'AOS'}
            </span>
          </div>
        </div>

        {over && (
          <div className="absolute top-3 right-12 w-7 h-7 rounded-md bg-amber-400 text-slate-900 flex items-center justify-center text-sm font-black shadow">
            !
          </div>
        )}
        <button
          onClick={(e) => {
            e.stopPropagation()
            setMenuOpen((v) => !v)
          }}
          aria-label="Más opciones"
          aria-expanded={menuOpen}
          className="absolute top-3 right-3 w-8 h-8 rounded-full bg-black/50 backdrop-blur-sm text-white hover:bg-black/70 flex items-center justify-center shadow-md"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            <circle cx="12" cy="5" r="2" />
            <circle cx="12" cy="12" r="2" />
            <circle cx="12" cy="19" r="2" />
          </svg>
        </button>
      </div>

      {menuOpen && (
        <>
          <div
            className="fixed inset-0 z-30"
            onClick={() => setMenuOpen(false)}
            aria-hidden
          />
          <div className="absolute top-12 right-3 z-40 bg-white rounded-2xl shadow-xl ring-1 ring-black/10 min-w-[240px] overflow-hidden divide-y divide-slate-200">
            <ListCardMenuItem label="Edit" onClick={onEdit} />
            <ListCardMenuItem label="Duplicate" locked onClick={onDuplicate} />
            <ListCardMenuItem label="Export" onClick={onExport} />
            <ListCardMenuItem label="Delete" onClick={onDelete} />
          </div>
        </>
      )}
    </div>
  )
}

function ListCardMenuItem({
  label,
  locked,
  onClick,
}: {
  label: string
  locked?: boolean
  onClick: () => void
}) {
  return (
    <button
      onClick={onClick}
      className="w-full px-5 py-3.5 text-left text-slate-900 hover:bg-slate-100 flex items-center justify-between transition"
    >
      <span className="text-base font-medium">{label}</span>
      {locked && (
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
          <path d="M7 11V7a5 5 0 0 1 10 0v4" />
        </svg>
      )}
    </button>
  )
}

function ListEditor({
  list,
  total,
  onBack,
}: {
  list: ArmyList
  total: number
  onBack: () => void
}) {
  const units = useLiveQuery(
    () => db.units.where('listId').equals(list.id).toArray(),
    [list.id],
  )
  const [adding, setAdding] = useState<number | null>(null)
  const [unitMenuFor, setUnitMenuFor] = useState<number | null>(null)
  const [unitDetails, setUnitDetails] = useState<{ hero: Hero; unit: ListUnit } | null>(null)
  const [regimentsOpen, setRegimentsOpen] = useState(true)
  const [battleTraitsOpen, setBattleTraitsOpen] = useState(false)
  const [aorOpen, setAorOpen] = useState(false)
  const [auxOpen, setAuxOpen] = useState(false)
  const [loreSelectorOpen, setLoreSelectorOpen] = useState(false)
  const [tacticsPageOpen, setTacticsPageOpen] = useState(false)
  const [terrainPageOpen, setTerrainPageOpen] = useState(false)
  const over = total > list.pointsCap
  const factionData = findFactionByName(list.faction)
  const art = factionData?.art
  const regimentCount = list.regimentCount ?? 1
  const regimentNumbers = Array.from({ length: regimentCount }, (_, i) => i + 1)

  async function deleteList() {
    if (!confirm(`¿Borrar "${list.name}"?`)) return
    await db.units.where('listId').equals(list.id).delete()
    await db.lists.delete(list.id)
    onBack()
  }

  async function removeUnit(id: number) {
    await db.units.delete(id)
  }

  // El faction terrain se guarda como una unit más (así suma al total de puntos
  // automáticamente) pero con regimentNumber 0, que ningún regimiento usa (van de
  // 1..N), para que no aparezca dentro de un regimiento.
  async function addTerrain(terrain: Hero) {
    await db.units.add({
      listId: list.id,
      heroId: terrain.id,
      name: terrain.name,
      points: terrain.points ?? 0,
      qty: 1,
      regimentNumber: 0,
    } as never)
  }

  // Las manifestation lores seleccionadas se guardan igual que el terrain: como una
  // unit con regimentNumber 0, con heroId "manifestation:<nombre>" para distinguirlas.
  // Así sus puntos (las universales cuestan) suman al total automáticamente.
  async function addLore(name: string, points: number) {
    await db.units.add({
      listId: list.id,
      heroId: `manifestation:${name}`,
      name,
      points,
      qty: 1,
      regimentNumber: 0,
    } as never)
  }

  // Reforzar duplica modelos y puntos. Guardamos los puntos ya duplicados para que
  // los totales existentes (que suman u.points * u.qty) lo reflejen automaticamente.
  async function toggleReinforced(unit: ListUnit) {
    const reinforced = !unit.reinforced
    const points = reinforced ? unit.points * 2 : Math.round(unit.points / 2)
    await db.units.update(unit.id, { reinforced, points })
  }

  // Solo se puede tener un artefacto y un heroic trait por unidad: guardamos el
  // name elegido (o lo limpiamos al deseleccionar). La UI bloquea el resto.
  async function setEnhancement(
    unit: ListUnit,
    field: 'artefact' | 'heroicTrait',
    value: string | undefined,
  ) {
    await db.units.update(unit.id, { [field]: value })
  }

  async function setGeneral(unitId: number) {
    const all = await db.units.where('listId').equals(list.id).toArray()
    await Promise.all(
      all.map((u) => db.units.update(u.id, { isGeneral: u.id === unitId })),
    )
  }

  async function addRegiment() {
    await db.lists.update(list.id, { regimentCount: regimentCount + 1 })
  }

  return (
    <>
      <EditorHeader title={list.name} onBack={onBack} onMenu={deleteList} />

      <main className="flex-1">
        <HeroBanner art={art} faction={list.faction} />

        <TanSection
          title="REGIMENTS"
          expanded={regimentsOpen}
          onToggle={() => setRegimentsOpen((v) => !v)}
          action="add"
          onAction={addRegiment}
        >
          {regimentNumbers.map((num) => (
            <RegimentBlock
              key={num}
              number={num}
              allUnits={units ?? []}
              factionName={list.faction}
              factionArt={art}
              unitMenuFor={unitMenuFor}
              onSetGeneral={setGeneral}
              onRemoveUnit={removeUnit}
              onAddUnit={() => setAdding(num)}
              onShowUnitDetails={setUnitDetails}
              onSetUnitMenu={setUnitMenuFor}
            />
          ))}
        </TanSection>

        <TanSection
          title="BATTLE TRAITS"
          expanded={battleTraitsOpen}
          onToggle={() => setBattleTraitsOpen((v) => !v)}
          action="gear"
        >
          {factionData?.battleTraits && factionData.battleTraits.length > 0 ? (
            <FactionAbilitiesBody abilities={factionData.battleTraits} />
          ) : (
            <StubBody>Sin battle traits para esta facción</StubBody>
          )}
        </TanSection>

        <TanSection
          title="REGIMENTS OF RENOWN"
          expanded={aorOpen}
          onToggle={() => setAorOpen((v) => !v)}
          action="add"
        >
          <ArmiesOfRenownBody armies={normalizeArmiesOfRenown(factionData?.armiesOfRenown)} />
        </TanSection>

        <TanSection
          title="AUXILIARY UNITS"
          expanded={auxOpen}
          onToggle={() => setAuxOpen((v) => !v)}
          action="add"
        >
          <StubBody>Próximamente</StubBody>
        </TanSection>

        <TanSection
          title="LORES"
          disableToggle
          action="gear"
          onAction={() => setLoreSelectorOpen(true)}
        >
          <LoresBody faction={factionData} />
        </TanSection>

        <TanSection
          title="BATTLE TACTICS"
          disableToggle
          action="gear"
          onAction={() => setTacticsPageOpen(true)}
        >
          <BattleTacticsBody list={list} />
        </TanSection>

        <TanSection
          title="FACTION TERRAIN"
          disableToggle
          action="gear"
          onAction={() => setTerrainPageOpen(true)}
        >
          <FactionTerrainBody
            faction={factionData}
            units={units ?? []}
            onAdd={addTerrain}
            onRemove={removeUnit}
          />
        </TanSection>
      </main>

      <PointsBar current={total} cap={list.pointsCap} over={over} />

      {unitDetails && (
        <HeroDetailsView
          hero={unitDetails.hero}
          listUnit={(units ?? []).find((u) => u.id === unitDetails.unit.id) ?? unitDetails.unit}
          onToggleReinforced={toggleReinforced}
          artefactsOfPower={factionData?.artefactsOfPower}
          heroicTraits={factionData?.heroicTraits}
          onSelectEnhancement={setEnhancement}
          onClose={() => setUnitDetails(null)}
        />
      )}

      {adding !== null && (
        factionData?.heroes && factionData.heroes.length > 0 ? (
          (() => {
            const leader = findRegimentLeader(units ?? [], adding, factionData.name)
            return (
          <HeroPicker
            heroes={eligibleForRegiment(factionData.heroes, leader)}
            title={leader ? 'Choose Unit' : 'Choose Hero'}
            factionName={factionData.name}
            factionArt={art}
            onClose={() => setAdding(null)}
            onPick={async (hero) => {
              await db.units.add({
                listId: list.id,
                heroId: hero.id,
                name: hero.name,
                points: hero.points ?? 0,
                qty: 1,
                regimentNumber: adding,
              } as never)
              setAdding(null)
            }}
          />
            )
          })()
        ) : (
          <AddUnitModal
            listId={list.id}
            regimentNumber={adding}
            onClose={() => setAdding(null)}
          />
        )
      )}

      {loreSelectorOpen && (
        <LoresPage
          faction={factionData}
          units={units ?? []}
          onAdd={addLore}
          onRemove={removeUnit}
          onClose={() => setLoreSelectorOpen(false)}
        />
      )}

      {tacticsPageOpen && (
        <FullScreenSection title="Battle Tactics" onClose={() => setTacticsPageOpen(false)}>
          <BattleTacticsBody list={list} />
        </FullScreenSection>
      )}

      {terrainPageOpen && (
        <FullScreenSection title="Faction Terrain" onClose={() => setTerrainPageOpen(false)}>
          <FactionTerrainBody
            faction={factionData}
            units={units ?? []}
            onAdd={addTerrain}
            onRemove={removeUnit}
          />
        </FullScreenSection>
      )}
    </>
  )
}

function HeroPicker({
  heroes,
  factionName,
  factionArt,
  title = 'Choose Hero',
  onClose,
  onPick,
}: {
  heroes: Hero[]
  factionName: string
  factionArt?: string
  title?: string
  onClose: () => void
  onPick: (hero: Hero) => Promise<void> | void
}) {
  const [submitting, setSubmitting] = useState(false)
  const [details, setDetails] = useState<Hero | null>(null)
  const [query, setQuery] = useState('')
  const pickerFaction = findFactionByName(factionName)
  const factionKw = factionName.toLowerCase()
  const inFaction = heroes.filter((h) => {
    if (!h.keywords || h.keywords.length === 0) return true
    return h.keywords.some((k) => k.toLowerCase() === factionKw)
  })
  const sorted = [...inFaction].sort((a, b) => a.name.localeCompare(b.name))
  const q = query.trim().toLowerCase()
  const filtered = q ? sorted.filter((h) => h.name.toLowerCase().includes(q)) : sorted

  async function pick(hero: Hero) {
    if (submitting) return
    setSubmitting(true)
    try {
      await onPick(hero)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-30 flex flex-col bg-slate-900">
      <header className="bg-gradient-to-b from-red-900 to-red-950 px-2 pt-3 pb-3 shadow-md flex items-center">
        <button
          onClick={onClose}
          className="flex items-center gap-0.5 text-white font-medium pl-2 pr-3 py-1.5 rounded-md hover:bg-white/10"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M15 18l-6-6 6-6" />
          </svg>
          <span className="text-[12px] tracking-wider font-bold">Back</span>
        </button>
        <h1 className="flex-1 text-center font-serif font-extrabold text-lg tracking-widest text-white pr-16 uppercase">
          {title}
        </h1>
      </header>
      <div className="bg-slate-100 px-3 py-2 border-b border-slate-300 sticky top-0 z-10">
        <div className="relative">
          <svg
            width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
            aria-hidden
          >
            <circle cx="11" cy="11" r="7" />
            <path d="M21 21l-4.3-4.3" />
          </svg>
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar unidad…"
            className="w-full pl-8 pr-8 py-2 rounded-md bg-white text-slate-900 text-sm ring-1 ring-slate-300 focus:outline-none focus:ring-2 focus:ring-red-700 placeholder:text-slate-400"
          />
          {query && (
            <button
              onClick={() => setQuery('')}
              aria-label="Limpiar"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full text-slate-500 hover:bg-slate-200 flex items-center justify-center"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M18 6L6 18" />
                <path d="M6 6l12 12" />
              </svg>
            </button>
          )}
        </div>
      </div>
      <main className="flex-1 min-h-0 overflow-y-auto bg-slate-100">
        {filtered.length === 0 ? (
          <div className="px-4 py-10 text-center text-sm text-slate-500 italic">
            Sin resultados para “{query}”
          </div>
        ) : (
        <ul className="divide-y divide-slate-300">
          {filtered.map((hero) => (
            <li key={hero.id} className="bg-slate-200 hover:bg-white transition">
              <div className="flex items-center">
                <button
                  onClick={() => pick(hero)}
                  disabled={submitting}
                  className="flex-1 flex items-center gap-3 px-3 py-2 text-left disabled:opacity-60"
                >
                  <HeroThumb name={hero.name} art={hero.art} fallbackArt={factionArt} />
                  <span className="flex-1 min-w-0">
                    <span className="block font-bold text-sm text-slate-900">
                      {hero.unitSize ?? 1} {hero.name}
                    </span>
                    {hero.legends && (
                      <span className="inline-block mt-0.5 px-1.5 py-0.5 bg-amber-200 text-amber-900 text-[10px] font-bold tracking-wider rounded uppercase">
                        Legends
                      </span>
                    )}
                  </span>
                  <span className="text-slate-600 text-sm font-medium">{hero.points ?? '—'} pts</span>
                </button>
                <button
                  onClick={() => setDetails(hero)}
                  aria-label="Info"
                  className="w-7 h-7 mr-3 rounded-full ring-1 ring-slate-400 flex items-center justify-center text-slate-600 hover:bg-white"
                >
                  <span className="font-serif italic font-bold text-sm leading-none">i</span>
                </button>
              </div>
            </li>
          ))}
        </ul>
        )}
      </main>
      {details && (
        <HeroDetailsView
          hero={details}
          artefactsOfPower={pickerFaction?.artefactsOfPower}
          heroicTraits={pickerFaction?.heroicTraits}
          onClose={() => setDetails(null)}
        />
      )}
    </div>
  )
}

// En AoS 4e solo los HÉROES pueden llevar enhancements (Artefacts of Power /
// Heroic Traits), y los héroes UNIQUE (personajes con nombre) tampoco. Las
// unidades no-héroe (aunque sean Wizards, como Stormcoven) no llevan ninguno.
function canTakeEnhancements(hero: Hero): boolean {
  const kws = (hero.keywords ?? []).map((k) => k.toLowerCase())
  return kws.includes('hero') && !kws.includes('unique')
}

function HeroDetailsView({
  hero,
  listUnit,
  onToggleReinforced,
  artefactsOfPower,
  heroicTraits,
  onSelectEnhancement,
  onClose,
}: {
  hero: Hero
  listUnit?: ListUnit
  onToggleReinforced?: (unit: ListUnit) => Promise<void> | void
  artefactsOfPower?: LoreCategory[]
  heroicTraits?: LoreCategory[]
  onSelectEnhancement?: (
    unit: ListUnit,
    field: 'artefact' | 'heroicTrait',
    value: string | undefined,
  ) => Promise<void> | void
  onClose: () => void
}) {
  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-white">
      <header className="bg-gradient-to-b from-red-900 to-red-950 px-2 pt-3 pb-3 shadow-md flex items-center">
        <button
          onClick={onClose}
          aria-label="Back"
          className="w-9 h-9 rounded-md text-white hover:bg-white/10 flex items-center justify-center"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M15 18l-6-6 6-6" />
          </svg>
        </button>
        <h1 className="flex-1 text-center font-bold text-white text-[15px] truncate px-2">
          {hero.name}
        </h1>
        <button
          aria-label="Buscar"
          className="w-9 h-9 rounded-md text-white hover:bg-white/10 flex items-center justify-center"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <circle cx="11" cy="11" r="7" />
            <path d="M21 21l-4.3-4.3" />
          </svg>
        </button>
      </header>

      <main className="flex-1 min-h-0 overflow-y-auto bg-white text-slate-900">
        {hero.art ? (
          <div
            className="w-full h-72 bg-cover bg-center bg-slate-200"
            style={{ backgroundImage: `url('${hero.art}')` }}
            aria-label={hero.name}
          />
        ) : (
          <div className="w-full h-48 bg-slate-200 flex items-center justify-center text-slate-400 text-sm italic">
            Sin arte
          </div>
        )}

        <div className="bg-slate-100 px-2 py-4 flex justify-around items-start">
          <StatCircle value={hero.move} label="Move" />
          <StatCircle value={hero.health} label="Health" />
          <StatCircle value={hero.control} label="Control" />
          <StatCircle value={hero.save} label="Save" />
        </div>

        <WeaponSection title="Range Weapons" weapons={hero.rangeWeapons ?? []} hasRng />
        <WeaponSection title="Melee Weapons" weapons={hero.meleeWeapons ?? []} />

        <div className="px-3 pt-4 pb-2">
          <h2 className="font-bold text-slate-900 mb-3 text-[15px]">Abilities</h2>
          {hero.abilities && hero.abilities.length > 0 ? (
            <div className="space-y-3">
              {hero.abilities.map((a, i) => (
                <HeroAbilityCard key={i} ability={a} />
              ))}
            </div>
          ) : (
            <p className="text-sm text-slate-500 italic px-1">Sin abilities definidas.</p>
          )}
        </div>

        <UnitSizeSection
          hero={hero}
          listUnit={listUnit}
          onToggleReinforced={onToggleReinforced}
        />

        <UnitDetailsSection hero={hero} />

        {canTakeEnhancements(hero) && (
          <>
            <HeroEnhancementSection
              title="Artefacts of Power"
              categories={artefactsOfPower}
              selected={listUnit?.artefact}
              onSelect={
                listUnit && onSelectEnhancement
                  ? (v) => onSelectEnhancement(listUnit, 'artefact', v)
                  : undefined
              }
            />
            <HeroEnhancementSection
              title="Heroic Traits"
              categories={heroicTraits}
              selected={listUnit?.heroicTrait}
              onSelect={
                listUnit && onSelectEnhancement
                  ? (v) => onSelectEnhancement(listUnit, 'heroicTrait', v)
                  : undefined
              }
            />
          </>
        )}

        <div className="bg-slate-100 px-3 py-3 text-sm text-slate-800">
          <strong>Keywords:</strong>{' '}
          {hero.keywords && hero.keywords.length > 0 ? (
            hero.keywords.map((k, i) => (
              <span key={k}>
                <strong>{k}</strong>
                {i < hero.keywords!.length - 1 && ', '}
              </span>
            ))
          ) : (
            <span className="italic text-slate-500">Sin keywords</span>
          )}
        </div>
      </main>
    </div>
  )
}

function StatCircle({
  value,
  label,
}: {
  value: string | number | undefined
  label: string
}) {
  const display = value === undefined || value === null ? '—' : value
  return (
    <div className="flex flex-col items-center gap-1">
      <div className="w-14 h-14 rounded-full bg-slate-900 text-white font-serif font-bold text-xl flex items-center justify-center shadow">
        {display}
      </div>
      <span className="text-[11px] font-bold text-slate-800">{label}</span>
    </div>
  )
}

function WeaponSection({
  title,
  weapons,
  hasRng,
}: {
  title: string
  weapons: Weapon[]
  hasRng?: boolean
}) {
  return (
    <div className="px-3 pt-4 pb-2">
      <h2 className="font-bold text-slate-900 text-[15px] mb-2">{title}</h2>
      {weapons.length > 0 ? (
        <div className="space-y-3">
          {weapons.map((w) => (
            <WeaponCard key={w.name} weapon={w} hasRng={hasRng} />
          ))}
        </div>
      ) : (
        <p className="text-sm text-slate-500 italic px-1">
          Sin {title.toLowerCase()} definidas.
        </p>
      )}
    </div>
  )
}

function WeaponCard({ weapon, hasRng }: { weapon: Weapon; hasRng?: boolean }) {
  const [collapsed, setCollapsed] = useState(true)
  return (
    <div className="bg-white rounded-lg overflow-hidden ring-1 ring-slate-300 shadow-sm">
      <button
        onClick={() => setCollapsed((v) => !v)}
        aria-expanded={!collapsed}
        className="w-full bg-slate-900 text-white px-4 py-2.5 font-bold text-sm flex items-center justify-between hover:bg-slate-800"
      >
        <span>{weapon.name}</span>
        <svg
          className={`w-4 h-4 shrink-0 transition-transform ${collapsed ? '' : 'rotate-180'}`}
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
      {!collapsed && (
        <>
          <div
            className="grid p-3 text-center text-slate-900"
            style={{
              gridTemplateColumns: hasRng ? 'repeat(6, 1fr)' : 'repeat(5, 1fr)',
            }}
          >
            {hasRng && <WeaponStat label="Rng" value={weapon.rng ?? '-'} />}
            <WeaponStat label="Atk" value={weapon.atk} />
            <WeaponStat label="Hit" value={weapon.hit} />
            <WeaponStat label="Wnd" value={weapon.wnd} />
            <WeaponStat label="Rnd" value={weapon.rnd} />
            <WeaponStat label="Dmg" value={weapon.dmg} />
          </div>
          {weapon.abilities && weapon.abilities.length > 0 && (
            <div className="px-3 pb-3 flex flex-wrap gap-2">
              {weapon.abilities.map((a) => (
                <span
                  key={a}
                  className="px-3 py-1 ring-1 ring-slate-400 rounded-full text-[12px] font-semibold text-slate-800"
                >
                  {a}
                </span>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}

function WeaponStat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex flex-col items-center gap-0.5">
      <span className="text-[11px] text-slate-600 font-medium">{label}</span>
      <span className="font-bold text-base">{value}</span>
    </div>
  )
}

function HeroAbilityCard({ ability }: { ability: HeroAbility }) {
  const [collapsed, setCollapsed] = useState(true)
  const bg = PHASE_BG[ability.phaseColor]
  return (
    <div className="rounded-lg overflow-hidden ring-1 ring-slate-300 shadow-sm bg-white">
      <button
        onClick={() => setCollapsed((v) => !v)}
        aria-expanded={!collapsed}
        className={`${bg} text-white px-4 py-2.5 w-full flex items-center justify-between hover:brightness-110`}
      >
        <span className="font-bold text-[14px] leading-snug text-left">{ability.header}</span>
        <svg
          className={`w-4 h-4 shrink-0 ml-2 transition-transform ${collapsed ? '' : 'rotate-180'}`}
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
      {!collapsed && (
        <div className="px-4 pt-3 pb-4 space-y-2 text-[14px] leading-relaxed text-slate-900">
          <p className="font-bold">{ability.abilityName}</p>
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
              <p className="font-bold mb-1.5">Keywords Used:</p>
              <div className="flex flex-wrap gap-2">
                {ability.keywordsUsed.map((k) => (
                  <span
                    key={k}
                    className="px-3 py-1 ring-1 ring-slate-400 rounded-full text-[12px] font-semibold"
                  >
                    {k}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// El dato real de Wahapedia ("Can be reinforced") manda cuando está scrapeado
// (canBeReinforced). Si falta (unidad sin perfil de batalla, p. ej. Regiments of
// Renown), caemos a la heurística: NO Hero y más de 1 modelo.
function canReinforce(hero: Hero): boolean {
  if (hero.canBeReinforced !== undefined) return hero.canBeReinforced
  return !hero.keywords?.includes('Hero') && (hero.unitSize ?? 1) > 1
}

function UnitSizeSection({
  hero,
  listUnit,
  onToggleReinforced,
}: {
  hero: Hero
  listUnit?: ListUnit
  onToggleReinforced?: (unit: ListUnit) => Promise<void> | void
}) {
  const [collapsed, setCollapsed] = useState(false)
  const reinforced = !!listUnit?.reinforced
  const baseModels = hero.unitSize ?? 1
  const totalModels = baseModels * (reinforced ? 2 : 1)
  const reinforceable = canReinforce(hero)
  const interactive = reinforceable && !!listUnit && !!onToggleReinforced

  return (
    <div className="mt-2">
      <button
        onClick={() => setCollapsed((v) => !v)}
        aria-expanded={!collapsed}
        className="w-full bg-slate-900 text-white px-4 py-2.5 font-bold text-sm flex items-center justify-between hover:bg-slate-800 uppercase tracking-wider"
      >
        <span>Unit Size</span>
        <svg
          className={`w-4 h-4 shrink-0 transition-transform ${collapsed ? '' : 'rotate-180'}`}
          viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"
          strokeLinecap="round" strokeLinejoin="round" aria-hidden
        >
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      {!collapsed && (
        <div className="bg-slate-100 px-3 py-3">
          <div className="bg-white rounded-lg ring-1 ring-slate-200 divide-y divide-slate-200">
            <div className="px-4 py-3 font-bold text-slate-900 text-[15px]">
              Total Models: {totalModels}
            </div>
            <div className="px-4 py-3 flex items-center justify-between">
              <span className="font-bold text-slate-900 text-[15px]">Reinforced</span>
              {interactive ? (
                <button
                  role="switch"
                  aria-checked={reinforced}
                  onClick={() => onToggleReinforced!(listUnit!)}
                  className={`relative inline-flex h-7 w-12 shrink-0 rounded-full transition-colors ${
                    reinforced ? 'bg-red-700' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 left-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform ${
                      reinforced ? 'translate-x-5' : ''
                    }`}
                  />
                </button>
              ) : (
                <span className="text-xs text-slate-400 italic">
                  {reinforceable ? '—' : 'No reforzable'}
                </span>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function UnitDetailsSection({ hero }: { hero: Hero }) {
  const [collapsed, setCollapsed] = useState(true)
  return (
    <div className="mt-2">
      <button
        onClick={() => setCollapsed((v) => !v)}
        aria-expanded={!collapsed}
        className="w-full bg-slate-900 text-white px-4 py-2.5 font-bold text-sm flex items-center justify-between hover:bg-slate-800"
      >
        <span>Unit Details</span>
        <svg
          className={`w-4 h-4 shrink-0 transition-transform ${collapsed ? '' : 'rotate-180'}`}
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
      {!collapsed && (
        <div className="bg-white px-4 py-3 space-y-2 text-[14px] text-slate-900">
          {hero.modelCount !== undefined && (
            <p>
              <strong>{hero.modelCount}</strong> model{hero.modelCount === 1 ? '' : 's'}
            </p>
          )}
          {hero.points !== undefined && (
            <p>
              <strong>{hero.points}</strong> points
            </p>
          )}
          {hero.baseSize && (
            <p>
              <strong>Base size:</strong> {hero.baseSize}
            </p>
          )}
          {hero.regimentOptions && hero.regimentOptions.length > 0 && (
            <div className="pt-1">
              <p className="font-bold mb-1.5">Regiment Options</p>
              <div className="space-y-1.5">
                {hero.regimentOptions.map((opt, i) => (
                  <div
                    key={i}
                    className="bg-slate-100 ring-1 ring-slate-300 rounded px-3 py-2 text-[13px]"
                  >
                    {renderRegimentOption(opt)}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// Los nombres scrapeados traen un sufijo " Effect" / " Declare" (tipo de ability).
// Para mostrar el nombre real del artefacto/trait lo quitamos.
function cleanEnhancementName(name: string): string {
  return name.replace(/\s+(Effect|Declare)$/i, '')
}

function HeroEnhancementSection({
  title,
  categories,
  selected,
  onSelect,
}: {
  title: string
  categories?: LoreCategory[]
  selected?: string
  onSelect?: (name: string | undefined) => void
}) {
  const [collapsed, setCollapsed] = useState(true)
  // Qué item tiene el detalle abierto (solo uno a la vez en la sección).
  const [openName, setOpenName] = useState<string | null>(null)
  if (!categories || categories.length === 0) return null
  const showCategoryNames = categories.length > 1
  return (
    <div className="mt-2">
      <button
        onClick={() => setCollapsed((v) => !v)}
        aria-expanded={!collapsed}
        className="w-full bg-slate-900 text-white px-4 py-2.5 font-bold text-sm flex items-center justify-between hover:bg-slate-800 uppercase tracking-wider"
      >
        <span>{title}</span>
        <svg
          className={`w-4 h-4 shrink-0 transition-transform ${collapsed ? '' : 'rotate-180'}`}
          viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"
          strokeLinecap="round" strokeLinejoin="round" aria-hidden
        >
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      {!collapsed && (
        <div className="bg-slate-100 px-3 py-3 space-y-3">
          {categories.map((cat, i) => (
            <div key={i} className="space-y-2">
              {showCategoryNames && cat.name && cat.name !== 'Default' && (
                <h4 className="font-serif font-bold text-slate-800 text-sm px-1 pt-1">
                  {cat.name}
                </h4>
              )}
              {cat.items.map((it, j) => (
                <EnhancementItemCard
                  key={j}
                  ability={it}
                  selected={selected === it.name}
                  locked={!!selected && selected !== it.name}
                  open={openName === it.name}
                  onToggleOpen={() =>
                    setOpenName((n) => (n === it.name ? null : it.name))
                  }
                  onToggle={
                    onSelect
                      ? () => {
                          // Al seleccionar/deseleccionar, cerramos cualquier detalle abierto.
                          setOpenName(null)
                          onSelect(selected === it.name ? undefined : it.name)
                        }
                      : undefined
                  }
                />
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function EnhancementItemCard({
  ability,
  selected,
  locked,
  open,
  onToggleOpen,
  onToggle,
}: {
  ability: FactionAbility
  selected: boolean
  locked: boolean
  open: boolean
  onToggleOpen: () => void
  onToggle?: () => void
}) {
  const name = cleanEnhancementName(ability.name)
  const bg = PHASE_BG[ability.phaseColor]
  return (
    <div
      className={`rounded-lg overflow-hidden bg-white shadow-sm ring-1 ${
        selected ? 'ring-2 ring-red-700' : 'ring-slate-300'
      } ${locked ? 'opacity-50' : ''}`}
    >
      <div className={`${bg} flex items-center text-white`}>
        <button
          onClick={onToggleOpen}
          aria-expanded={open}
          className="flex-1 flex items-center gap-2 px-3 py-2.5 text-left min-w-0 hover:brightness-110"
        >
          <svg
            className={`w-4 h-4 shrink-0 text-white/90 transition-transform ${open ? 'rotate-180' : ''}`}
            viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"
            strokeLinecap="round" strokeLinejoin="round" aria-hidden
          >
            <path d="M6 9l6 6 6-6" />
          </svg>
          <span className="font-bold text-[14px] truncate">{name}</span>
        </button>
        {onToggle && (
          <div className="pr-3 pl-1 shrink-0">
            <button
              role="checkbox"
              aria-checked={selected}
              aria-label={`Seleccionar ${name}`}
              disabled={locked}
              onClick={onToggle}
              className={`w-8 h-8 rounded-md flex items-center justify-center transition-colors ${
                selected
                  ? 'bg-red-700 text-white ring-1 ring-white/70'
                  : 'bg-white ring-1 ring-white/70 text-transparent'
              } ${locked ? 'cursor-not-allowed' : 'hover:brightness-110'}`}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M20 6L9 17l-5-5" />
              </svg>
            </button>
          </div>
        )}
      </div>
      {open && (
        <div className="px-3 pt-2 pb-3 space-y-2 text-[13px] leading-relaxed text-slate-900 border-t border-slate-200">
          {ability.header && (
            <p className="font-bold text-[12px] text-slate-600">{ability.header}</p>
          )}
          {ability.flavor && (
            <p className="italic text-[12px] text-slate-500">{ability.flavor}</p>
          )}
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
        </div>
      )}
    </div>
  )
}

function renderRegimentOption(text: string): React.ReactNode {
  const match = text.match(/^(\S+)\s+(.*)$/)
  if (!match) return text
  const [, prefix, rest] = match
  if (/^\d/.test(prefix)) {
    return (
      <>
        <strong>{prefix}</strong> <em>{rest}</em>
      </>
    )
  }
  return text
}

function HeroThumb({
  name,
  art,
  fallbackArt,
  size = 'sm',
}: {
  name: string
  art?: string
  fallbackArt?: string
  size?: 'sm' | 'md'
}) {
  const dims = size === 'md' ? 'w-12 h-14' : 'w-10 h-10'
  const src = art ?? fallbackArt
  if (src) {
    return (
      <img
        src={src}
        alt={name}
        className={`${dims} rounded object-cover bg-slate-300 shrink-0`}
      />
    )
  }
  const initials = name
    .split(/[\s-]+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('')
  return (
    <div
      className={`${dims} rounded bg-slate-700 text-white flex items-center justify-center text-xs font-bold shrink-0`}
    >
      {initials}
    </div>
  )
}

function EditorHeader({
  title,
  onBack,
  onMenu,
}: {
  title: string
  onBack: () => void
  onMenu: () => void
}) {
  return (
    <header className="sticky top-0 z-20 bg-gradient-to-b from-red-900 to-red-950 px-2 pt-3 pb-3 shadow-md flex items-center gap-1">
      <button
        onClick={onBack}
        className="flex items-center gap-0.5 text-white font-medium pl-1 pr-2 py-1.5 rounded-md hover:bg-white/10"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M15 18l-6-6 6-6" />
        </svg>
        <span className="text-[12px] tracking-wider font-bold">STORM FORGE</span>
      </button>
      <h1 className="flex-1 text-center font-serif font-extrabold text-xl tracking-wider text-white truncate uppercase">
        {title}
      </h1>
      <div className="flex items-center">
        <span
          className="w-8 h-8 rounded-full ring-2 ring-white/80 flex items-center justify-center text-white font-bold text-sm"
          aria-hidden
        >
          n
        </span>
        <button
          onClick={onMenu}
          aria-label="Más opciones"
          className="w-9 h-9 rounded-md text-white hover:bg-white/10 flex items-center justify-center"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            <circle cx="12" cy="5" r="2" />
            <circle cx="12" cy="12" r="2" />
            <circle cx="12" cy="19" r="2" />
          </svg>
        </button>
      </div>
    </header>
  )
}

function HeroBanner({ art, faction }: { art?: string; faction: string }) {
  if (art) {
    return (
      <div
        className="w-full h-40 bg-cover bg-center bg-slate-800"
        style={{ backgroundImage: `url('${art}')` }}
        aria-label={faction}
      />
    )
  }
  return <div className="w-full h-32 bg-slate-800" aria-label={faction} />
}

function TanSection({
  title,
  expanded,
  onToggle,
  action,
  onAction,
  actionDisabled,
  disableToggle,
  children,
}: {
  title: string
  expanded?: boolean
  onToggle?: () => void
  action: 'add' | 'gear'
  onAction?: () => void
  actionDisabled?: boolean
  // Si es true, la sección no se expande/colapsa: la fila del título no es
  // clickeable y no muestra chevron; solo queda activo el botón de acción.
  disableToggle?: boolean
  children?: React.ReactNode
}) {
  return (
    <section>
      <div className="bg-[#c9a86b] flex items-center">
        {disableToggle ? (
          <div className="flex-1 flex items-center gap-2 px-4 py-3 text-slate-900">
            <span className="font-serif font-extrabold tracking-wider text-base">{title}</span>
          </div>
        ) : (
          <button
            onClick={onToggle}
            className="flex-1 flex items-center gap-2 px-4 py-3 text-slate-900 active:bg-black/5"
          >
            <span className="font-serif font-extrabold tracking-wider text-base">{title}</span>
          </button>
        )}
        <button
          onClick={onAction}
          disabled={actionDisabled}
          aria-label={action === 'add' ? 'Agregar' : 'Configurar'}
          className="px-4 py-3 text-slate-900 active:bg-black/5 disabled:opacity-30 disabled:cursor-not-allowed"
        >
          {action === 'add' ? (
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden>
              <path d="M12 5v14M5 12h14" />
            </svg>
          ) : (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
          )}
        </button>
      </div>
      {expanded && <div>{children}</div>}
    </section>
  )
}

function RegimentBlock({
  number,
  allUnits,
  factionName,
  factionArt,
  unitMenuFor,
  onSetGeneral,
  onRemoveUnit,
  onAddUnit,
  onShowUnitDetails,
  onSetUnitMenu,
}: {
  number: number
  allUnits: ListUnit[]
  factionName: string
  factionArt?: string
  unitMenuFor: number | null
  onSetGeneral: (unitId: number) => Promise<void> | void
  onRemoveUnit: (id: number) => Promise<void> | void
  onAddUnit: () => void
  onShowUnitDetails: (d: { hero: Hero; unit: ListUnit }) => void
  onSetUnitMenu: (id: number | null) => void
}) {
  const HEROES_PER_REGIMENT = 2
  const regimentUnits = allUnits.filter((u) => (u.regimentNumber ?? 1) === number)
  const total = regimentUnits.reduce((sum, u) => sum + u.points * u.qty, 0)
  const resolveHero = (u: ListUnit): Hero | undefined =>
    (u.heroId ? findHeroById(u.heroId) : undefined) ?? findHeroByName(u.name, factionName)
  const isHero = (u: ListUnit) => resolveHero(u)?.keywords?.includes('Hero') ?? false
  const heroCount = regimentUnits.filter(isHero).length
  const overHeroLimit = heroCount > HEROES_PER_REGIMENT
  const hasGeneral = regimentUnits.some((u) => u.isGeneral)
  const maxUnits = hasGeneral ? 5 : 4
  const atUnitLimit = regimentUnits.length >= maxUnits

  return (
    <>
      <RegimentCard
        name={`Regiment ${number}`}
        points={total}
        // Solo los HEROES pueden ser general (keyword 'Hero'); las manifestations
        // y unidades normales no son elegibles.
        units={regimentUnits.filter(isHero)}
        onSetGeneral={onSetGeneral}
        onMenu={() => alert('Menú de regimiento — próximamente')}
      />
      {regimentUnits.length > 0 && (
        <ul className="bg-white divide-y divide-slate-200">
          {regimentUnits.map((u) => {
            const hero = resolveHero(u)
            const unitPoints = u.qty * u.points
            const menuOpen = unitMenuFor === u.id
            return (
              <li key={u.id} className="relative flex items-center gap-3 px-3 py-2.5">
                <button
                  onClick={() => hero && onShowUnitDetails({ hero, unit: u })}
                  disabled={!hero}
                  aria-label={`Ver detalle de ${u.name}`}
                  className="flex items-center gap-3 flex-1 min-w-0 text-left disabled:cursor-default"
                >
                  <HeroThumb name={u.name} art={hero?.art} fallbackArt={factionArt} size="md" />
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-slate-900 text-sm leading-snug">{u.name}</p>
                    {(u.artefact || u.heroicTrait) && (
                      <div className="mt-0.5 space-y-0.5">
                        {u.artefact && (
                          <p className="text-[12px] text-slate-600 leading-snug truncate">
                            {cleanEnhancementName(u.artefact)}
                          </p>
                        )}
                        {u.heroicTrait && (
                          <p className="text-[12px] text-slate-600 leading-snug truncate">
                            {cleanEnhancementName(u.heroicTrait)}
                          </p>
                        )}
                      </div>
                    )}
                    <div className="flex flex-wrap gap-1 mt-1">
                      {u.isGeneral && (
                        <span className="inline-block px-2 py-0.5 bg-red-800 text-white text-[10px] font-bold tracking-wider rounded">
                          GENERAL
                        </span>
                      )}
                      {u.reinforced && (
                        <span className="inline-block px-2 py-0.5 bg-slate-700 text-white text-[10px] font-bold tracking-wider rounded">
                          REINFORCED
                        </span>
                      )}
                    </div>
                  </div>
                </button>
                <span className="inline-flex items-baseline gap-1 px-3 py-1.5 rounded-md bg-red-900 text-white shrink-0">
                  <strong className="text-sm">{unitPoints}</strong>
                  <span className="text-xs">Points</span>
                </span>
                <button
                  onClick={() => onSetUnitMenu(menuOpen ? null : u.id)}
                  aria-label="Opciones"
                  aria-expanded={menuOpen}
                  className="w-7 h-7 rounded-md text-slate-500 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center shrink-0"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                    <circle cx="12" cy="5" r="2" />
                    <circle cx="12" cy="12" r="2" />
                    <circle cx="12" cy="19" r="2" />
                  </svg>
                </button>
                {menuOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-10"
                      onClick={() => onSetUnitMenu(null)}
                      aria-hidden
                    />
                    <div className="absolute right-2 top-full mt-1 z-20 bg-white shadow-lg ring-1 ring-slate-300 rounded-md w-44 py-1 text-slate-900">
                      <button
                        onClick={async () => {
                          onSetUnitMenu(null)
                          await onRemoveUnit(u.id)
                        }}
                        className="w-full text-left px-4 py-2 hover:bg-slate-100 text-sm font-medium"
                      >
                        Delete
                      </button>
                    </div>
                  </>
                )}
              </li>
            )
          })}
        </ul>
      )}
      <div className="bg-white py-5 flex flex-col items-center gap-2">
        <button
          onClick={onAddUnit}
          disabled={atUnitLimit}
          className="px-10 py-3 rounded-full bg-slate-900 hover:bg-slate-800 text-white font-bold tracking-widest text-sm shadow-md active:scale-[0.98] disabled:bg-slate-400 disabled:cursor-not-allowed"
        >
          ADD UNIT
        </button>
        {overHeroLimit && (
          <p className="text-[11px] text-red-600">
            Máximo {HEROES_PER_REGIMENT} heroes por regimiento — eliminá uno
          </p>
        )}
      </div>
    </>
  )
}

function RegimentCard({
  name,
  points,
  units,
  onSetGeneral,
  onMenu,
}: {
  name: string
  points: number
  units: ListUnit[]
  onSetGeneral: (unitId: number) => Promise<void> | void
  onMenu: () => void
}) {
  const [pickerOpen, setPickerOpen] = useState(false)
  return (
    <div className="relative bg-slate-200 flex items-center px-4 py-3 text-slate-900">
      <span className="flex-1 font-serif font-bold">{name}</span>
      <span className="text-sm">
        <strong>{points.toLocaleString('es-AR')}</strong> Points
      </span>
      <button
        onClick={() => setPickerOpen((v) => !v)}
        aria-label="Elegir general"
        aria-expanded={pickerOpen}
        className="ml-2 w-7 h-7 rounded-md hover:bg-slate-300 flex items-center justify-center"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
        </svg>
      </button>
      <button
        onClick={onMenu}
        aria-label="Opciones"
        className="ml-1 w-7 h-7 rounded-md hover:bg-slate-300 flex items-center justify-center"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
          <circle cx="12" cy="5" r="2" />
          <circle cx="12" cy="12" r="2" />
          <circle cx="12" cy="19" r="2" />
        </svg>
      </button>
      {pickerOpen && (
        <>
          <div
            className="fixed inset-0 z-10"
            onClick={() => setPickerOpen(false)}
            aria-hidden
          />
          <div className="absolute right-2 top-full mt-1 z-20 bg-white shadow-lg ring-1 ring-slate-300 rounded-md min-w-[220px] py-1">
            <p className="px-4 py-2 text-[10px] text-slate-500 uppercase tracking-wider font-bold border-b border-slate-200">
              Elegir general
            </p>
            {units.length === 0 ? (
              <p className="px-4 py-3 text-sm text-slate-500">Sin héroes en el regimiento</p>
            ) : (
              units.map((u) => (
                <button
                  key={u.id}
                  onClick={async () => {
                    setPickerOpen(false)
                    await onSetGeneral(u.id)
                  }}
                  className="w-full text-left px-4 py-2 text-sm hover:bg-slate-100 flex items-center gap-2 text-slate-900"
                >
                  <span className="w-4 h-4 shrink-0 text-amber-600">
                    {u.isGeneral && (
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    )}
                  </span>
                  <span className={u.isGeneral ? 'font-bold' : ''}>{u.name}</span>
                </button>
              ))
            )}
          </div>
        </>
      )}
    </div>
  )
}

function StubBody({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-white px-4 py-4 text-slate-500 text-sm">{children}</div>
  )
}

function normalizeArmiesOfRenown(aor: ArmyOfRenown[] | string[] | undefined): ArmyOfRenown[] {
  if (!aor || aor.length === 0) return []
  if (typeof aor[0] === 'string') {
    return (aor as string[]).map((name) => ({ name }))
  }
  return aor as ArmyOfRenown[]
}

function FactionAbilitiesBody({ abilities }: { abilities: FactionAbility[] }) {
  return (
    <div className="bg-slate-200 px-3 py-3 space-y-2">
      {abilities.map((a, i) => (
        <FactionAbilityCard key={i} ability={a} />
      ))}
    </div>
  )
}

function FactionAbilityCard({ ability }: { ability: FactionAbility }) {
  const [collapsed, setCollapsed] = useState(true)
  const bg = PHASE_BG[ability.phaseColor]
  return (
    <div className="rounded-lg overflow-hidden ring-1 ring-slate-300 shadow-sm bg-white">
      <button
        onClick={() => setCollapsed((v) => !v)}
        aria-expanded={!collapsed}
        className={`${bg} text-white px-3 py-2 w-full flex items-center justify-between hover:brightness-110`}
      >
        <span className="font-bold text-[13px] leading-snug text-left">{ability.header}</span>
        <div className="flex items-center gap-2 shrink-0 ml-2">
          {ability.spellPoints !== undefined && (
            <span className="text-[11px] font-black bg-black/30 rounded px-1.5 py-0.5">
              {ability.spellPoints}+
            </span>
          )}
          {ability.points !== undefined && ability.points > 0 && (
            <span className="text-[11px] font-bold bg-black/30 rounded px-1.5 py-0.5">
              {ability.points} pts
            </span>
          )}
          <svg
            className={`w-4 h-4 transition-transform ${collapsed ? '' : 'rotate-180'}`}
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
        </div>
      </button>
      {!collapsed && (
        <div className="px-3 pt-2 pb-3 space-y-2 text-[13px] leading-relaxed text-slate-900">
          <p className="font-bold">{ability.name}</p>
          {ability.flavor && (
            <p className="italic text-[12px] text-slate-500">{ability.flavor}</p>
          )}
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
          {ability.keywords && ability.keywords.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {ability.keywords.map((k) => (
                <span
                  key={k}
                  className="px-2 py-0.5 ring-1 ring-slate-400 rounded-full text-[11px] font-semibold"
                >
                  {k}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function LoreCategoryBlock({
  category,
  showName,
}: {
  category: LoreCategory
  showName: boolean
}) {
  return (
    <div className="space-y-2">
      {showName && category.name && category.name !== 'Default' && (
        <div className="flex items-baseline gap-2 px-1 pt-1">
          <h4 className="font-serif font-bold text-slate-800 text-sm">{category.name}</h4>
          {category.points !== undefined && category.points > 0 && (
            <span className="text-[10px] font-bold text-slate-500">
              ({category.points} pts)
            </span>
          )}
        </div>
      )}
      {category.items.map((it, i) => (
        <FactionAbilityCard key={i} ability={it} />
      ))}
    </div>
  )
}

function CollapsibleLoreSection({
  title,
  categories,
}: {
  title: string
  categories: LoreCategory[] | undefined
}) {
  const [open, setOpen] = useState(false)
  if (!categories || categories.length === 0) return null
  const totalItems = categories.reduce((sum, c) => sum + c.items.length, 0)
  const showCategoryNames = categories.length > 1
  return (
    <div className="bg-white rounded-md shadow-sm ring-1 ring-black/5 overflow-hidden">
      <button
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between px-3 py-2.5 text-slate-900 active:bg-slate-100"
      >
        <div className="flex items-baseline gap-2 text-left">
          <span className="font-serif font-bold text-base">{title}</span>
          <span className="text-[11px] font-bold text-slate-500">{totalItems}</span>
        </div>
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
      </button>
      {open && (
        <div className="px-3 pb-3 pt-1 space-y-3 border-t border-slate-200">
          {categories.map((cat, i) => (
            <LoreCategoryBlock key={i} category={cat} showName={showCategoryNames} />
          ))}
        </div>
      )}
    </div>
  )
}

function LoresBody({ faction }: { faction: Faction | undefined }) {
  if (!faction) return <StubBody>Sin facción seleccionada</StubBody>
  const hasAny =
    (faction.heroicTraits?.length ?? 0) +
      (faction.artefactsOfPower?.length ?? 0) +
      (faction.spellLore?.length ?? 0) +
      (faction.prayerLore?.length ?? 0) +
      (faction.manifestationLore?.length ?? 0) >
    0
  if (!hasAny) return <StubBody>Sin lores para esta facción</StubBody>
  return (
    <div className="bg-slate-200 px-3 py-3 space-y-2">
      <CollapsibleLoreSection title="Spell Lore" categories={faction.spellLore} />
      <CollapsibleLoreSection title="Prayer Lore" categories={faction.prayerLore} />
      <CollapsibleLoreSection title="Manifestation Lore" categories={faction.manifestationLore} />
    </div>
  )
}

// Wrapper a pantalla completa para el contenido de una sección (abierto por su
// engranaje). Reusa el chrome de header (Back + título) y deja el body como children.
function FullScreenSection({
  title,
  onClose,
  children,
}: {
  title: string
  onClose: () => void
  children: React.ReactNode
}) {
  return (
    <div className="fixed inset-0 z-30 flex flex-col bg-slate-900">
      <header className="bg-gradient-to-b from-red-900 to-red-950 px-2 pt-3 pb-3 shadow-md flex items-center">
        <button
          onClick={onClose}
          className="flex items-center gap-0.5 text-white font-medium pl-2 pr-3 py-1.5 rounded-md hover:bg-white/10"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M15 18l-6-6 6-6" />
          </svg>
          <span className="text-[12px] tracking-wider font-bold">Back</span>
        </button>
        <h1 className="flex-1 text-center font-serif font-extrabold text-lg tracking-widest text-white uppercase pr-16">
          {title}
        </h1>
      </header>
      <main className="flex-1 min-h-0 overflow-y-auto bg-slate-100">{children}</main>
    </div>
  )
}

// Página de Lores a pantalla completa (engranaje de la sección LORES). Muestra las
// opciones actuales — Spell Lore y Prayer Lore (informativas) — y la Manifestation
// Lore como selección: la propia de la facción (gratis) más las universales de AoS
// 4e (algunas cuestan puntos). Lo seleccionado en manifestation se persiste como
// unit (ver addLore) para que sus puntos sumen al total del ejército.
function LoresPage({
  faction,
  units,
  onAdd,
  onRemove,
  onClose,
}: {
  faction: Faction | undefined
  units: ListUnit[]
  onAdd: (name: string, points: number) => Promise<void> | void
  onRemove: (id: number) => Promise<void> | void
  onClose: () => void
}) {
  const [expanded, setExpanded] = useState<string | null>(null)

  // El warscroll de cada manifestación propia (stats/armas/abilities) vive en el
  // roster de heroes de la facción marcado con el keyword "Manifestation". Lo
  // indexamos por nombre para enlazarlo con su hechizo de invocación.
  const manifestationByName = new Map(
    (faction?.heroes ?? [])
      .filter((h) => h.keywords?.some((k) => k.toLowerCase() === 'manifestation'))
      .map((h) => [h.name.toLowerCase(), h] as const),
  )
  // "Summon Everblaze Comet" -> warscroll "Everblaze Comet" (+ su hechizo como summon).
  const toCard = (item: FactionAbility): Manifestation | undefined => {
    const warscrollName = item.name.replace(/^summon\s+/i, '').trim().toLowerCase()
    const h = manifestationByName.get(warscrollName)
    if (!h) return undefined
    return {
      name: h.name,
      move: h.move,
      health: h.health,
      control: h.control,
      save: h.save,
      rangeWeapons: h.rangeWeapons,
      meleeWeapons: h.meleeWeapons,
      abilities: h.abilities,
      keywords: h.keywords,
      summon: item,
    }
  }

  // Lores propias de la facción: si encontramos el warscroll de cada manifestación,
  // mostramos la tarjeta completa; si no, caemos a la lista de nombres.
  const ownLores = (faction?.manifestationLore ?? []).map((cat) => {
    const cards = cat.items
      .map(toCard)
      .filter((c): c is Manifestation => c !== undefined)
    return {
      name: cat.name,
      points: cat.points ?? 0,
      members: cat.items.map((i) => i.name),
      cards: cards.length > 0 ? cards : undefined,
      own: true,
    }
  })
  // Lores universales: traen la manifestación completa (stats, armas, abilities y
  // el hechizo de invocación), así que renderizamos una tarjeta por cada una.
  const universal = UNIVERSAL_MANIFESTATION_LORES.map((l) => ({
    name: l.name,
    points: l.points,
    members: l.manifestations.map((m) => m.name),
    cards: l.manifestations,
    own: false,
  }))
  const lores = [...ownLores, ...universal]

  const selectedUnitFor = (name: string) =>
    units.find((u) => u.heroId === `manifestation:${name}`)
  const selectedPoints = units
    .filter((u) => u.heroId?.startsWith('manifestation:'))
    .reduce((sum, u) => sum + u.points, 0)

  return (
    <div className="fixed inset-0 z-30 flex flex-col bg-slate-900">
      <header className="bg-gradient-to-b from-red-900 to-red-950 px-2 pt-3 pb-3 shadow-md flex items-center">
        <button
          onClick={onClose}
          className="flex items-center gap-0.5 text-white font-medium pl-2 pr-3 py-1.5 rounded-md hover:bg-white/10"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M15 18l-6-6 6-6" />
          </svg>
          <span className="text-[12px] tracking-wider font-bold">Back</span>
        </button>
        <h1 className="flex-1 text-center font-serif font-extrabold text-lg tracking-widest text-white uppercase">
          Lores
        </h1>
        <span className="text-white text-sm font-bold pr-2 w-16 text-right">
          {selectedPoints > 0 ? `${selectedPoints} pts` : ''}
        </span>
      </header>

      <main className="flex-1 min-h-0 overflow-y-auto bg-slate-100 px-3 py-3 space-y-2">
        <CollapsibleLoreSection title="Spell Lore" categories={faction?.spellLore} />
        <CollapsibleLoreSection title="Prayer Lore" categories={faction?.prayerLore} />

        <div className="pt-1">
          <h2 className="font-serif font-bold text-slate-700 text-sm uppercase tracking-wider px-1 pb-2">
            Manifestation Lore
          </h2>
          <ul className="space-y-2">
          {lores.map((lore) => {
            const sel = selectedUnitFor(lore.name)
            const isOpen = expanded === lore.name
            return (
              <li key={lore.name} className="bg-white rounded-md shadow-sm ring-1 ring-black/5 overflow-hidden">
                <div className="flex items-center">
                  <button
                    onClick={() => setExpanded(isOpen ? null : lore.name)}
                    className="flex-1 flex items-center gap-2 px-3 py-3 text-left min-w-0"
                  >
                    <svg
                      className={`w-4 h-4 shrink-0 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                      viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"
                      strokeLinecap="round" strokeLinejoin="round" aria-hidden
                    >
                      <path d="M6 9l6 6 6-6" />
                    </svg>
                    <span className="min-w-0">
                      <span className="block font-serif font-bold text-[15px] text-slate-900 leading-tight">
                        {lore.name}
                      </span>
                      <span className="flex items-center gap-2 mt-0.5">
                        {lore.points > 0 && (
                          <span className="text-[12px] text-slate-600">
                            <span className="font-bold">{lore.points}</span> Points
                          </span>
                        )}
                        {lore.own && (
                          <span className="text-[10px] font-bold tracking-wider uppercase bg-amber-200 text-amber-900 rounded px-1.5 py-0.5">
                            Facción
                          </span>
                        )}
                      </span>
                    </span>
                  </button>
                  <button
                    onClick={() => (sel ? onRemove(sel.id) : onAdd(lore.name, lore.points))}
                    aria-label={sel ? `Quitar ${lore.name}` : `Agregar ${lore.name}`}
                    className={`w-9 h-9 mr-3 rounded-md shrink-0 flex items-center justify-center transition ${
                      sel
                        ? 'bg-emerald-600 text-white'
                        : 'ring-1 ring-slate-400 text-transparent hover:bg-slate-100'
                    }`}
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d="M20 6L9 17l-5-5" />
                    </svg>
                  </button>
                </div>
                {isOpen && lore.cards && lore.cards.length > 0 && (
                  <div className="px-3 pb-3 pt-2 border-t border-slate-200 space-y-2 bg-slate-50">
                    {lore.cards.map((m) => (
                      <ManifestationCard key={m.name} manifestation={m} />
                    ))}
                  </div>
                )}
                {isOpen && !lore.cards && lore.members.length > 0 && (
                  <ul className="px-4 pb-3 pt-1 border-t border-slate-200 space-y-1 text-[13px] text-slate-700">
                    {lore.members.map((m) => (
                      <li key={m} className="flex gap-2">
                        <span className="text-slate-400">•</span>
                        <span>{m}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            )
          })}
          </ul>
        </div>
      </main>
    </div>
  )
}

// Tarjeta de una manifestación universal (Endless Spell): el hechizo de invocación
// con su valor de casteo, las stats del warscroll, sus armas, abilities y keywords.
// Reusa los mismos componentes que el detalle de un hero (StatCircle, WeaponSection,
// HeroAbilityCard) y el de las lores (FactionAbilityCard) para el summon.
function ManifestationCard({ manifestation: m }: { manifestation: Manifestation }) {
  const [open, setOpen] = useState(false)
  const hasStats =
    m.move !== undefined ||
    m.health !== undefined ||
    m.control !== undefined ||
    m.save !== undefined
  return (
    <div className="bg-white rounded-md shadow-sm ring-1 ring-black/5 overflow-hidden">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full flex items-center gap-2 px-3 py-2.5 text-left active:bg-slate-100"
      >
        <svg
          className={`w-4 h-4 shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`}
          viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"
          strokeLinecap="round" strokeLinejoin="round" aria-hidden
        >
          <path d="M6 9l6 6 6-6" />
        </svg>
        <span className="font-serif font-bold text-[14px] text-slate-900 leading-tight flex-1 min-w-0">
          {m.name}
        </span>
        {m.summon?.spellPoints !== undefined && (
          <span className="text-[11px] font-black bg-slate-900 text-white rounded px-1.5 py-0.5 shrink-0">
            {m.summon.spellPoints}+
          </span>
        )}
      </button>
      {open && (
        <div className="border-t border-slate-200">
          {m.summon && (
            <div className="px-3 pt-3">
              <FactionAbilityCard ability={m.summon} />
            </div>
          )}
          {hasStats && (
            <div className="bg-slate-100 px-2 py-3 flex justify-around items-start">
              <StatCircle value={m.move} label="Move" />
              <StatCircle value={m.health} label="Health" />
              <StatCircle value={m.control} label="Control" />
              <StatCircle value={m.save} label="Save" />
            </div>
          )}
          {m.rangeWeapons && m.rangeWeapons.length > 0 && (
            <WeaponSection title="Range Weapons" weapons={m.rangeWeapons} hasRng />
          )}
          {m.meleeWeapons && m.meleeWeapons.length > 0 && (
            <WeaponSection title="Melee Weapons" weapons={m.meleeWeapons} />
          )}
          {m.abilities && m.abilities.length > 0 && (
            <div className="px-3 pt-4 pb-2">
              <h2 className="font-bold text-slate-900 mb-3 text-[15px]">Abilities</h2>
              <div className="space-y-3">
                {m.abilities.map((a, i) => (
                  <HeroAbilityCard key={i} ability={a} />
                ))}
              </div>
            </div>
          )}
          {m.keywords && m.keywords.length > 0 && (
            <div className="bg-slate-100 px-3 py-3 text-[13px] text-slate-800">
              <strong>Keywords:</strong>{' '}
              {m.keywords.map((k, i) => (
                <span key={k}>
                  <strong>{k}</strong>
                  {i < m.keywords!.length - 1 && ', '}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// El faction terrain de cada facción vive en su roster de heroes marcado con el
// keyword "Faction Terrain". Lo filtramos para mostrarlo en su propia sección en
// lugar de mezclarlo con las unidades del regimiento.
function factionTerrainUnits(faction: Faction | undefined): Hero[] {
  return (faction?.heroes ?? []).filter((h) =>
    h.keywords?.some((k) => k.toLowerCase() === 'faction terrain'),
  )
}

function FactionTerrainBody({
  faction,
  units,
  onAdd,
  onRemove,
}: {
  faction: Faction | undefined
  units: ListUnit[]
  onAdd: (terrain: Hero) => Promise<void> | void
  onRemove: (id: number) => Promise<void> | void
}) {
  if (!faction) return <StubBody>Sin facción seleccionada</StubBody>
  const terrain = factionTerrainUnits(faction)
  if (terrain.length === 0) {
    return <StubBody>Sin faction terrain para esta facción</StubBody>
  }
  return (
    <div className="bg-slate-200 px-3 py-3 space-y-3">
      {terrain.map((t) => {
        const added = units.find((u) => u.heroId === t.id)
        return (
          <FactionTerrainCard
            key={t.id}
            terrain={t}
            added={!!added}
            onAdd={() => onAdd(t)}
            onRemove={() => added && onRemove(added.id)}
          />
        )
      })}
    </div>
  )
}

function FactionTerrainCard({
  terrain,
  added,
  onAdd,
  onRemove,
}: {
  terrain: Hero
  added: boolean
  onAdd: () => void
  onRemove: () => void
}) {
  const hasStats =
    terrain.move !== undefined ||
    terrain.health !== undefined ||
    terrain.control !== undefined ||
    terrain.save !== undefined
  // Solo el terrain que cuesta puntos se puede agregar/quitar; el gratuito siempre
  // está incluido, así que se muestra informativo.
  const costsPoints = (terrain.points ?? 0) > 0
  return (
    <div className="bg-white text-slate-900 rounded-md shadow-sm ring-1 ring-black/5 overflow-hidden">
      <div className="bg-slate-900 text-white px-3 py-2.5 flex items-center gap-3">
        <HeroThumb name={terrain.name} art={terrain.art} size="md" />
        <span className="font-serif font-bold text-base flex-1 min-w-0">{terrain.name}</span>
        {terrain.points !== undefined && (
          <span className="text-[11px] font-bold bg-black/30 rounded px-1.5 py-0.5 shrink-0">
            {terrain.points} pts
          </span>
        )}
        {costsPoints && (
          <button
            onClick={added ? onRemove : onAdd}
            aria-label={added ? `Quitar ${terrain.name}` : `Agregar ${terrain.name}`}
            className={`w-9 h-9 rounded-md shrink-0 flex items-center justify-center transition ${
              added
                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                : 'ring-1 ring-white/40 text-white hover:bg-white/10'
            }`}
          >
            {added ? (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M20 6L9 17l-5-5" />
              </svg>
            ) : (
              <span className="text-2xl leading-none font-light">+</span>
            )}
          </button>
        )}
      </div>
      {hasStats && (
        <div className="bg-slate-100 px-2 py-3 flex justify-around items-start">
          <StatCircle value={terrain.move} label="Move" />
          <StatCircle value={terrain.health} label="Health" />
          <StatCircle value={terrain.control} label="Control" />
          <StatCircle value={terrain.save} label="Save" />
        </div>
      )}
      {terrain.abilities && terrain.abilities.length > 0 && (
        <div className="px-3 py-3 space-y-3">
          {terrain.abilities.map((a, i) => (
            <HeroAbilityCard key={i} ability={a} />
          ))}
        </div>
      )}
    </div>
  )
}

function ArmiesOfRenownBody({ armies }: { armies: ArmyOfRenown[] }) {
  if (armies.length === 0) {
    return <StubBody>Sin Armies of Renown para esta facción</StubBody>
  }
  return (
    <div className="bg-slate-200 px-3 py-3 space-y-2">
      {armies.map((aor) => (
        <ArmyOfRenownCard key={aor.name} aor={aor} />
      ))}
    </div>
  )
}

function ArmyOfRenownCard({ aor }: { aor: ArmyOfRenown }) {
  const [open, setOpen] = useState(false)
  const btCount = aor.battleTraits?.length ?? 0
  const htCount = (aor.heroicTraits ?? []).reduce((s, c) => s + c.items.length, 0)
  const apCount = (aor.artefactsOfPower ?? []).reduce((s, c) => s + c.items.length, 0)
  const slCount = (aor.spellLore ?? []).reduce((s, c) => s + c.items.length, 0)
  const plCount = (aor.prayerLore ?? []).reduce((s, c) => s + c.items.length, 0)
  const mlCount = (aor.manifestationLore ?? []).reduce((s, c) => s + c.items.length, 0)
  const hasAny = btCount + htCount + apCount + slCount + plCount + mlCount > 0
  return (
    <div className="bg-white rounded-md shadow-sm ring-1 ring-black/5 overflow-hidden">
      <button
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between px-3 py-3 text-slate-900 active:bg-slate-100"
      >
        <span className="font-serif font-bold text-base text-left">{aor.name}</span>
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
      </button>
      {open && (
        <div className="px-3 pb-3 pt-1 border-t border-slate-200 space-y-2">
          {!hasAny && (
            <p className="text-xs text-slate-500 px-1 py-2">
              Sin reglas extra cargadas para esta AoR.
            </p>
          )}
          {btCount > 0 && aor.battleTraits && (
            <CollapsibleLoreSection
              title="Battle Traits"
              categories={[{ name: 'Default', items: aor.battleTraits }]}
            />
          )}
          <CollapsibleLoreSection title="Spell Lore" categories={aor.spellLore} />
          <CollapsibleLoreSection title="Prayer Lore" categories={aor.prayerLore} />
          <CollapsibleLoreSection title="Manifestation Lore" categories={aor.manifestationLore} />
        </div>
      )}
    </div>
  )
}

type TacticState = 'empty' | 'selected' | 'scored'

const MAX_SELECTED_TACTICS = 2

function BattleTacticsBody({ list }: { list: ArmyList }) {
  const [openIds, setOpenIds] = useState<Set<string>>(new Set())
  const selected = list.selectedTactics ?? []
  const scored = list.scoredTactics ?? []
  const battleSize = subtacticTypeForPoints(list.pointsCap)

  function stateOf(id: string): TacticState {
    if (scored.includes(id)) return 'scored'
    if (selected.includes(id)) return 'selected'
    return 'empty'
  }

  async function cycleState(id: string) {
    const current = stateOf(id)
    let nextSelected = selected
    let nextScored = scored
    if (current === 'empty') {
      if (selected.length >= MAX_SELECTED_TACTICS) return
      nextSelected = [...selected, id]
    } else if (current === 'selected') {
      nextScored = [...scored, id]
    } else {
      nextSelected = selected.filter((x) => x !== id)
      nextScored = scored.filter((x) => x !== id)
    }
    await db.lists.update(list.id, {
      selectedTactics: nextSelected,
      scoredTactics: nextScored,
    })
  }

  function toggleOpen(id: string) {
    setOpenIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const totalVP = scored.reduce((sum, id) => {
    const card = BATTLE_TACTICS.find((c) => c.id === id)
    const sub = card && subtacticForList(card, list.pointsCap)
    return sum + (sub?.victoryPoints ?? 0)
  }, 0)

  return (
    <div className="bg-slate-200 px-3 py-3 space-y-2.5">
      <div className="flex items-center justify-between text-[11px] font-bold tracking-widest text-slate-600 px-1">
        <span>FORMAT: {battleSize}</span>
        <span>
          SELECTED {selected.length}/{MAX_SELECTED_TACTICS} · SCORED {totalVP} VP
        </span>
      </div>
      {BATTLE_TACTICS.map((card) => (
        <BattleTacticCardRow
          key={card.id}
          card={card}
          pointsCap={list.pointsCap}
          state={stateOf(card.id)}
          open={openIds.has(card.id)}
          canSelect={selected.length < MAX_SELECTED_TACTICS}
          onToggleOpen={() => toggleOpen(card.id)}
          onCycle={() => cycleState(card.id)}
        />
      ))}
    </div>
  )
}

function BattleTacticCardRow({
  card,
  pointsCap,
  state,
  open,
  canSelect,
  onToggleOpen,
  onCycle,
}: {
  card: TacticCard
  pointsCap: number
  state: TacticState
  open: boolean
  canSelect: boolean
  onToggleOpen: () => void
  onCycle: () => void
}) {
  const activeType = subtacticTypeForPoints(pointsCap)
  const checkboxDisabled = state === 'empty' && !canSelect
  return (
    <div className="bg-white rounded-md shadow-sm ring-1 ring-black/5 overflow-hidden">
      <div className="flex items-center">
        <button
          onClick={onToggleOpen}
          className="flex-1 flex items-center gap-2 px-3 py-3 text-slate-900 active:bg-slate-100"
        >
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
          <span className="font-serif font-bold text-base text-left">{card.name}</span>
        </button>
        <button
          onClick={onCycle}
          disabled={checkboxDisabled}
          aria-label={
            state === 'empty'
              ? `Seleccionar ${card.name}`
              : state === 'selected'
                ? `Marcar ${card.name} como completada`
                : `Limpiar ${card.name}`
          }
          className="px-3 py-3 disabled:opacity-30 disabled:cursor-not-allowed"
        >
          <TacticCheckbox state={state} />
        </button>
      </div>
      {open && (
        <div className="px-4 pb-4 pt-1 border-t border-slate-200 text-slate-800 space-y-3">
          {card.flavor && (
            <p className="italic text-xs text-slate-500 mt-2">{card.flavor}</p>
          )}
          {card.subtactics.map((sub) => (
            <SubtacticBlock key={sub.type} sub={sub} active={sub.type === activeType} />
          ))}
        </div>
      )}
    </div>
  )
}

function SubtacticBlock({
  sub,
  active,
}: {
  sub: TacticCard['subtactics'][number]
  active: boolean
}) {
  return (
    <div
      className={`rounded-md px-3 py-2 space-y-1.5 ${
        active
          ? 'bg-red-50 ring-1 ring-red-200'
          : 'bg-slate-50 ring-1 ring-slate-200'
      }`}
    >
      <div className="flex items-baseline gap-2 flex-wrap">
        <span
          className={`text-[10px] font-black tracking-widest ${
            active ? 'text-red-700' : 'text-slate-500'
          }`}
        >
          {sub.type}
        </span>
        <span className="font-bold text-sm">{sub.name}</span>
        <span
          className={`ml-auto inline-flex items-baseline gap-1 px-2 py-0.5 rounded text-xs ${
            active ? 'bg-red-900 text-white' : 'bg-slate-700 text-white'
          }`}
        >
          <strong>{sub.victoryPoints}</strong>
          <span className="text-[10px]">VP</span>
        </span>
      </div>
      {sub.flavor && <p className="italic text-xs text-slate-500">{sub.flavor}</p>}
      <p className="text-sm leading-snug">{sub.description}</p>
    </div>
  )
}

function TacticCheckbox({ state }: { state: TacticState }) {
  if (state === 'scored') {
    return (
      <div className="w-7 h-7 rounded-md bg-red-800 text-white flex items-center justify-center shadow-inner">
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <polyline points="20 6 9 17 4 12" />
        </svg>
      </div>
    )
  }
  if (state === 'selected') {
    return (
      <div className="w-7 h-7 rounded-md border-2 border-red-700 bg-red-50 flex items-center justify-center">
        <div className="w-3 h-3 rounded-sm bg-red-700" />
      </div>
    )
  }
  return <div className="w-7 h-7 rounded-md border-2 border-slate-400 bg-white" />
}

function PointsBar({
  current,
  cap,
  over,
}: {
  current: number
  cap: number
  over: boolean
}) {
  const empty = current === 0
  const statusBg = over ? 'bg-red-600' : empty ? 'bg-amber-400' : 'bg-green-600'
  return (
    <div className="sticky bottom-0 z-10 px-3 py-3 bg-slate-950/90 backdrop-blur-sm border-t border-slate-800 flex items-center gap-2">
      <div className="flex items-center rounded-md overflow-hidden shadow">
        <div className={`${statusBg} text-slate-900 w-10 h-10 flex items-center justify-center`}>
          {over || empty ? (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
              <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
              <path d="M12 9v4" stroke="black" strokeWidth="2" strokeLinecap="round" />
              <circle cx="12" cy="17" r="1.2" fill="black" />
            </svg>
          ) : (
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <polyline points="20 6 9 17 4 12" />
            </svg>
          )}
        </div>
        <div
          className={`px-4 h-10 flex items-center font-serif font-bold tracking-wide text-white ${over ? 'bg-red-700' : 'bg-red-900'}`}
        >
          <span className="text-sm">
            {current.toLocaleString('es-AR')}/{cap.toLocaleString('es-AR')}
          </span>
          <span className="ml-1 text-xs tracking-wider">POINTS</span>
        </div>
      </div>
      <div className="flex-1" />
      <button
        aria-label="Configurar"
        className="w-10 h-10 rounded-md text-white/70 hover:text-white hover:bg-white/10 flex items-center justify-center"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      </button>
    </div>
  )
}

function AddUnitModal({
  listId,
  regimentNumber,
  onClose,
}: {
  listId: number
  regimentNumber: number
  onClose: () => void
}) {
  const [name, setName] = useState('')
  const [points, setPoints] = useState(100)
  const [qty, setQty] = useState(1)
  const [submitting, setSubmitting] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim() || submitting) return
    setSubmitting(true)
    try {
      await db.units.add({ listId, name: name.trim(), points, qty, regimentNumber } as never)
      onClose()
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm"
      onClick={onClose}
    >
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={submit}
        className="w-full max-w-md bg-slate-900 rounded-t-2xl sm:rounded-2xl p-5 space-y-3 ring-1 ring-white/10"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-white">Agregar unidad</h2>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white text-2xl leading-none">×</button>
        </div>

        <label className="block">
          <span className="text-[10px] text-slate-400 uppercase tracking-wider font-bold">Nombre</span>
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Lord-Castellant"
            className="mt-1 w-full px-3 py-2.5 bg-slate-800 rounded-md text-white outline-none focus:ring-2 focus:ring-amber-400"
          />
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="text-[10px] text-slate-400 uppercase tracking-wider font-bold">Puntos</span>
            <input
              type="number"
              value={points}
              onChange={(e) => setPoints(Number(e.target.value))}
              className="mt-1 w-full px-3 py-2.5 bg-slate-800 rounded-md text-white outline-none focus:ring-2 focus:ring-amber-400"
            />
          </label>
          <label className="block">
            <span className="text-[10px] text-slate-400 uppercase tracking-wider font-bold">Cantidad</span>
            <input
              type="number"
              min={1}
              value={qty}
              onChange={(e) => setQty(Number(e.target.value))}
              className="mt-1 w-full px-3 py-2.5 bg-slate-800 rounded-md text-white outline-none focus:ring-2 focus:ring-amber-400"
            />
          </label>
        </div>

        <button
          type="submit"
          disabled={!name.trim() || submitting}
          className="w-full py-3 mt-2 bg-red-700 hover:bg-red-600 disabled:bg-slate-700 disabled:text-slate-500 text-white font-bold rounded-md tracking-wider transition"
        >
          {submitting ? 'AGREGANDO...' : 'AGREGAR'}
        </button>
      </form>
    </div>
  )
}

function BottomNav({
  active,
  onChange,
}: {
  active: Tab
  onChange: (t: Tab) => void
}) {
  return (
    <nav className="sticky bottom-0 z-20 bg-slate-950 border-t border-slate-800 flex pb-[env(safe-area-inset-bottom)]">
      <NavBtn label="REFERENCE" active={active === 'reference'} onClick={() => onChange('reference')}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
          <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
        </svg>
      </NavBtn>
      <NavBtn label="STORM FORGE" active={active === 'forge'} onClick={() => onChange('forge')}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" />
        </svg>
      </NavBtn>
      <NavBtn label="PROFILE" active={active === 'profile'} onClick={() => onChange('profile')}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <circle cx="12" cy="12" r="10" />
          <circle cx="12" cy="10" r="3" />
          <path d="M6.5 19a6.5 6.5 0 0 1 11 0" />
        </svg>
      </NavBtn>
    </nav>
  )
}

function NavBtn({
  label,
  active,
  onClick,
  children,
}: {
  label: string
  active: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      onClick={onClick}
      className={`flex-1 flex flex-col items-center justify-center gap-1 py-2.5 text-[10px] font-bold tracking-wider transition ${
        active ? 'text-amber-400' : 'text-slate-400 hover:text-slate-200'
      }`}
    >
      {children}
      <span>{label}</span>
    </button>
  )
}
