-- Optional pgvector RPC helpers for `public.syllabus_topic_embeddings`
-- Run in Supabase SQL Editor to enable server-side HNSW similarity search
-- across `jee_mains` using `syllabus_topic_embeddings` vectors.

CREATE OR REPLACE FUNCTION public.match_questions_by_topic_embedding(
  query_embedding VECTOR(384),
  match_count INT DEFAULT 30,
  filter_subject TEXT DEFAULT NULL,
  filter_chapter TEXT DEFAULT NULL
)
RETURNS SETOF public.jee_mains
LANGUAGE sql
STABLE
AS $$
  SELECT q.*
  FROM public.jee_mains q
  WHERE q.embedding IS NOT NULL
    AND q.correct_option IS NOT NULL
    AND (filter_subject IS NULL OR LOWER(q.subject) = LOWER(filter_subject))
    AND (filter_chapter IS NULL OR q.chapter = filter_chapter)
  ORDER BY q.embedding <=> query_embedding
  LIMIT GREATEST(1, LEAST(match_count, 100));
$$;

CREATE OR REPLACE FUNCTION public.match_syllabus_topic_for_embedding(
  question_embedding VECTOR(384),
  filter_subject TEXT DEFAULT NULL,
  filter_chapter TEXT DEFAULT NULL,
  match_count INT DEFAULT 3
)
RETURNS TABLE (
  id TEXT,
  subject TEXT,
  chapter TEXT,
  topic_name TEXT,
  description TEXT,
  similarity FLOAT
)
LANGUAGE sql
STABLE
AS $$
  SELECT
    t.id,
    t.subject,
    t.chapter,
    t.topic_name,
    t.description,
    1 - (t.embedding <=> question_embedding) AS similarity
  FROM public.syllabus_topic_embeddings t
  WHERE t.embedding IS NOT NULL
    AND (filter_subject IS NULL OR LOWER(t.subject) = LOWER(filter_subject))
    AND (filter_chapter IS NULL OR LOWER(t.chapter) = LOWER(filter_chapter))
  ORDER BY t.embedding <=> question_embedding
  LIMIT GREATEST(1, LEAST(match_count, 20));
$$;

GRANT EXECUTE ON FUNCTION public.match_questions_by_topic_embedding(VECTOR(384), INT, TEXT, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.match_syllabus_topic_for_embedding(VECTOR(384), TEXT, TEXT, INT) TO authenticated, service_role;
