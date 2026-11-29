'use client';

import Link, { useLinkStatus } from 'next/link';
import { usePathname } from 'next/navigation';
import { CalendarDays, ChartNoAxesCombined, Settings2, Sparkles, UsersRound, type LucideIcon } from 'lucide-react';

const destinations: Array<{
  href: string;
  label: string;
  mobileLabel: string;
  icon: LucideIcon;
}> = [
  { href: '/agenda', label: 'Agenda', mobileLabel: 'Agenda', icon: CalendarDays },
  { href: '/financeiro', label: 'Financeiro', mobileLabel: 'Financeiro', icon: ChartNoAxesCombined },
  { href: '/clientes', label: 'Clientes', mobileLabel: 'Clientes', icon: UsersRound },
  { href: '/procedimentos', label: 'Procedimentos', mobileLabel: 'Serviços', icon: Sparkles },
  { href: '/configuracoes', label: 'Minha conta', mobileLabel: 'Conta', icon: Settings2 },
];

function NavigationHint() {
  const { pending } = useLinkStatus();
  return <span className={`nav-link-hint ${pending ? 'is-pending' : ''}`} aria-hidden="true" />;
}

export function NavigationLinks({ mobile = false }: { mobile?: boolean }) {
  const pathname = usePathname();

  return <>
    {destinations.map(({ href, label, mobileLabel, icon: Icon }) => {
      const active = pathname === href || pathname.startsWith(`${href}/`);
      return <Link
        href={href}
        key={href}
        className={active ? 'nav-link-active' : undefined}
        aria-current={active ? 'page' : undefined}
      >
        <Icon size={mobile ? 20 : 19} />
        <span>{mobile ? mobileLabel : label}</span>
        <NavigationHint />
      </Link>;
    })}
  </>;
}
