import type { Procedure } from '@/types/database';

export type ProcedureListItem = Pick<
  Procedure,
  | 'id'
  | 'name'
  | 'category'
  | 'description'
  | 'price_cents'
  | 'duration_minutes'
  | 'return_interval_days'
  | 'requires_return_confirmation'
  | 'active'
>;
