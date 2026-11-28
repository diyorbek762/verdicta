CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS public.real_cases (
  id text PRIMARY KEY,
  category text NOT NULL CHECK (category IN ('ijara', 'mehnat', 'kredit', 'boshqa')),
  risk_tags text[] NOT NULL DEFAULT '{}',
  title_uz text NOT NULL,
  story_uz text NOT NULL,
  loss_amount text,
  source_name text NOT NULL,
  source_url text NOT NULL,
  embedding vector(768),
  is_verified boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS real_cases_risk_tags_idx ON public.real_cases USING gin (risk_tags);
CREATE INDEX IF NOT EXISTS real_cases_embedding_idx ON public.real_cases USING hnsw (embedding vector_cosine_ops);

ALTER TABLE public.real_cases ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can read verified real cases" ON public.real_cases;
CREATE POLICY "Public can read verified real cases"
  ON public.real_cases FOR SELECT
  TO anon, authenticated
  USING (is_verified = true);

CREATE OR REPLACE FUNCTION public.match_real_cases (
  query_embedding vector(768),
  query_tags text[],
  match_count int DEFAULT 3
)
RETURNS TABLE (
  id text,
  title_uz text,
  story_uz text,
  loss_amount text,
  source_name text,
  source_url text,
  risk_tags text[],
  similarity float
)
LANGUAGE sql STABLE
AS $$
  SELECT
    c.id,
    c.title_uz,
    c.story_uz,
    c.loss_amount,
    c.source_name,
    c.source_url,
    c.risk_tags,
    CASE WHEN c.embedding IS NULL THEN 0::float
         ELSE 1 - (c.embedding <=> query_embedding)
    END AS similarity
  FROM public.real_cases AS c
  WHERE c.is_verified = true
    AND (
      c.risk_tags && query_tags
      OR (c.embedding IS NOT NULL AND 1 - (c.embedding <=> query_embedding) >= 0.58)
    )
  ORDER BY
    (c.risk_tags && query_tags) DESC,
    similarity DESC
  LIMIT GREATEST(match_count, 0);
$$;