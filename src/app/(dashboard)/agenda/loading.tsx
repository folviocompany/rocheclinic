export default function AgendaLoading() {
  return <div className="page-loading" aria-label="Carregando agenda"><div className="loading-heading"><span className="skeleton skeleton-overline" /><span className="skeleton skeleton-title" /><span className="skeleton skeleton-copy" /></div><div className="skeleton agenda-controls agenda-loading-controls" /><div className="agenda-loading-list"><span className="skeleton skeleton-card" /><span className="skeleton skeleton-card" /><span className="skeleton skeleton-card" /></div></div>;
}
