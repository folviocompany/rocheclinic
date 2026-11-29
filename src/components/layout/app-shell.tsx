import Link from 'next/link';
import { Flower2, LogOut, ShieldCheck } from 'lucide-react';
import { logout } from '@/app/login/actions';
import { NavigationLinks } from './navigation-links';

export function AppShell({ name, children }: { name: string; children: React.ReactNode }) {
  return <div className="app-shell">
    <aside className="sidebar">
      <Link href="/financeiro" className="brand"><Flower2 size={30} strokeWidth={1.2} /><span>rocheclinic<span className="brand-caption">GESTÃO & CUIDADO</span></span></Link>
      <span className="nav-caption">MEU ESPAÇO</span>
      <nav aria-label="Menu principal"><NavigationLinks /></nav>
      <div className="sidebar-bottom"><ShieldCheck size={18} /><span>Um espaço só seu.<small>Acesso privado e individual.</small></span></div>
    </aside>
    <div className="app-main">
      <header className="topbar">
        <span>Gestão da clínica <span className="topbar-dot">/</span> <strong>rocheclinic</strong></span>
        <div className="user-menu"><span className="avatar">{name.charAt(0)}</span><span>{name}</span><form action={logout}><button className="icon-button" aria-label="Sair da conta" title="Sair"><LogOut size={18} /></button></form></div>
      </header>
      <main id="content" className="content">{children}</main>
    </div>
    <nav className="mobile-nav" aria-label="Menu principal no celular"><NavigationLinks mobile /></nav>
  </div>;
}
