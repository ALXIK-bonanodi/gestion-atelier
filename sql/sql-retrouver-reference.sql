-- Facultatif : permet à une cliente de retrouver sa création avec sa référence (BN-P-…) sur la fiche « Bundle à personnaliser ».
-- À lancer une fois dans Supabase › SQL Editor. N'efface et ne modifie aucune donnée.
-- La fonction ne renvoie que les couleurs et le modèle choisis, jamais le nom ni l'adresse d'une cliente.
create or replace function public.lire_personnalisation_numero(p_numero text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object('numero', d.numero, 'choix', d.choix, 'created_at', d.created_at)
  from public.demandes_perso d
  where d.numero = upper(trim(p_numero))
  limit 1
$$;
revoke all on function public.lire_personnalisation_numero(text) from public;
grant execute on function public.lire_personnalisation_numero(text) to anon, authenticated;
