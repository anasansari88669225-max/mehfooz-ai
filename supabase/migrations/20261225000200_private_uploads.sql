-- Only the server's S3 credentials can access these buckets.
-- No anon/authenticated storage.objects policies are added.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
    ('mehfooz-photos', 'mehfooz-photos', false, 5242880,
        ARRAY['image/jpeg','image/jpg','image/png','image/webp']),
    ('mehfooz-audio', 'mehfooz-audio', false, 8388608,
        ARRAY['audio/wav','audio/wave','audio/x-wav','audio/vnd.wave','audio/mpeg','audio/mp3',
              'audio/webm','audio/ogg','application/ogg','audio/mp4','audio/m4a','audio/x-m4a',
              'audio/flac','audio/x-flac'])
ON CONFLICT (id) DO UPDATE
SET public = false, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;
