-- Stage 10 backup seed for test account B.
-- Replace the email below with the test account B email, then run once BEFORE changing/deleting the selected memo.
-- The chosen memo is one of B's seeded virtual notes. The copy is private to the server/service_role.

WITH test_b AS (
  SELECT id AS owner_id
  FROM auth.users
  WHERE lower(email) = lower('REPLACE_WITH_TEST_ACCOUNT_B_EMAIL')
),
target AS (
  SELECT
    n.public_id,
    n.owner_id,
    n.title,
    n.content
  FROM public.training_notes AS n
  JOIN test_b AS b ON b.owner_id = n.owner_id
  WHERE n.title IN ('과제', '포트폴리오', '아침 리추얼', '훈련 행정 자료')
  ORDER BY CASE n.title
    WHEN '과제' THEN 1
    WHEN '포트폴리오' THEN 2
    WHEN '아침 리추얼' THEN 3
    WHEN '훈련 행정 자료' THEN 4
    ELSE 5
  END, n.created_at ASC
  LIMIT 1
),
inserted AS (
  INSERT INTO public.training_note_recovery_backups (
    source_note_public_id, owner_id, title, content, content_sha256
  )
  SELECT
    t.public_id,
    t.owner_id,
    t.title,
    t.content,
    encode(extensions.digest(convert_to(
      t.public_id::text || E'\n' ||
      t.owner_id::text || E'\n' ||
      t.title || E'\n' ||
      t.content,
      'UTF8'
    ), 'sha256'), 'hex')
  FROM target AS t
  ON CONFLICT (source_note_public_id, owner_id) DO NOTHING
  RETURNING backup_id, source_note_public_id, owner_id, title, content_sha256, created_at
)
SELECT
  backup_id,
  source_note_public_id,
  owner_id,
  title,
  content_sha256,
  created_at
FROM inserted
UNION ALL
SELECT
  b.backup_id,
  b.source_note_public_id,
  b.owner_id,
  b.title,
  b.content_sha256,
  b.created_at
FROM public.training_note_recovery_backups AS b
JOIN target AS t
  ON t.public_id = b.source_note_public_id
 AND t.owner_id = b.owner_id
WHERE NOT EXISTS (SELECT 1 FROM inserted);
