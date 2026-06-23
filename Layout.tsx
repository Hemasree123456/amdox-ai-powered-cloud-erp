import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: '◧' },
  { to: '/finance', label: 'Finance', icon: '$' },
  { to: '/hr', label: 'HR & Payroll', icon: '◍' },
  { to: '/supply-chain', label: 'Supply Chain', icon: '▣' },
  { to: '/forecasting', label: 'AI Forecasting', icon: '◭' },
  { to: '/projects', label: 'Projects', icon: '▤' },
  { to: '/audit', label: 'Audit Log', icon: '◫' },
];

export default function Layout() {
  const { user, tenant, logout } = useAuth();

  return (
    <div className="flex h-screen overflow-hidden">
      <aside className="w-64 bg-amdox-navy flex flex-col shrink-0">
        <div className="px-5 py-5 border-b border-white/10">
          <div className="text-white font-bold text-lg tracking-tight">AMDOX</div>
          <div className="text-slate-400 text-xs mt-0.5">Cloud ERP Suite</div>
        </div>
        <nav className="flex-1 px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) => `nav-link ${isActive ? 'nav-link-active' : ''}`}
            >
              <span className="text-base w-5 text-center">{item.icon}</span>
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="px-4 py-4 border-t border-white/10">
          <div className="text-white text-sm font-medium truncate">
            {user?.firstName} {user?.lastName}
          </div>
          <div className="text-slate-400 text-xs truncate">{tenant?.name}</div>
          <button onClick={logout} className="mt-3 text-xs text-slate-300 hover:text-white underline">
            Sign out
          </button>
        </div>
      </aside>
      <main className="flex-1 overflow-y-auto bg-slate-50">
        <div className="max-w-7xl mx-auto px-8 py-8">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
