-- ============================================
-- MIGRATION: Histórico de movimentação das notas (#30)
-- Execute no SQL Editor do Supabase Dashboard
-- Alimenta o dashboard de produtividade (conclusões por período e tempo
-- médio em cada coluna). Sem esta tabela o app continua funcionando: o
-- histórico fica no localStorage do navegador e sobe quando a tabela existir.
-- ============================================

CREATE TABLE IF NOT EXISTS public.note_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    -- Sem FK para notes: o histórico de uma nota excluída continua contando
    note_id UUID NOT NULL,
    from_status TEXT,          -- NULL = criação
    to_status TEXT,            -- NULL = exclusão
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_note_events_user_date ON public.note_events(user_id, created_at);

ALTER TABLE public.note_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Note events: leitura própria" ON public.note_events
    FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE POLICY "Note events: inserir próprio" ON public.note_events
    FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

CREATE POLICY "Note events: apagar próprio" ON public.note_events
    FOR DELETE TO authenticated USING (user_id = auth.uid());
