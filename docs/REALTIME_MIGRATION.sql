-- ============================================
-- MIGRATION: Supabase Realtime para notas (#23)
-- Execute no SQL Editor do Supabase Dashboard
-- (ou Database → Publications → supabase_realtime → marque notes e note_shares)
-- Sem isto o app continua funcionando: as notas compartilhadas são relidas
-- ao voltar para a aba, a cada 5 minutos e no pull-to-refresh.
-- ============================================

-- 1. Publicar as mudanças das tabelas no Realtime
ALTER PUBLICATION supabase_realtime ADD TABLE public.notes;
ALTER PUBLICATION supabase_realtime ADD TABLE public.note_shares;

-- 2. DELETE de note_shares traz a chave composta (note_id, user_id) no "old"
--    com a identidade padrão; notes usa a PK id. Nada mais é necessário.
--    O Realtime respeita as policies de SELECT (RLS) de cada usuário: o
--    destinatário só recebe as notas que já pode ler pela note_shares.
