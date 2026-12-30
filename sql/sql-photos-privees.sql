-- Bona Nodi : la liste des photos de l'atelier n'est plus visible sans connexion.
-- Rien n'est supprimé : les photos restent en place et s'affichent toujours sur le site et dans l'app.
-- À lancer une fois dans Supabase › SQL Editor. Peut être relancé sans risque.

begin;

-- 1. Les droits ouverts à tout le monde sur ce dossier passent aux seules personnes connectées
do $$
declare p record;
begin
  for p in
    select policyname from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and roles && array['public', 'anon']::name[]
      and (coalesce(qual, '') || coalesce(with_check, '') like '%materiaux-images%'
           or coalesce(qual, '') || coalesce(with_check, '') not like '%bucket_id%')
  loop
    execute format('alter policy %I on storage.objects to authenticated', p.policyname);
  end loop;
end $$;

-- 2. Une fois connectée, tu peux toujours voir, ajouter, remplacer et retirer tes photos
drop policy if exists "atelier photos" on storage.objects;
create policy "atelier photos" on storage.objects for all to authenticated
  using (bucket_id = 'materiaux-images') with check (bucket_id = 'materiaux-images');

commit;

-- 3. Contrôle : la colonne « ouvert_a_tous » doit afficher 0
select count(*) as ouvert_a_tous from pg_policies
where schemaname = 'storage' and tablename = 'objects' and roles && array['public', 'anon']::name[]
  and (coalesce(qual, '') || coalesce(with_check, '') like '%materiaux-images%'
       or coalesce(qual, '') || coalesce(with_check, '') not like '%bucket_id%');
