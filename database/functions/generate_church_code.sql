-- ============================================================
-- functions/generate_church_code.sql
-- Generate a unique, human-friendly 6-character church code
-- Format: 3 letters + 3 numbers, e.g. GRC123
-- ============================================================

CREATE OR REPLACE FUNCTION public.generate_church_code()
RETURNS TEXT AS $$
DECLARE
  chars TEXT := 'ABCDEFGHJKLMNPQRSTUVWXYZ'; -- No I, O to avoid confusion
  digits TEXT := '23456789';                   -- No 0, 1 to avoid confusion
  code TEXT;
  attempts INT := 0;
BEGIN
  LOOP
    -- Generate 3 random letters + 3 random digits
    code := CONCAT(
      SUBSTRING(chars, (FLOOR(RANDOM() * LENGTH(chars)) + 1)::INT, 1),
      SUBSTRING(chars, (FLOOR(RANDOM() * LENGTH(chars)) + 1)::INT, 1),
      SUBSTRING(chars, (FLOOR(RANDOM() * LENGTH(chars)) + 1)::INT, 1),
      SUBSTRING(digits, (FLOOR(RANDOM() * LENGTH(digits)) + 1)::INT, 1),
      SUBSTRING(digits, (FLOOR(RANDOM() * LENGTH(digits)) + 1)::INT, 1),
      SUBSTRING(digits, (FLOOR(RANDOM() * LENGTH(digits)) + 1)::INT, 1)
    );

    -- Check uniqueness (organizations.church_code AND invitations.code)
    IF NOT EXISTS (SELECT 1 FROM public.organizations WHERE church_code = code)
    AND NOT EXISTS (SELECT 1 FROM public.invitations WHERE code = code) THEN
      RETURN code;
    END IF;

    attempts := attempts + 1;
    IF attempts > 100 THEN
      RAISE EXCEPTION 'Could not generate unique church code after 100 attempts';
    END IF;
  END LOOP;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Generate a URL-safe slug from org name
CREATE OR REPLACE FUNCTION public.generate_org_slug(org_name TEXT)
RETURNS TEXT AS $$
DECLARE
  base_slug TEXT;
  final_slug TEXT;
  counter INT := 0;
BEGIN
  -- Convert to lowercase, replace spaces/special chars with hyphens
  base_slug := LOWER(REGEXP_REPLACE(
    REGEXP_REPLACE(unaccent(org_name), '[^a-zA-Z0-9\s-]', '', 'g'),
    '\s+', '-', 'g'
  ));

  -- Trim leading/trailing hyphens
  base_slug := TRIM(BOTH '-' FROM base_slug);

  -- Truncate to 50 chars
  base_slug := LEFT(base_slug, 50);

  final_slug := base_slug;

  -- Ensure uniqueness
  WHILE EXISTS (SELECT 1 FROM public.organizations WHERE slug = final_slug) LOOP
    counter := counter + 1;
    final_slug := base_slug || '-' || counter;
  END LOOP;

  RETURN final_slug;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

COMMENT ON FUNCTION public.generate_church_code() IS 'Generates a unique 6-char alphanumeric church/invite code. Called by backend when creating org or invite.';
COMMENT ON FUNCTION public.generate_org_slug(TEXT) IS 'Generates a unique URL-safe slug from org name.';
