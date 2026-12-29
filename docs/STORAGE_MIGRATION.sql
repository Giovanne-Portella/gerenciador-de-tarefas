-- ============================================
-- MIGRATION: Supabase Storage para imagens (#27)
-- Execute no SQL Editor do Supabase Dashboard
-- Sem este bucket o app continua funcionando: as imagens ficam em base64
-- dentro do conteúdo, como antes.
-- ============================================

-- 1. Bucket público (as URLs têm UUID e podem ser abertas por quem recebe a
--    nota compartilhada). Limite de 10 MB; SVG fica de fora (segue inline).
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'note-images',
    'note-images',
    true,
    10485760,
    ARRAY['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/bmp', 'image/avif']
)
ON CONFLICT (id) DO NOTHING;

-- 2. Cada usuário grava, troca e apaga só na própria pasta: {user_id}/{ano}/{uuid}.{ext}
CREATE POLICY "note-images: upload na própria pasta" ON storage.objects
    FOR INSERT TO authenticated
    WITH CHECK (bucket_id = 'note-images' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY "note-images: atualizar na própria pasta" ON storage.objects
    FOR UPDATE TO authenticated
    USING (bucket_id = 'note-images' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY "note-images: apagar da própria pasta" ON storage.objects
    FOR DELETE TO authenticated
    USING (bucket_id = 'note-images' AND (storage.foldername(name))[1] = auth.uid()::text);

-- Leitura: bucket público dispensa policy de SELECT para as URLs públicas.
