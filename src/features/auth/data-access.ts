import 'server-only';

import { cache } from 'react';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { getSupabaseConfig } from '@/lib/supabase/config';

const memberContextSchema = z.object({
  profile: z.object({ id: z.uuid(), display_name: z.string(), active: z.boolean().refine(Boolean) }),
  professional: z.object({ id: z.uuid(), user_id: z.uuid(), specialty: z.string(), color: z.string() }),
});

/**
 * Camada central de autorização e dados mínimos da profissional conectada.
 * O cache do React evita repetir a leitura durante o mesmo render no servidor.
 */
export const requireMember = cache(async () => {
  if (!getSupabaseConfig()) redirect('/login');

  const supabase = await createClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;

  if (claimsError || !userId) redirect('/login');

  const contextResult = await supabase.rpc('get_current_member_context');
  let context: z.infer<typeof memberContextSchema>;

  if (!contextResult.error) {
    const parsed = memberContextSchema.safeParse(contextResult.data);
    if (!parsed.success) redirect('/login?notice=access');
    context = parsed.data;
  } else {
    // Mantém o deploy compatível enquanto a migration ainda não foi aplicada.
    const [profileResult, professionalResult] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, display_name, active')
        .eq('id', userId)
        .eq('active', true)
        .maybeSingle(),
      supabase
        .from('professionals')
        .select('id, user_id, specialty, color')
        .eq('user_id', userId)
        .maybeSingle(),
    ]);

    if (profileResult.error || !profileResult.data) redirect('/login?notice=access');
    if (professionalResult.error || !professionalResult.data) redirect('/login?notice=access');
    context = { profile: profileResult.data, professional: professionalResult.data };
  }

  const email = typeof claimsData.claims.email === 'string' ? claimsData.claims.email : undefined;

  return {
    supabase,
    user: { id: userId, email },
    profile: context.profile,
    professional: context.professional,
  };
});
