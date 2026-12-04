import { LogOut, Mail, Package, Receipt } from 'lucide-react'
import { NavLink, Outlet, useNavigate } from 'react-router'
import { useMe, useReports, useSignOut } from '@/api/admin'
import { Sello } from '@/components/ui'
import { cn } from '@/lib/cn'

/** BO/Barra lateral: the sections, and who is signed in. */
export function Layout() {
  const me = useMe()
  const reports = useReports()
  const signOut = useSignOut()
  const navigate = useNavigate()
  const open = reports.data?.filter((r) => !r.resolvedAt).length ?? 0

  const item = ({ isActive }: { isActive: boolean }) =>
    cn('flex h-11 items-center gap-2.5 rounded-xl px-3 text-[15px] font-bold', isActive ? 'bg-tint' : 'hover:bg-sunk')

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 flex h-screen w-[248px] shrink-0 flex-col gap-1 border-r-[1.5px] border-line bg-surface px-4 pt-6 pb-5">
        <div className="flex items-center gap-2.5 px-2 pb-5">
          <Sello />
          <div>
            <p className="font-display text-xl leading-tight text-paprika">tabooki</p>
            <p className="text-[11px] font-bold tracking-[0.1em] text-muted">BACK OFFICE</p>
          </div>
        </div>
        <NavLink to="/" end className={item}>
          <Package size={17} /> <span className="flex-1">Packs</span>
        </NavLink>
        <NavLink to="/avisos" className={item}>
          <Mail size={17} /> <span className="flex-1">Avisos</span>
          {open > 0 && <span className="grid size-6 place-items-center rounded-full bg-action text-xs text-on-action">{open}</span>}
        </NavLink>
        <NavLink to="/costes" className={item}>
          <Receipt size={17} /> <span className="flex-1">Costes de IA</span>
        </NavLink>
        <div className="flex-1" />
        <div className="flex items-center gap-2.5 rounded-[14px] border-[1.5px] border-line px-3 py-2.5">
          <span className="grid size-[34px] shrink-0 place-items-center rounded-full bg-sunk text-sm font-bold">{me.data?.name.slice(0, 1).toUpperCase()}</span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-bold">{me.data?.name}</p>
            <p className="truncate text-[11px] text-muted">{me.data?.email}</p>
          </div>
          <button type="button" aria-label="Salir" title="Salir" className="text-muted hover:text-ink" onClick={() => signOut.mutate(undefined, { onSettled: () => navigate('/entrar') })}>
            <LogOut size={16} />
          </button>
        </div>
      </aside>
      <main className="min-w-0 flex-1">
        <Outlet />
      </main>
    </div>
  )
}

/** A page's heading: breadcrumbs, title (and its state), what it's about, and its actions. */
export function PageHeader({ crumbs, title, state, sub, actions }: { crumbs?: React.ReactNode; title: string; state?: React.ReactNode; sub?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <header className="flex items-end justify-between gap-6">
      <div className="min-w-0">
        {crumbs && <div className="mb-1 flex items-center gap-1 text-[13px] font-bold text-muted">{crumbs}</div>}
        <div className="flex items-center gap-3">
          <h1 className="truncate font-display text-[30px] leading-tight">{title}</h1>
          {state}
        </div>
        {sub && <p className="mt-1 text-sm text-muted">{sub}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2.5">{actions}</div>}
    </header>
  )
}
