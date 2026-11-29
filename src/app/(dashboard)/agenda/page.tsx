import { ShieldCheck } from 'lucide-react';
import { getDailyAgendaData } from '@/features/appointments/data-access';
import { AgendaManager } from './agenda-manager';

export default async function AgendaPage({ searchParams }: {
  searchParams: Promise<{ date?: string | string[]; scope?: string | string[] }>;
}) {
  const data = await getDailyAgendaData(await searchParams);

  return <>
    <div className="page-heading procedure-heading agenda-heading">
      <div>
        <span className="overline">AGENDA DA CLÍNICA</span>
        <h1>Agenda</h1>
        <p className="muted">Organize seus horários e consulte a ocupação da clínica em um só lugar.</p>
      </div>
      <div className="privacy-chip">
        <ShieldCheck size={18} />
        <span>Detalhes protegidos<small>Outras agendas mostram somente a ocupação</small></span>
      </div>
    </div>
    <AgendaManager {...data} />
  </>;
}
