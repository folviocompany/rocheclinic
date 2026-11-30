import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('rotas privadas exibem feedback imediato durante a navegação', async () => {
  const [loading, shell, links] = await Promise.all([
    source('src/app/(dashboard)/loading.tsx'),
    source('src/components/layout/app-shell.tsx'),
    source('src/components/layout/navigation-links.tsx'),
  ]);
  assert.match(loading, /aria-label=["']Carregando página["']/);
  assert.match(loading, /skeleton/i);
  assert.match(shell, /NavigationLinks/);
  assert.match(links, /useLinkStatus/);
  assert.match(links, /usePathname/);
  assert.match(links, /aria-current/);
  assert.doesNotMatch(links, /prefetch=\{true\}/);
});

test('ações não disparam refresh duplicado depois de revalidatePath', async () => {
  const managers = await Promise.all([
    source('src/app/(dashboard)/financeiro/financial-dashboard.tsx'),
    source('src/app/(dashboard)/clientes/client-manager.tsx'),
    source('src/app/(dashboard)/procedimentos/procedure-manager.tsx'),
  ]);

  for (const manager of managers) {
    assert.doesNotMatch(manager, /router\.refresh\(\)/);
  }
});

test('DAL valida o token e consolida o contexto administrativo em uma RPC', async () => {
  const dal = await source('src/features/auth/data-access.ts');
  assert.match(dal, /auth\.getClaims\(\)/);
  assert.match(dal, /rpc\(['"]get_current_member_context['"]\)/);
  assert.match(dal, /Promise\.all\(\[/);
  assert.doesNotMatch(dal, /select\(['"]\*['"]\)/);
  assert.ok(dal.indexOf('get_current_member_context') < dal.indexOf('Promise.all'));
  const migration = await source('supabase/migrations/202611280001_member_context_rpc.sql');
  assert.match(migration, /security definer/);
  assert.match(migration, /p\.id\s*=\s*auth\.uid\(\)/);
});

test('proxy de sessão não intercepta a página pública de login', async () => {
  const proxy = await source('src/proxy.ts');
  assert.match(proxy, /\(\?!login/);
  assert.match(proxy, /auth\.getClaims\(\)/);
});

test('financeiro usa uma única leitura consolidada no banco', async () => {
  const [page, repository] = await Promise.all([
    source('src/app/(dashboard)/financeiro/page.tsx'),
    source('src/features/finances/data-access.ts'),
  ]);

  assert.doesNotMatch(page, /\.from\(/);
  assert.match(page, /getFinancialDashboardData/);
  assert.match(repository, /\.rpc\(['"]get_financial_dashboard['"]/);
  assert.doesNotMatch(repository, /PGRST202/);
  assert.doesNotMatch(repository, /getLegacyFinancialDashboardData/);
});

test('gráficos pesados são carregados somente ao se aproximarem da tela', async () => {
  const [dashboard, deferred, charts] = await Promise.all([
    source('src/app/(dashboard)/financeiro/financial-dashboard.tsx'),
    source('src/app/(dashboard)/financeiro/deferred-financial-charts.tsx'),
    source('src/app/(dashboard)/financeiro/financial-charts.tsx'),
  ]);
  assert.doesNotMatch(dashboard, /from ['"]recharts['"]/);
  assert.match(deferred, /dynamic\([\s\S]*import\(['"]\.\/financial-charts['"]\)/);
  assert.match(deferred, /IntersectionObserver/);
  assert.match(charts, /from ['"]recharts['"]/);
});

test('consultas financeiras crescentes possuem índices seletivos', async () => {
  const migration = await source('supabase/migrations/202611180002_financial_performance_indexes.sql');
  assert.match(migration, /expense_recurrences\(created_by,next_occurrence_date\) where active/);
  assert.match(migration, /receivables\(professional_id,due_date\) where status in/);
  assert.match(migration, /expenses\(created_by,due_date\) where status in/);
});

test('funções da Vercel permanecem na mesma região do Supabase', async () => {
  const config = JSON.parse(await source('vercel.json'));
  assert.deepEqual(config.regions, ['iad1']);
});

test('contas a receber e a pagar compartilham os mesmos componentes visuais', async () => {
  const [receivable, payable, paymentModal, settlementModal, shared] = await Promise.all([
    source('src/app/(dashboard)/financeiro/accounts-receivable-panel.tsx'),
    source('src/app/(dashboard)/financeiro/accounts-payable-panel.tsx'),
    source('src/app/(dashboard)/financeiro/receivable-payment-modal.tsx'),
    source('src/app/(dashboard)/financeiro/expense-settlement-modal.tsx'),
    source('src/app/(dashboard)/financeiro/financial-account-ui.tsx'),
  ]);

  for (const panel of [receivable, payable]) {
    assert.match(panel, /FinancialAccountPanel/);
    assert.match(panel, /FinancialAccountRow/);
    assert.doesNotMatch(panel, /function Field/);
  }

  for (const modal of [paymentModal, settlementModal]) {
    assert.match(modal, /FinancialModal/);
    assert.match(modal, /FinancialField/);
  }

  assert.match(shared, /export function FinancialAccountPanel/);
  assert.match(shared, /export function FinancialAccountRow/);
  assert.match(shared, /export function FinancialModal/);
  assert.match(shared, /export function FinancialModalLoading/);
  assert.match(shared, /export function FinancialField/);
  assert.match(shared, /machinePeriodValue\(['"]day['"]\)/);
  assert.doesNotMatch(shared, /features\/finances\/schema/);
});

test('financeiro adia formulários e validações até a abertura dos modais', async () => {
  const [receivable, payable, reversal, formatter, paymentMethods] = await Promise.all([
    source('src/app/(dashboard)/financeiro/accounts-receivable-panel.tsx'),
    source('src/app/(dashboard)/financeiro/accounts-payable-panel.tsx'),
    source('src/app/(dashboard)/financeiro/financial-reversal-panel.tsx'),
    source('src/features/finances/format.ts'),
    source('src/features/finances/payment-methods.ts'),
  ]);

  assert.match(receivable, /dynamic\([\s\S]*import\(['"]\.\/receivable-payment-modal['"]\)/);
  assert.match(payable, /dynamic\([\s\S]*import\(['"]\.\/expense-settlement-modal['"]\)/);
  for (const panel of [receivable, payable]) {
    assert.match(panel, /dynamic\([\s\S]*import\(['"]\.\/financial-cancellation-modal['"]\)/);
    assert.doesNotMatch(panel, /react-hook-form|zodResolver|features\/finances\/schema/);
  }
  assert.match(reversal, /dynamic\([\s\S]*import\(['"]\.\/financial-reversal-modal['"]\)/);
  assert.doesNotMatch(reversal, /react-hook-form|zodResolver|features\/finances\/schema/);
  assert.match(formatter, /export function formatMoney/);
  assert.doesNotMatch(formatter, /from ['"]zod['"]/);
  assert.doesNotMatch(paymentMethods, /from ['"]zod['"]/);
});

test('filtros de visão financeira reutilizam o payload sem nova consulta ao servidor', async () => {
  const [page, dashboard] = await Promise.all([
    source('src/app/(dashboard)/financeiro/page.tsx'),
    source('src/app/(dashboard)/financeiro/financial-dashboard.tsx'),
  ]);

  assert.match(page, /payload=\{payload\}/);
  assert.doesNotMatch(page, /buildFinancialDashboard|scopeFinancialData/);
  assert.match(dashboard, /useMemo/);
  assert.match(dashboard, /buildFinancialDashboard\(/);
  assert.match(dashboard, /scopeFinancialData\(payload, activeScope\)/);
  assert.match(dashboard, /window\.history\.pushState/);
  assert.match(dashboard, /changeView\("competence"\)/);
  assert.match(dashboard, /changeView\("cash"\)/);
  assert.match(dashboard, /changeView\(activeRegime, event\.target\.value\)/);
});

test('clientes são filtradas e paginadas no banco sem carregar o formulário pesado', async () => {
  const [page, repository, manager] = await Promise.all([
    source('src/app/(dashboard)/clientes/page.tsx'),
    source('src/features/clients/data-access.ts'),
    source('src/app/(dashboard)/clientes/client-manager.tsx'),
  ]);

  assert.match(page, /searchParams/);
  assert.match(page, /getClientsPage/);
  assert.doesNotMatch(page, /from\(['"]clients['"]\)\.select\(['"]\*['"]\)/);
  assert.match(repository, /\.range\(/);
  assert.match(repository, /count:\s*['"]exact['"]/);
  assert.match(manager, /dynamic\([\s\S]*import\(['"]\.\/client-form-modal['"]\)/);
  assert.doesNotMatch(manager, /react-hook-form|zodResolver/);
  assert.doesNotMatch(manager, /features\/clients\/schema/);
});

test('procedimentos selecionam somente os campos usados e adiam o formulário', async () => {
  const [page, manager] = await Promise.all([
    source('src/app/(dashboard)/procedimentos/page.tsx'),
    source('src/app/(dashboard)/procedimentos/procedure-manager.tsx'),
  ]);

  assert.doesNotMatch(page, /select\(['"]\*['"]\)/);
  assert.match(page, /select\(['"]id,name,category,description,price_cents,duration_minutes,return_interval_days,requires_return_confirmation,active['"]\)/);
  assert.match(manager, /dynamic\([\s\S]*import\(['"]\.\/procedure-form-modal['"]\)/);
  assert.doesNotMatch(manager, /react-hook-form|zodResolver|features\/procedures\/schema/);
});

test('gasto pendente separa cancelamento de estorno e usa funções reparadas', async () => {
  const [payable, reversal, migration] = await Promise.all([
    source('src/app/(dashboard)/financeiro/accounts-payable-panel.tsx'),
    source('src/app/(dashboard)/financeiro/financial-reversal-panel.tsx'),
    source('supabase/migrations/202611220001_repair_payable_actions.sql'),
  ]);

  assert.match(payable, /secondaryActionLabel=["']Lançamento errado["']/);
  assert.match(reversal, /Somente valores já recebidos ou pagos/);
  assert.match(migration, /create or replace function public\.settle_expense[\s\S]*security definer/);
  assert.match(migration, /create or replace function public\.cancel_expense[\s\S]*security definer/);
  assert.match(migration, /updated_by\s*=\s*auth\.uid\(\)/);
});

test('cancelamento de recebível atualiza a auditoria obrigatória', async () => {
  const migration = await source('supabase/migrations/202611290001_repair_receivable_cancellation.sql');

  assert.match(migration, /create or replace function public\.cancel_receivable[\s\S]*security definer/);
  assert.match(migration, /updated_by\s*=\s*auth\.uid\(\)/);
  assert.match(migration, /updated_at\s*=\s*now\(\)/);
  assert.match(migration, /current_status\s*<>\s*'pending'/);
  assert.match(migration, /exists\s*\(select 1 from public\.payments/);
});

test('correção financeira separa pagamentos históricos dos valores ativos', async () => {
  const migration = await source('supabase/migrations/202611290002_repair_receivable_reversal_lifecycle.sql');

  assert.match(migration, /alter table public\.payments[\s\S]*add column reversal_id/);
  assert.match(migration, /update public\.payments[\s\S]*set reversal_id\s*=\s*new_id/);
  assert.match(migration, /create or replace function public\.validate_payment/);
  assert.match(migration, /create or replace function public\.refresh_receivable_status/);
  assert.match(migration, /p\.reversal_id is null/);
  assert.match(migration, /create or replace function public\.cancel_receivable/);
  assert.match(migration, /create or replace function public\.get_financial_dashboard/);
});

test('dashboard reparado preserva categorias e recorrências financeiras', async () => {
  const migration = await source('supabase/migrations/202611290003_restore_financial_dashboard_extensions.sql');

  assert.match(migration, /rename to get_financial_dashboard_receivable_lifecycle/);
  assert.match(migration, /perform public\.materialize_expense_recurrences\(p_end\)/);
  assert.match(migration, /'expenseCategories'/);
  assert.match(migration, /'expenseRecurrences'/);
});

test('devolução mantém a entrada histórica para não produzir recebido negativo', async () => {
  const migration = await source('supabase/migrations/202611290004_fix_refund_cash_balance.sql');

  assert.match(migration, /rename to get_financial_dashboard_before_refund_cash_fix/);
  assert.match(migration, /r\.reversal_type\s*=\s*'refund'/);
  assert.match(migration, /'cashPayments'/);
});

test('agenda aplica conflitos e privacidade no banco', async () => {
  const [migration, timing] = await Promise.all([
    source('supabase/migrations/202611280002_appointments.sql'),
    source('supabase/migrations/202611280003_appointment_status_timing.sql'),
  ]);
  assert.match(migration, /validate_appointment_conflicts/);
  assert.match(migration, /for update/);
  assert.match(migration, /Conflito na agenda da profissional/);
  assert.match(migration, /Conflito de utilização da sala/);
  assert.match(migration, /create function public\.create_appointment[\s\S]*for update;[\s\S]*insert into public\.appointments/);
  assert.match(migration, /get_appointments_window/);
  assert.match(migration, /professional_id\s*=\s*\(select public\.own_professional_id\(\)\)/);
  assert.doesNotMatch(migration, /grant delete on public\.appointments/);
  assert.match(timing, /p_status in \('in_service','completed','no_show'\) and now\(\)<starts_value/);
  assert.match(timing, /create or replace function public\.change_appointment_status/);
});

test('agenda diária usa DAL segura e adia o formulário interativo', async () => {
  const [page, repository, manager, actions, links] = await Promise.all([
    source('src/app/(dashboard)/agenda/page.tsx'),
    source('src/features/appointments/data-access.ts'),
    source('src/app/(dashboard)/agenda/agenda-manager.tsx'),
    source('src/app/(dashboard)/agenda/actions.ts'),
    source('src/components/layout/navigation-links.tsx'),
  ]);

  assert.match(page, /getDailyAgendaData/);
  assert.doesNotMatch(page, /\.from\(/);
  assert.match(repository, /rpc\(['"]get_appointments_window['"]/);
  assert.match(repository, /parseAppointmentEvents/);
  assert.match(repository, /Promise\.all\(\[/);
  assert.doesNotMatch(repository, /select\(['"]\*['"]\)/);
  assert.match(manager, /dynamic\([\s\S]*import\(['"]\.\/appointment-form-modal['"]\)/);
  assert.doesNotMatch(manager, /react-hook-form|zodResolver/);
  assert.match(actions, /requireMember\(\)/);
  assert.match(actions, /rpc\(['"]create_appointment['"]/);
  assert.match(actions, /rpc\(['"]change_appointment_status['"]/);
  assert.match(actions, /revalidatePath\(['"]\/agenda['"]\)/);
  assert.doesNotMatch(actions, /from\(['"]appointments['"]\)\.(insert|update)/);
  assert.match(links, /href:\s*['"]\/agenda['"]/);
});

test('exportação CSV usa a leitura consolidada e exige a camada autenticada', async () => {
  const route = await source('src/app/(dashboard)/financeiro/exportar/route.ts');
  assert.match(route, /getFinancialDashboardData/);
  assert.match(route, /buildFinancialCsv/);
  assert.match(route, /Content-Disposition/);
  assert.match(route, /no-store/);
});
