-- ============================================
-- MIGRATION: Tags nas notas (#29)
-- Execute no SQL Editor do Supabase Dashboard
-- Sem esta coluna o app continua funcionando: as tags ficam no
-- localStorage do navegador (não sincronizam entre dispositivos).
-- ============================================

ALTER TABLE public.notes
    ADD COLUMN IF NOT EXISTS tags TEXT[] NOT NULL DEFAULT '{}';

-- Índice para filtrar por tag no banco (@>, &&)
CREATE INDEX IF NOT EXISTS idx_notes_tags ON public.notes USING GIN (tags);

-- As policies existentes de notes já cobrem a coluna nova.
