-- =============================================================================
-- Chess Arena: Isolated Swiss + Championship Final Tournament Mode Migration
-- Completely separate from existing chess_rooms table/policies.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Core Tables
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.tournaments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_code VARCHAR(8) UNIQUE NOT NULL,
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 80),
  host_id UUID NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'waiting_room'
    CHECK (status IN (
      'waiting_room',
      'ready_to_start',
      'in_progress',
      'round_completed',
      'final_in_progress',
      'completed',
      'cancelled'
    )),
  phase VARCHAR(20) NOT NULL DEFAULT 'lobby'
    CHECK (phase IN ('lobby', 'swiss', 'playoff', 'final', 'completed', 'cancelled')),
  participant_limit INTEGER NOT NULL DEFAULT 12 CHECK (participant_limit BETWEEN 4 AND 12),
  time_control_id VARCHAR(20) NOT NULL DEFAULT '5|3',
  time_control INTEGER NOT NULL DEFAULT 300 CHECK (time_control IN (0, 180, 300, 600)),
  increment INTEGER NOT NULL DEFAULT 3 CHECK (increment IN (0, 3)),
  total_rounds INTEGER NOT NULL DEFAULT 3 CHECK (total_rounds BETWEEN 3 AND 4),
  current_round INTEGER NOT NULL DEFAULT 0,
  forfeit_grace_seconds INTEGER NOT NULL DEFAULT 60 CHECK (forfeit_grace_seconds >= 30),
  champion_player_id UUID,
  runner_up_player_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.tournament_players (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  player_id UUID NOT NULL,
  display_name TEXT NOT NULL CHECK (char_length(trim(display_name)) BETWEEN 1 AND 40),
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'left')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ready BOOLEAN NOT NULL DEFAULT FALSE,
  seed_rank INTEGER,
  bye_count INTEGER NOT NULL DEFAULT 0,
  final_rank INTEGER,
  UNIQUE (tournament_id, player_id)
);

-- Private secret-hash table: never directly readable by anon/authenticated clients
CREATE TABLE IF NOT EXISTS public.tournament_player_secrets (
  tournament_id UUID NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  player_id UUID NOT NULL,
  secret_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (tournament_id, player_id)
);

CREATE TABLE IF NOT EXISTS public.tournament_rounds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  round_number INTEGER NOT NULL,
  round_type VARCHAR(20) NOT NULL DEFAULT 'swiss' CHECK (round_type IN ('swiss', 'playoff', 'final')),
  status VARCHAR(20) NOT NULL DEFAULT 'in_progress' CHECK (status IN ('pending', 'in_progress', 'completed')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  UNIQUE (tournament_id, round_type, round_number)
);

CREATE TABLE IF NOT EXISTS public.tournament_byes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  round_id UUID NOT NULL REFERENCES public.tournament_rounds(id) ON DELETE CASCADE,
  player_id UUID NOT NULL,
  points_awarded NUMERIC(4,1) NOT NULL DEFAULT 1.0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (round_id),
  UNIQUE (round_id, player_id)
);

CREATE TABLE IF NOT EXISTS public.tournament_matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  round_id UUID NOT NULL REFERENCES public.tournament_rounds(id) ON DELETE CASCADE,
  board_number INTEGER NOT NULL DEFAULT 1,
  match_type VARCHAR(20) NOT NULL DEFAULT 'swiss' CHECK (match_type IN ('swiss', 'playoff', 'final')),
  tiebreak_attempt INTEGER NOT NULL DEFAULT 1,
  white_player_id UUID NOT NULL,
  black_player_id UUID NOT NULL,
  result VARCHAR(20) CHECK (result IN ('white', 'black', 'draw')),
  result_reason VARCHAR(40) CHECK (
    result_reason IS NULL OR result_reason IN (
      'checkmate',
      'stalemate',
      'threefold_repetition',
      'insufficient_material',
      'fifty_moves',
      'resignation',
      'draw_agreed',
      'timeout',
      'disconnect_forfeit'
    )
  ),
  status VARCHAR(20) NOT NULL DEFAULT 'in_progress' CHECK (status IN ('pending', 'in_progress', 'completed')),
  game_state JSONB NOT NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  CHECK (white_player_id <> black_player_id),
  UNIQUE (round_id, board_number)
);

CREATE TABLE IF NOT EXISTS public.tournament_standings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  player_id UUID NOT NULL,
  points NUMERIC(5,1) NOT NULL DEFAULT 0,
  matches_played INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  draws INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  byes INTEGER NOT NULL DEFAULT 0,
  buchholz NUMERIC(6,1) NOT NULL DEFAULT 0,
  white_games INTEGER NOT NULL DEFAULT 0,
  black_games INTEGER NOT NULL DEFAULT 0,
  color_balance INTEGER NOT NULL DEFAULT 0,
  rank INTEGER NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tournament_id, player_id)
);

CREATE INDEX IF NOT EXISTS idx_tournaments_room_code ON public.tournaments(room_code);
CREATE INDEX IF NOT EXISTS idx_tournament_players_tid ON public.tournament_players(tournament_id);
CREATE INDEX IF NOT EXISTS idx_tournament_rounds_tid ON public.tournament_rounds(tournament_id);
CREATE INDEX IF NOT EXISTS idx_tournament_matches_tid ON public.tournament_matches(tournament_id);
CREATE INDEX IF NOT EXISTS idx_tournament_matches_rid ON public.tournament_matches(round_id);
CREATE INDEX IF NOT EXISTS idx_tournament_standings_tid ON public.tournament_standings(tournament_id);

-- -----------------------------------------------------------------------------
-- 2. Row Level Security & Direct-Access Lockdown
-- -----------------------------------------------------------------------------

ALTER TABLE public.tournaments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tournament_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tournament_player_secrets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tournament_rounds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tournament_byes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tournament_matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tournament_standings ENABLE ROW LEVEL SECURITY;

-- Deny all direct writes from client roles; all mutations go through SECURITY DEFINER RPCs
REVOKE ALL ON public.tournament_player_secrets FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.tournaments FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.tournament_players FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.tournament_rounds FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.tournament_byes FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.tournament_matches FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.tournament_standings FROM anon, authenticated;

-- Header-scoped authorization helper for direct SELECT queries
CREATE OR REPLACE FUNCTION public._hash_player_secret(p_secret TEXT)
RETURNS TEXT
LANGUAGE SQL
IMMUTABLE
STRICT
AS $$
  SELECT encode(sha256(convert_to(p_secret, 'UTF8')), 'hex');
$$;

CREATE OR REPLACE FUNCTION public._verify_player_secret(
  p_tournament_id UUID,
  p_player_id UUID,
  p_secret TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_hash TEXT;
BEGIN
  IF p_tournament_id IS NULL OR p_player_id IS NULL OR p_secret IS NULL OR length(p_secret) < 16 THEN
    RETURN FALSE;
  END IF;

  SELECT secret_hash INTO v_hash
  FROM public.tournament_player_secrets
  WHERE tournament_id = p_tournament_id AND player_id = p_player_id;

  IF v_hash IS NULL THEN
    RETURN FALSE;
  END IF;

  RETURN v_hash = public._hash_player_secret(p_secret);
END;
$$;

CREATE OR REPLACE FUNCTION public.has_tournament_read_access(p_tournament_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_headers JSONB;
  v_room_code TEXT;
  v_player_id UUID;
  v_player_secret TEXT;
  v_matches_code BOOLEAN;
BEGIN
  BEGIN
    v_headers := COALESCE(current_setting('request.headers', true), '{}')::jsonb;
  EXCEPTION WHEN OTHERS THEN
    v_headers := '{}'::jsonb;
  END;

  v_room_code := upper(trim(COALESCE(v_headers->>'x-tournament-code', '')));
  IF v_room_code <> '' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.tournaments
      WHERE id = p_tournament_id AND upper(room_code) = v_room_code
    ) INTO v_matches_code;
    IF v_matches_code THEN
      RETURN TRUE;
    END IF;
  END IF;

  BEGIN
    v_player_id := NULLIF(trim(COALESCE(v_headers->>'x-player-id', '')), '')::UUID;
  EXCEPTION WHEN OTHERS THEN
    v_player_id := NULL;
  END;
  v_player_secret := v_headers->>'x-player-secret';

  IF v_player_id IS NOT NULL AND v_player_secret IS NOT NULL THEN
    RETURN public._verify_player_secret(p_tournament_id, v_player_id, v_player_secret);
  END IF;

  RETURN FALSE;
END;
$$;

DROP POLICY IF EXISTS "Authorized tournament read" ON public.tournaments;
CREATE POLICY "Authorized tournament read" ON public.tournaments
  FOR SELECT USING (public.has_tournament_read_access(id));

DROP POLICY IF EXISTS "Authorized tournament players read" ON public.tournament_players;
CREATE POLICY "Authorized tournament players read" ON public.tournament_players
  FOR SELECT USING (public.has_tournament_read_access(tournament_id));

DROP POLICY IF EXISTS "Authorized tournament rounds read" ON public.tournament_rounds;
CREATE POLICY "Authorized tournament rounds read" ON public.tournament_rounds
  FOR SELECT USING (public.has_tournament_read_access(tournament_id));

DROP POLICY IF EXISTS "Authorized tournament byes read" ON public.tournament_byes;
CREATE POLICY "Authorized tournament byes read" ON public.tournament_byes
  FOR SELECT USING (public.has_tournament_read_access(tournament_id));

DROP POLICY IF EXISTS "Authorized tournament matches read" ON public.tournament_matches;
CREATE POLICY "Authorized tournament matches read" ON public.tournament_matches
  FOR SELECT USING (public.has_tournament_read_access(tournament_id));

DROP POLICY IF EXISTS "Authorized tournament standings read" ON public.tournament_standings;
CREATE POLICY "Authorized tournament standings read" ON public.tournament_standings
  FOR SELECT USING (public.has_tournament_read_access(tournament_id));

-- -----------------------------------------------------------------------------
-- 3. Internal Authoritative Tournament Engine Helpers (SECURITY DEFINER)
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public._generate_room_code()
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_chars CONSTANT TEXT := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code TEXT;
  v_i INTEGER;
  v_exists BOOLEAN;
BEGIN
  FOR v_attempt IN 1..30 LOOP
    v_code := '';
    FOR v_i IN 1..6 LOOP
      v_code := v_code || substr(v_chars, 1 + floor(random() * length(v_chars))::int, 1);
    END LOOP;
    SELECT EXISTS (SELECT 1 FROM public.tournaments WHERE room_code = v_code) INTO v_exists;
    IF NOT v_exists THEN
      RETURN v_code;
    END IF;
  END LOOP;
  RAISE EXCEPTION 'Unable to allocate unique room code';
END;
$$;

CREATE OR REPLACE FUNCTION public._initial_game_state(
  p_time_seconds INTEGER
)
RETURNS JSONB
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT jsonb_build_object(
    'fen', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    'turn', 'w',
    'ply', 0,
    'moves', '[]'::jsonb,
    'fenHistory', jsonb_build_array('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'),
    'drawOfferBy', NULL,
    'whiteTimeMs', p_time_seconds * 1000,
    'blackTimeMs', p_time_seconds * 1000,
    'lastMoveAt', NOW()
  );
$$;

-- Recompute authoritative Swiss standings (Swiss rounds ONLY; playoffs/final never overwrite Swiss points)
CREATE OR REPLACE FUNCTION public._recompute_standings_locked(p_tournament_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_player RECORD;
  v_rec RECORD;
BEGIN
  -- Ensure every active player has a standing row
  INSERT INTO public.tournament_standings (
    tournament_id, player_id, points, matches_played, wins, draws, losses, byes, buchholz, white_games, black_games, color_balance, rank
  )
  SELECT p_tournament_id, tp.player_id, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1
  FROM public.tournament_players tp
  WHERE tp.tournament_id = p_tournament_id AND tp.status = 'active'
  ON CONFLICT (tournament_id, player_id) DO NOTHING;

  -- Reset base metrics and aggregate completed Swiss matches & Swiss byes
  UPDATE public.tournament_standings ts
  SET
    wins = COALESCE(agg.wins, 0),
    draws = COALESCE(agg.draws, 0),
    losses = COALESCE(agg.losses, 0),
    matches_played = COALESCE(agg.matches_played, 0),
    byes = COALESCE(b_agg.byes, 0),
    points = COALESCE(agg.match_pts, 0) + COALESCE(b_agg.bye_pts, 0),
    white_games = COALESCE(agg.white_games, 0),
    black_games = COALESCE(agg.black_games, 0),
    color_balance = COALESCE(agg.white_games, 0) - COALESCE(agg.black_games, 0),
    updated_at = NOW()
  FROM (
    SELECT
      tp.player_id,
      COUNT(m.id) FILTER (
        WHERE m.status = 'completed' AND m.match_type = 'swiss'
      ) AS matches_played,
      COUNT(m.id) FILTER (
        WHERE m.status = 'completed' AND m.match_type = 'swiss'
          AND ((m.white_player_id = tp.player_id AND m.result = 'white')
            OR (m.black_player_id = tp.player_id AND m.result = 'black'))
      ) AS wins,
      COUNT(m.id) FILTER (
        WHERE m.status = 'completed' AND m.match_type = 'swiss' AND m.result = 'draw'
      ) AS draws,
      COUNT(m.id) FILTER (
        WHERE m.status = 'completed' AND m.match_type = 'swiss'
          AND ((m.white_player_id = tp.player_id AND m.result = 'black')
            OR (m.black_player_id = tp.player_id AND m.result = 'white'))
      ) AS losses,
      COALESCE(SUM(
        CASE
          WHEN m.status = 'completed' AND m.match_type = 'swiss' THEN
            CASE
              WHEN (m.white_player_id = tp.player_id AND m.result = 'white')
                OR (m.black_player_id = tp.player_id AND m.result = 'black') THEN 1.0
              WHEN m.result = 'draw' THEN 0.5
              ELSE 0.0
            END
          ELSE 0.0
        END
      ), 0.0) AS match_pts,
      COUNT(m.id) FILTER (
        WHERE m.match_type = 'swiss' AND m.white_player_id = tp.player_id
      ) AS white_games,
      COUNT(m.id) FILTER (
        WHERE m.match_type = 'swiss' AND m.black_player_id = tp.player_id
      ) AS black_games
    FROM public.tournament_players tp
    LEFT JOIN public.tournament_matches m
      ON m.tournament_id = tp.tournament_id
      AND m.match_type = 'swiss'
      AND (m.white_player_id = tp.player_id OR m.black_player_id = tp.player_id)
    WHERE tp.tournament_id = p_tournament_id AND tp.status = 'active'
    GROUP BY tp.player_id
  ) agg
  LEFT JOIN (
    SELECT
      tb.player_id,
      COUNT(*) AS byes,
      COALESCE(SUM(tb.points_awarded), 0.0) AS bye_pts
    FROM public.tournament_byes tb
    WHERE tb.tournament_id = p_tournament_id
    GROUP BY tb.player_id
  ) b_agg ON b_agg.player_id = agg.player_id
  WHERE ts.tournament_id = p_tournament_id AND ts.player_id = agg.player_id;

  -- Update bye_count mirror on tournament_players
  UPDATE public.tournament_players tp
  SET bye_count = COALESCE(ts.byes, 0)
  FROM public.tournament_standings ts
  WHERE ts.tournament_id = tp.tournament_id
    AND ts.player_id = tp.player_id
    AND tp.tournament_id = p_tournament_id;

  -- Compute Buchholz = sum of Swiss tournament points earned by played Swiss opponents
  UPDATE public.tournament_standings ts
  SET buchholz = COALESCE((
    SELECT SUM(opp_ts.points)
    FROM public.tournament_matches m
    JOIN public.tournament_standings opp_ts
      ON opp_ts.tournament_id = p_tournament_id
      AND opp_ts.player_id = CASE
        WHEN m.white_player_id = ts.player_id THEN m.black_player_id
        ELSE m.white_player_id
      END
    WHERE m.tournament_id = p_tournament_id
      AND m.match_type = 'swiss'
      AND m.status = 'completed'
      AND (m.white_player_id = ts.player_id OR m.black_player_id = ts.player_id)
  ), 0.0)
  WHERE ts.tournament_id = p_tournament_id;

  -- Assign deterministic Swiss ranks using Points -> Buchholz -> Head-to-Head -> Wins -> Black games -> Seed rank
  WITH ranked AS (
    SELECT
      ts.player_id,
      ROW_NUMBER() OVER (
        ORDER BY
          ts.points DESC,
          ts.buchholz DESC,
          COALESCE((
            SELECT SUM(
              CASE
                WHEN (m.white_player_id = ts.player_id AND m.result = 'white')
                  OR (m.black_player_id = ts.player_id AND m.result = 'black') THEN 1.0
                WHEN m.result = 'draw' THEN 0.5
                ELSE 0.0
              END
            )
            FROM public.tournament_matches m
            JOIN public.tournament_standings peer
              ON peer.tournament_id = p_tournament_id
              AND peer.points = ts.points
              AND peer.buchholz = ts.buchholz
              AND peer.player_id <> ts.player_id
            WHERE m.tournament_id = p_tournament_id
              AND m.match_type = 'swiss'
              AND m.status = 'completed'
              AND ((m.white_player_id = ts.player_id AND m.black_player_id = peer.player_id)
                OR (m.black_player_id = ts.player_id AND m.white_player_id = peer.player_id))
          ), 0.0) DESC,
          ts.wins DESC,
          ts.black_games DESC,
          COALESCE(tp.seed_rank, 9999) ASC,
          ts.player_id ASC
      ) AS rnk
    FROM public.tournament_standings ts
    JOIN public.tournament_players tp
      ON tp.tournament_id = ts.tournament_id AND tp.player_id = ts.player_id
    WHERE ts.tournament_id = p_tournament_id AND tp.status = 'active'
  )
  UPDATE public.tournament_standings ts
  SET rank = ranked.rnk
  FROM ranked
  WHERE ts.tournament_id = p_tournament_id AND ts.player_id = ranked.player_id;
END;
$$;

-- Exact branch-and-bound solver helper for Swiss round 2+ pairing (n <= 12)
CREATE OR REPLACE FUNCTION public._solve_swiss_matching(
  p_used BOOLEAN[],
  p_n INTEGER,
  p_points_x2 INTEGER[],
  p_rematch INTEGER[][],
  p_bal INTEGER[],
  p_last_color TEXT[],
  p_consec INTEGER[],
  p_curr_cost BIGINT,
  p_curr_pairs INTEGER[],
  INOUT best_cost BIGINT,
  INOUT best_pairs INTEGER[]
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_first INTEGER := 0;
  v_j INTEGER;
  v_k INTEGER;
  v_rematch_cnt INTEGER;
  v_sd INTEGER;
  v_cost_wb BIGINT;
  v_cost_bw BIGINT;
  v_pair_cost BIGINT;
  v_white INTEGER;
  v_black INTEGER;
  v_next_used BOOLEAN[];
  v_next_pairs INTEGER[];
  v_new_bal_w INTEGER;
  v_new_bal_b INTEGER;
BEGIN
  IF p_curr_cost >= best_cost THEN
    RETURN;
  END IF;

  FOR v_k IN 1..p_n LOOP
    IF NOT p_used[v_k] THEN
      v_first := v_k;
      EXIT;
    END IF;
  END LOOP;

  IF v_first = 0 THEN
    IF p_curr_cost < best_cost THEN
      best_cost := p_curr_cost;
      best_pairs := p_curr_pairs;
    END IF;
    RETURN;
  END IF;

  FOR v_j IN (v_first + 1)..p_n LOOP
    IF NOT p_used[v_j] THEN
      v_rematch_cnt := p_rematch[v_first][v_j];
      v_sd := p_points_x2[v_first] - p_points_x2[v_j];

      -- Cost with v_first = White, v_j = Black
      v_new_bal_w := p_bal[v_first] + 1;
      v_new_bal_b := p_bal[v_j] - 1;
      v_cost_wb :=
        (CASE WHEN abs(v_new_bal_w) >= 2 THEN 500 ELSE 0 END) +
        (CASE WHEN abs(v_new_bal_b) >= 2 THEN 500 ELSE 0 END) +
        (CASE WHEN p_last_color[v_first] = 'w' AND p_consec[v_first] >= 2 THEN 400 ELSE 0 END) +
        (CASE WHEN p_last_color[v_j] = 'b' AND p_consec[v_j] >= 2 THEN 400 ELSE 0 END) +
        (v_new_bal_w * v_new_bal_w + v_new_bal_b * v_new_bal_b) * 100 +
        (CASE WHEN p_last_color[v_first] = 'w' THEN 20 ELSE 0 END) +
        (CASE WHEN p_last_color[v_j] = 'b' THEN 20 ELSE 0 END);

      -- Cost with v_j = White, v_first = Black
      v_new_bal_w := p_bal[v_j] + 1;
      v_new_bal_b := p_bal[v_first] - 1;
      v_cost_bw :=
        (CASE WHEN abs(v_new_bal_w) >= 2 THEN 500 ELSE 0 END) +
        (CASE WHEN abs(v_new_bal_b) >= 2 THEN 500 ELSE 0 END) +
        (CASE WHEN p_last_color[v_j] = 'w' AND p_consec[v_j] >= 2 THEN 400 ELSE 0 END) +
        (CASE WHEN p_last_color[v_first] = 'b' AND p_consec[v_first] >= 2 THEN 400 ELSE 0 END) +
        (v_new_bal_w * v_new_bal_w + v_new_bal_b * v_new_bal_b) * 100 +
        (CASE WHEN p_last_color[v_j] = 'w' THEN 20 ELSE 0 END) +
        (CASE WHEN p_last_color[v_first] = 'b' THEN 20 ELSE 0 END) + 1; -- deterministic tie-break prefers higher-ranked first as White

      IF v_cost_wb <= v_cost_bw THEN
        v_white := v_first;
        v_black := v_j;
        v_pair_cost := v_rematch_cnt::bigint * 1000000000::bigint + (v_sd * v_sd)::bigint * 1000000::bigint + v_cost_wb;
      ELSE
        v_white := v_j;
        v_black := v_first;
        v_pair_cost := v_rematch_cnt::bigint * 1000000000::bigint + (v_sd * v_sd)::bigint * 1000000::bigint + v_cost_bw;
      END IF;

      IF p_curr_cost + v_pair_cost < best_cost THEN
        v_next_used := p_used;
        v_next_used[v_first] := TRUE;
        v_next_used[v_j] := TRUE;
        v_next_pairs := p_curr_pairs || ARRAY[v_white, v_black];

        SELECT * INTO best_cost, best_pairs
        FROM public._solve_swiss_matching(
          v_next_used,
          p_n,
          p_points_x2,
          p_rematch,
          p_bal,
          p_last_color,
          p_consec,
          p_curr_cost + v_pair_cost,
          v_next_pairs,
          best_cost,
          best_pairs
        );
      END IF;
    END IF;
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public._generate_swiss_round_locked(
  p_tournament_id UUID,
  p_round_number INTEGER
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_t RECORD;
  v_round_id UUID;
  v_pids UUID[];
  v_points_x2 INTEGER[];
  v_byes INTEGER[];
  v_bal INTEGER[];
  v_last_color TEXT[];
  v_consec INTEGER[];
  v_n INTEGER;
  v_i INTEGER;
  v_j INTEGER;
  v_rematch INTEGER[][];
  v_row INTEGER[];
  v_cnt INTEGER;
  v_used BOOLEAN[];
  v_best_cost BIGINT := 9000000000000000000::bigint;
  v_best_pairs INTEGER[] := ARRAY[]::INTEGER[];
  v_best_bye_idx INTEGER := 0;
  v_bye_cost BIGINT;
  v_cand_cost BIGINT;
  v_cand_pairs INTEGER[];
  v_m RECORD;
  v_lc TEXT;
  v_cc INTEGER;
  v_prev_color TEXT;
  v_board INTEGER := 1;
  v_w_idx INTEGER;
  v_b_idx INTEGER;
  v_init_gs JSONB;
BEGIN
  SELECT * INTO v_t FROM public.tournaments WHERE id = p_tournament_id;

  INSERT INTO public.tournament_rounds (tournament_id, round_number, round_type, status)
  VALUES (p_tournament_id, p_round_number, 'swiss', 'in_progress')
  RETURNING id INTO v_round_id;

  v_init_gs := public._initial_game_state(v_t.time_control);

  -- Ordered deterministic player list
  SELECT
    array_agg(tp.player_id ORDER BY COALESCE(ts.points, 0) DESC, COALESCE(ts.buchholz, 0) DESC, tp.seed_rank ASC, tp.player_id ASC),
    array_agg(ROUND(COALESCE(ts.points, 0) * 2)::int ORDER BY COALESCE(ts.points, 0) DESC, COALESCE(ts.buchholz, 0) DESC, tp.seed_rank ASC, tp.player_id ASC),
    array_agg(tp.bye_count ORDER BY COALESCE(ts.points, 0) DESC, COALESCE(ts.buchholz, 0) DESC, tp.seed_rank ASC, tp.player_id ASC),
    array_agg(COALESCE(ts.color_balance, 0) ORDER BY COALESCE(ts.points, 0) DESC, COALESCE(ts.buchholz, 0) DESC, tp.seed_rank ASC, tp.player_id ASC)
  INTO v_pids, v_points_x2, v_byes, v_bal
  FROM public.tournament_players tp
  LEFT JOIN public.tournament_standings ts
    ON ts.tournament_id = tp.tournament_id AND ts.player_id = tp.player_id
  WHERE tp.tournament_id = p_tournament_id AND tp.status = 'active';

  v_n := COALESCE(array_length(v_pids, 1), 0);
  IF v_n < 4 OR v_n > 12 THEN
    RAISE EXCEPTION 'Invalid active participant count: %', v_n;
  END IF;

  -- Round 1: pair directly by random seed_rank assigned once at tournament start
  IF p_round_number = 1 THEN
    IF (v_n % 2) = 1 THEN
      INSERT INTO public.tournament_byes (tournament_id, round_id, player_id, points_awarded)
      VALUES (p_tournament_id, v_round_id, v_pids[v_n], 1.0);
    END IF;

    v_i := 1;
    WHILE v_i + 1 <= v_n LOOP
      IF (v_board % 2) = 1 THEN
        v_w_idx := v_i;
        v_b_idx := v_i + 1;
      ELSE
        v_w_idx := v_i + 1;
        v_b_idx := v_i;
      END IF;

      INSERT INTO public.tournament_matches (
        tournament_id, round_id, board_number, match_type, tiebreak_attempt,
        white_player_id, black_player_id, status, game_state
      ) VALUES (
        p_tournament_id, v_round_id, v_board, 'swiss', 1,
        v_pids[v_w_idx], v_pids[v_b_idx], 'in_progress', v_init_gs
      );

      v_board := v_board + 1;
      v_i := v_i + 2;
    END LOOP;

    PERFORM public._recompute_standings_locked(p_tournament_id);
    RETURN v_round_id;
  END IF;

  -- Compute color streak & rematch matrix for Round 2+
  v_last_color := array_fill(''::text, ARRAY[v_n]);
  v_consec := array_fill(0, ARRAY[v_n]);

  FOR v_i IN 1..v_n LOOP
    v_lc := '';
    v_cc := 0;
    FOR v_m IN
      SELECT
        CASE WHEN m.white_player_id = v_pids[v_i] THEN 'w' ELSE 'b' END AS col
      FROM public.tournament_matches m
      JOIN public.tournament_rounds r ON r.id = m.round_id
      WHERE m.tournament_id = p_tournament_id
        AND m.match_type = 'swiss'
        AND (m.white_player_id = v_pids[v_i] OR m.black_player_id = v_pids[v_i])
      ORDER BY r.round_number DESC
    LOOP
      IF v_lc = '' THEN
        v_lc := v_m.col;
        v_cc := 1;
      ELSIF v_m.col = v_lc THEN
        v_cc := v_cc + 1;
      ELSE
        EXIT;
      END IF;
    END LOOP;
    v_last_color[v_i] := v_lc;
    v_consec[v_i] := v_cc;
  END LOOP;

  v_rematch := array_fill(0, ARRAY[v_n, v_n]);
  FOR v_i IN 1..v_n LOOP
    FOR v_j IN (v_i + 1)..v_n LOOP
      SELECT COUNT(*) INTO v_cnt
      FROM public.tournament_matches m
      WHERE m.tournament_id = p_tournament_id
        AND m.match_type = 'swiss'
        AND ((m.white_player_id = v_pids[v_i] AND m.black_player_id = v_pids[v_j])
          OR (m.white_player_id = v_pids[v_j] AND m.black_player_id = v_pids[v_i]));
      v_rematch[v_i][v_j] := v_cnt;
      v_rematch[v_j][v_i] := v_cnt;
    END LOOP;
  END LOOP;

  IF (v_n % 2) = 0 THEN
    v_used := array_fill(FALSE, ARRAY[v_n]);
    SELECT * INTO v_best_cost, v_best_pairs
    FROM public._solve_swiss_matching(
      v_used, v_n, v_points_x2, v_rematch, v_bal, v_last_color, v_consec,
      0::bigint, ARRAY[]::INTEGER[], v_best_cost, v_best_pairs
    );
  ELSE
    -- Try each player as bye recipient from lowest-ranked up so ties prefer lowest score
    FOR v_i IN REVERSE v_n..1 LOOP
      v_bye_cost :=
        v_byes[v_i]::bigint * 1000000000000::bigint +
        v_points_x2[v_i]::bigint * 2000000::bigint;

      IF v_bye_cost < v_best_cost THEN
        v_used := array_fill(FALSE, ARRAY[v_n]);
        v_used[v_i] := TRUE;
        v_cand_cost := v_best_cost;
        v_cand_pairs := ARRAY[]::INTEGER[];

        SELECT * INTO v_cand_cost, v_cand_pairs
        FROM public._solve_swiss_matching(
          v_used, v_n, v_points_x2, v_rematch, v_bal, v_last_color, v_consec,
          v_bye_cost, ARRAY[]::INTEGER[], v_cand_cost, v_cand_pairs
        );

        IF v_cand_cost < v_best_cost AND array_length(v_cand_pairs, 1) = (v_n - 1) THEN
          v_best_cost := v_cand_cost;
          v_best_pairs := v_cand_pairs;
          v_best_bye_idx := v_i;
        END IF;
      END IF;
    END LOOP;
  END IF;

  IF v_best_bye_idx > 0 THEN
    INSERT INTO public.tournament_byes (tournament_id, round_id, player_id, points_awarded)
    VALUES (p_tournament_id, v_round_id, v_pids[v_best_bye_idx], 1.0);
  END IF;

  v_i := 1;
  WHILE v_i <= COALESCE(array_length(v_best_pairs, 1), 0) LOOP
    v_w_idx := v_best_pairs[v_i];
    v_b_idx := v_best_pairs[v_i + 1];

    INSERT INTO public.tournament_matches (
      tournament_id, round_id, board_number, match_type, tiebreak_attempt,
      white_player_id, black_player_id, status, game_state
    ) VALUES (
      p_tournament_id, v_round_id, v_board, 'swiss', 1,
      v_pids[v_w_idx], v_pids[v_b_idx], 'in_progress', v_init_gs
    );

    v_board := v_board + 1;
    v_i := v_i + 2;
  END LOOP;

  PERFORM public._recompute_standings_locked(p_tournament_id);
  RETURN v_round_id;
END;
$$;

-- Determine playoff contenders or top-2 finalists after Swiss rounds
CREATE OR REPLACE FUNCTION public._resolve_post_swiss_locked(p_tournament_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_t RECORD;
  v_pids UUID[];
  v_pts NUMERIC[];
  v_bh NUMERIC[];
  v_n INTEGER;
  v_cutoff_pts NUMERIC;
  v_cutoff_bh NUMERIC;
  v_tied UUID[];
  v_locked_f1 UUID := NULL;
  v_h2h_wins NUMERIC[];
  v_round_id UUID;
  v_init_gs JSONB;
  v_i INTEGER;
  v_j INTEGER;
  v_board INTEGER := 1;
  v_cnt INTEGER;
  v_all_played BOOLEAN := TRUE;
  v_distinct_h2h INTEGER;
  v_max_h2h NUMERIC;
  v_second_h2h NUMERIC;
BEGIN
  SELECT * INTO v_t FROM public.tournaments WHERE id = p_tournament_id;
  v_init_gs := public._initial_game_state(v_t.time_control);

  SELECT
    array_agg(ts.player_id ORDER BY ts.points DESC, ts.buchholz DESC, tp.seed_rank ASC, ts.player_id ASC),
    array_agg(ts.points ORDER BY ts.points DESC, ts.buchholz DESC, tp.seed_rank ASC, ts.player_id ASC),
    array_agg(ts.buchholz ORDER BY ts.points DESC, ts.buchholz DESC, tp.seed_rank ASC, ts.player_id ASC)
  INTO v_pids, v_pts, v_bh
  FROM public.tournament_standings ts
  JOIN public.tournament_players tp ON tp.tournament_id = ts.tournament_id AND tp.player_id = ts.player_id
  WHERE ts.tournament_id = p_tournament_id AND tp.status = 'active';

  v_n := array_length(v_pids, 1);

  -- Check boundary at rank 2 (index 2)
  v_cutoff_pts := v_pts[2];
  v_cutoff_bh := v_bh[2];

  -- Collect all players tied on (points, buchholz) with the 2nd place boundary
  SELECT array_agg(v_pids[idx] ORDER BY idx)
  INTO v_tied
  FROM generate_subscripts(v_pids, 1) AS idx
  WHERE v_pts[idx] = v_cutoff_pts AND v_bh[idx] = v_cutoff_bh;

  -- Check if 1st place is strictly ahead of the boundary tie group
  IF v_pts[1] > v_cutoff_pts OR (v_pts[1] = v_cutoff_pts AND v_bh[1] > v_cutoff_bh) THEN
    v_locked_f1 := v_pids[1];
  END IF;

  -- Case A: No boundary tie (e.g., #1 and #2 strictly ahead, or #1 and #2 are the ONLY two in top group)
  IF array_length(v_tied, 1) = 1 OR (v_locked_f1 IS NULL AND array_length(v_tied, 1) = 2) THEN
    INSERT INTO public.tournament_rounds (tournament_id, round_number, round_type, status)
    VALUES (p_tournament_id, 1, 'final', 'in_progress')
    RETURNING id INTO v_round_id;

    INSERT INTO public.tournament_matches (
      tournament_id, round_id, board_number, match_type, tiebreak_attempt,
      white_player_id, black_player_id, status, game_state
    ) VALUES (
      p_tournament_id, v_round_id, 1, 'final', 1,
      v_pids[1], v_pids[2], 'in_progress', v_init_gs
    );

    UPDATE public.tournaments
    SET phase = 'final', status = 'final_in_progress', updated_at = NOW()
    WHERE id = p_tournament_id;
    RETURN;
  END IF;

  -- Case B: Head-to-head check inside v_tied (only resolves if all pairs in v_tied played each other and H2H separates clearly)
  IF array_length(v_tied, 1) = 2 AND v_locked_f1 IS NOT NULL THEN
    -- Check if the two players tied for #2 played each other in Swiss
    SELECT
      CASE
        WHEN m.result = 'white' AND m.white_player_id = v_tied[1] THEN 1
        WHEN m.result = 'black' AND m.black_player_id = v_tied[1] THEN 1
        WHEN m.result = 'white' AND m.white_player_id = v_tied[2] THEN 2
        WHEN m.result = 'black' AND m.black_player_id = v_tied[2] THEN 2
        ELSE 0
      END
    INTO v_cnt
    FROM public.tournament_matches m
    WHERE m.tournament_id = p_tournament_id
      AND m.match_type = 'swiss'
      AND m.status = 'completed'
      AND ((m.white_player_id = v_tied[1] AND m.black_player_id = v_tied[2])
        OR (m.white_player_id = v_tied[2] AND m.black_player_id = v_tied[1]))
    LIMIT 1;

    IF COALESCE(v_cnt, 0) IN (1, 2) THEN
      INSERT INTO public.tournament_rounds (tournament_id, round_number, round_type, status)
      VALUES (p_tournament_id, 1, 'final', 'in_progress')
      RETURNING id INTO v_round_id;

      INSERT INTO public.tournament_matches (
        tournament_id, round_id, board_number, match_type, tiebreak_attempt,
        white_player_id, black_player_id, status, game_state
      ) VALUES (
        p_tournament_id, v_round_id, 1, 'final', 1,
        v_locked_f1, v_tied[v_cnt], 'in_progress', v_init_gs
      );

      UPDATE public.tournaments
      SET phase = 'final', status = 'final_in_progress', updated_at = NOW()
      WHERE id = p_tournament_id;
      RETURN;
    END IF;
  END IF;

  -- Trigger Playoff round!
  -- If 2 contenders -> 1 match. If 3+ contenders -> round-robin match(es) among v_tied.
  INSERT INTO public.tournament_rounds (tournament_id, round_number, round_type, status)
  VALUES (p_tournament_id, 1, 'playoff', 'in_progress')
  RETURNING id INTO v_round_id;

  IF array_length(v_tied, 1) = 2 THEN
    INSERT INTO public.tournament_matches (
      tournament_id, round_id, board_number, match_type, tiebreak_attempt,
      white_player_id, black_player_id, status, game_state
    ) VALUES (
      p_tournament_id, v_round_id, 1, 'playoff', 1,
      v_tied[1], v_tied[2], 'in_progress', v_init_gs
    );
  ELSE
    -- 3 players -> mini round-robin (tiebreak_attempt = 101); 4+ -> simultaneous bracket (tiebreak_attempt = 1)
    v_i := 1;
    WHILE v_i + 1 <= array_length(v_tied, 1) LOOP
      INSERT INTO public.tournament_matches (
        tournament_id, round_id, board_number, match_type, tiebreak_attempt,
        white_player_id, black_player_id, status, game_state
      ) VALUES (
        p_tournament_id, v_round_id, v_board, 'playoff',
        CASE WHEN array_length(v_tied, 1) = 3 THEN 101 ELSE 1 END,
        v_tied[v_i], v_tied[v_i + 1], 'in_progress', v_init_gs
      );
      v_board := v_board + 1;
      v_i := v_i + 2;
    END LOOP;
  END IF;

  UPDATE public.tournaments
  SET phase = 'playoff', status = 'in_progress', updated_at = NOW()
  WHERE id = p_tournament_id;
END;
$$;

-- Advance tournament atomically after a match completes (caller must hold FOR UPDATE lock on tournaments)
CREATE OR REPLACE FUNCTION public._advance_tournament_locked(p_tournament_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_t RECORD;
  v_latest_round RECORD;
  v_unresolved INTEGER;
  v_latest_match RECORD;
  v_champion UUID;
  v_runner_up UUID;
  v_playoff_contenders UUID[];
  v_unplayed_pair RECORD;
  v_next_round_num INTEGER;
  v_new_round_id UUID;
  v_init_gs JSONB;
  v_locked_f1 UUID;
  v_top1 UUID;
  v_top2 UUID;
  v_tied_top UUID[];
  v_p1_pts NUMERIC;
  v_p2_pts NUMERIC;
  v_p3_pts NUMERIC;
  v_rank_counter INTEGER := 3;
  v_rem RECORD;
  v_attempt INTEGER;
  v_drawn_cnt INTEGER;
  v_dm RECORD;
  v_board INTEGER;
  v_remaining UUID[];
  v_i INTEGER;
BEGIN
  SELECT * INTO v_t FROM public.tournaments WHERE id = p_tournament_id;
  PERFORM public._recompute_standings_locked(p_tournament_id);

  IF v_t.phase IN ('completed', 'cancelled', 'lobby') THEN
    RETURN;
  END IF;

  SELECT * INTO v_latest_round
  FROM public.tournament_rounds
  WHERE tournament_id = p_tournament_id
  ORDER BY
    CASE round_type WHEN 'swiss' THEN 1 WHEN 'playoff' THEN 2 WHEN 'final' THEN 3 END DESC,
    round_number DESC
  LIMIT 1;

  IF v_latest_round.id IS NULL THEN
    RETURN;
  END IF;

  SELECT COUNT(*) INTO v_unresolved
  FROM public.tournament_matches
  WHERE round_id = v_latest_round.id AND status <> 'completed';

  -- Critical fairness invariant: do NOT advance while ANY match in current round is unresolved
  IF v_unresolved > 0 THEN
    RETURN;
  END IF;

  UPDATE public.tournament_rounds
  SET status = 'completed', completed_at = COALESCE(completed_at, NOW())
  WHERE id = v_latest_round.id;

  v_init_gs := public._initial_game_state(v_t.time_control);

  -- 1. Swiss Phase Progression
  IF v_t.phase = 'swiss' THEN
    IF v_t.current_round < v_t.total_rounds THEN
      PERFORM public._generate_swiss_round_locked(p_tournament_id, v_t.current_round + 1);
      UPDATE public.tournaments
      SET current_round = v_t.current_round + 1, status = 'in_progress', updated_at = NOW()
      WHERE id = p_tournament_id;
    ELSE
      PERFORM public._resolve_post_swiss_locked(p_tournament_id);
    END IF;
    RETURN;
  END IF;

  -- 2. Playoff Phase Progression
  IF v_t.phase = 'playoff' THEN
    -- Distinct contenders involved in playoff
    SELECT array_agg(DISTINCT pid ORDER BY pid)
    INTO v_playoff_contenders
    FROM (
      SELECT white_player_id AS pid FROM public.tournament_matches WHERE tournament_id = p_tournament_id AND match_type = 'playoff'
      UNION
      SELECT black_player_id AS pid FROM public.tournament_matches WHERE tournament_id = p_tournament_id AND match_type = 'playoff'
    ) sub;

    -- Also add any Swiss player tied on the exact same (points, buchholz) if 3+ way tie where 1 rested in round 1
    SELECT array_agg(ts.player_id ORDER BY ts.points DESC, ts.buchholz DESC, tp.seed_rank ASC)
    INTO v_playoff_contenders
    FROM public.tournament_standings ts
    JOIN public.tournament_players tp ON tp.tournament_id = ts.tournament_id AND tp.player_id = ts.player_id
    WHERE ts.tournament_id = p_tournament_id
      AND tp.status = 'active'
      AND (ts.points, ts.buchholz) = (
        SELECT ts2.points, ts2.buchholz
        FROM public.tournament_standings ts2
        WHERE ts2.tournament_id = p_tournament_id
        ORDER BY ts2.points DESC, ts2.buchholz DESC
        OFFSET 1 LIMIT 1
      );

    -- Check if #1 Swiss player is strictly ahead of playoff group
    SELECT ts.player_id INTO v_locked_f1
    FROM public.tournament_standings ts
    WHERE ts.tournament_id = p_tournament_id
    ORDER BY ts.points DESC, ts.buchholz DESC, ts.rank ASC
    LIMIT 1;

    IF v_locked_f1 = ANY(v_playoff_contenders) THEN
      v_locked_f1 := NULL;
    END IF;

    IF array_length(v_playoff_contenders, 1) = 2 THEN
      SELECT * INTO v_latest_match
      FROM public.tournament_matches
      WHERE round_id = v_latest_round.id
      LIMIT 1;

      IF v_latest_match.result = 'draw' THEN
        v_next_round_num := v_latest_round.round_number + 1;
        INSERT INTO public.tournament_rounds (tournament_id, round_number, round_type, status)
        VALUES (p_tournament_id, v_next_round_num, 'playoff', 'in_progress')
        RETURNING id INTO v_new_round_id;

        INSERT INTO public.tournament_matches (
          tournament_id, round_id, board_number, match_type, tiebreak_attempt,
          white_player_id, black_player_id, status, game_state
        ) VALUES (
          p_tournament_id, v_new_round_id, 1, 'playoff', v_latest_match.tiebreak_attempt + 1,
          v_latest_match.black_player_id, v_latest_match.white_player_id, 'in_progress', v_init_gs
        );
        RETURN;
      ELSE
        v_top2 := CASE WHEN v_latest_match.result = 'white' THEN v_latest_match.white_player_id ELSE v_latest_match.black_player_id END;
        v_top1 := v_locked_f1;

        INSERT INTO public.tournament_rounds (tournament_id, round_number, round_type, status)
        VALUES (p_tournament_id, 1, 'final', 'in_progress')
        RETURNING id INTO v_new_round_id;

        INSERT INTO public.tournament_matches (
          tournament_id, round_id, board_number, match_type, tiebreak_attempt,
          white_player_id, black_player_id, status, game_state
        ) VALUES (
          p_tournament_id, v_new_round_id, 1, 'final', 1,
          v_top1, v_top2, 'in_progress', v_init_gs
        );

        UPDATE public.tournaments
        SET phase = 'final', status = 'final_in_progress', updated_at = NOW()
        WHERE id = p_tournament_id;
        RETURN;
      END IF;
    ELSE
      SELECT COALESCE(MAX(tiebreak_attempt), 1) INTO v_attempt
      FROM public.tournament_matches
      WHERE round_id = v_latest_round.id;

      -- Bracket elimination phase for 4+ tied players (tiebreak_attempt < 100)
      IF v_attempt < 100 THEN
        SELECT COUNT(*) INTO v_drawn_cnt
        FROM public.tournament_matches
        WHERE round_id = v_latest_round.id AND result = 'draw';

        IF v_drawn_cnt > 0 THEN
          v_next_round_num := v_latest_round.round_number + 1;
          INSERT INTO public.tournament_rounds (tournament_id, round_number, round_type, status)
          VALUES (p_tournament_id, v_next_round_num, 'playoff', 'in_progress')
          RETURNING id INTO v_new_round_id;

          v_board := 1;
          FOR v_dm IN
            SELECT * FROM public.tournament_matches
            WHERE round_id = v_latest_round.id AND result = 'draw'
            ORDER BY board_number ASC
          LOOP
            INSERT INTO public.tournament_matches (
              tournament_id, round_id, board_number, match_type, tiebreak_attempt,
              white_player_id, black_player_id, status, game_state
            ) VALUES (
              p_tournament_id, v_new_round_id, v_board, 'playoff', v_attempt + 1,
              v_dm.black_player_id, v_dm.white_player_id, 'in_progress', v_init_gs
            );
            v_board := v_board + 1;
          END LOOP;
          RETURN;
        END IF;

        -- Compute remaining contenders not eliminated in bracket matches (< 100)
        SELECT array_agg(pid ORDER BY idx)
        INTO v_remaining
        FROM unnest(v_playoff_contenders) WITH ORDINALITY AS t(pid, idx)
        WHERE NOT EXISTS (
          SELECT 1 FROM public.tournament_matches m
          WHERE m.tournament_id = p_tournament_id
            AND m.match_type = 'playoff'
            AND m.tiebreak_attempt < 100
            AND m.status = 'completed'
            AND ((m.result = 'white' AND m.black_player_id = t.pid)
              OR (m.result = 'black' AND m.white_player_id = t.pid))
        );

        IF v_locked_f1 IS NOT NULL AND array_length(v_remaining, 1) = 1 THEN
          INSERT INTO public.tournament_rounds (tournament_id, round_number, round_type, status)
          VALUES (p_tournament_id, 1, 'final', 'in_progress')
          RETURNING id INTO v_new_round_id;
          INSERT INTO public.tournament_matches (
            tournament_id, round_id, board_number, match_type, tiebreak_attempt,
            white_player_id, black_player_id, status, game_state
          ) VALUES (
            p_tournament_id, v_new_round_id, 1, 'final', 1,
            v_locked_f1, v_remaining[1], 'in_progress', v_init_gs
          );
          UPDATE public.tournaments SET phase = 'final', status = 'final_in_progress', updated_at = NOW() WHERE id = p_tournament_id;
          RETURN;
        END IF;

        IF v_locked_f1 IS NULL AND array_length(v_remaining, 1) = 2 THEN
          INSERT INTO public.tournament_rounds (tournament_id, round_number, round_type, status)
          VALUES (p_tournament_id, 1, 'final', 'in_progress')
          RETURNING id INTO v_new_round_id;
          INSERT INTO public.tournament_matches (
            tournament_id, round_id, board_number, match_type, tiebreak_attempt,
            white_player_id, black_player_id, status, game_state
          ) VALUES (
            p_tournament_id, v_new_round_id, 1, 'final', 1,
            v_remaining[1], v_remaining[2], 'in_progress', v_init_gs
          );
          UPDATE public.tournaments SET phase = 'final', status = 'final_in_progress', updated_at = NOW() WHERE id = p_tournament_id;
          RETURN;
        END IF;

        IF array_length(v_remaining, 1) >= 4 OR (v_locked_f1 IS NOT NULL AND array_length(v_remaining, 1) = 2) THEN
          v_next_round_num := v_latest_round.round_number + 1;
          INSERT INTO public.tournament_rounds (tournament_id, round_number, round_type, status)
          VALUES (p_tournament_id, v_next_round_num, 'playoff', 'in_progress')
          RETURNING id INTO v_new_round_id;
          v_board := 1;
          v_i := 1;
          WHILE v_i + 1 <= array_length(v_remaining, 1) LOOP
            INSERT INTO public.tournament_matches (
              tournament_id, round_id, board_number, match_type, tiebreak_attempt,
              white_player_id, black_player_id, status, game_state
            ) VALUES (
              p_tournament_id, v_new_round_id, v_board, 'playoff', 1,
              v_remaining[v_i], v_remaining[v_i + 1], 'in_progress', v_init_gs
            );
            v_board := v_board + 1;
            v_i := v_i + 2;
          END LOOP;
          RETURN;
        END IF;

        -- 3 players remaining -> enter fair 3-player mini-round-robin (tiebreak_attempt = 101)
        v_next_round_num := v_latest_round.round_number + 1;
        INSERT INTO public.tournament_rounds (tournament_id, round_number, round_type, status)
        VALUES (p_tournament_id, v_next_round_num, 'playoff', 'in_progress')
        RETURNING id INTO v_new_round_id;
        INSERT INTO public.tournament_matches (
          tournament_id, round_id, board_number, match_type, tiebreak_attempt,
          white_player_id, black_player_id, status, game_state
        ) VALUES (
          p_tournament_id, v_new_round_id, 1, 'playoff', 101,
          v_remaining[1], v_remaining[2], 'in_progress', v_init_gs
        );
        RETURN;
      END IF;

      -- 3-player mini-round-robin phase (tiebreak_attempt >= 100)
      SELECT array_agg(pid ORDER BY idx)
      INTO v_remaining
      FROM unnest(v_playoff_contenders) WITH ORDINALITY AS t(pid, idx)
      WHERE NOT EXISTS (
        SELECT 1 FROM public.tournament_matches m
        WHERE m.tournament_id = p_tournament_id
          AND m.match_type = 'playoff'
          AND m.tiebreak_attempt < 100
          AND m.status = 'completed'
          AND ((m.result = 'white' AND m.black_player_id = t.pid)
            OR (m.result = 'black' AND m.white_player_id = t.pid))
      );

      SELECT p1 AS w_id, p2 AS b_id
      INTO v_unplayed_pair
      FROM unnest(v_remaining) p1
      CROSS JOIN unnest(v_remaining) p2
      WHERE p1 < p2
        AND NOT EXISTS (
          SELECT 1 FROM public.tournament_matches m
          WHERE m.tournament_id = p_tournament_id
            AND m.match_type = 'playoff'
            AND m.tiebreak_attempt = v_attempt
            AND ((m.white_player_id = p1 AND m.black_player_id = p2)
              OR (m.white_player_id = p2 AND m.black_player_id = p1))
        )
      LIMIT 1;

      IF v_unplayed_pair.w_id IS NOT NULL THEN
        v_next_round_num := v_latest_round.round_number + 1;
        INSERT INTO public.tournament_rounds (tournament_id, round_number, round_type, status)
        VALUES (p_tournament_id, v_next_round_num, 'playoff', 'in_progress')
        RETURNING id INTO v_new_round_id;

        INSERT INTO public.tournament_matches (
          tournament_id, round_id, board_number, match_type, tiebreak_attempt,
          white_player_id, black_player_id, status, game_state
        ) VALUES (
          p_tournament_id, v_new_round_id, 1, 'playoff', v_attempt,
          v_unplayed_pair.w_id, v_unplayed_pair.b_id, 'in_progress', v_init_gs
        );
        RETURN;
      END IF;

      -- All pairs in this mini-RR cycle have played; evaluate playoff points
      WITH po_scores AS (
        SELECT
          pid,
          COALESCE(SUM(
            CASE
              WHEN (m.white_player_id = pid AND m.result = 'white')
                OR (m.black_player_id = pid AND m.result = 'black') THEN 1.0
              WHEN m.result = 'draw' THEN 0.5
              ELSE 0.0
            END
          ), 0.0) AS pts
        FROM unnest(v_remaining) pid
        LEFT JOIN public.tournament_matches m
          ON m.tournament_id = p_tournament_id AND m.match_type = 'playoff'
          AND m.tiebreak_attempt = v_attempt
          AND (m.white_player_id = pid OR m.black_player_id = pid)
        GROUP BY pid
        ORDER BY pts DESC, pid ASC
      )
      SELECT
        (SELECT pid FROM po_scores OFFSET 0 LIMIT 1),
        (SELECT pts FROM po_scores OFFSET 0 LIMIT 1),
        (SELECT pid FROM po_scores OFFSET 1 LIMIT 1),
        (SELECT pts FROM po_scores OFFSET 1 LIMIT 1),
        (SELECT pts FROM po_scores OFFSET 2 LIMIT 1)
      INTO v_top1, v_p1_pts, v_top2, v_p2_pts, v_p3_pts;

      IF v_locked_f1 IS NOT NULL THEN
        IF v_p1_pts > v_p2_pts THEN
          INSERT INTO public.tournament_rounds (tournament_id, round_number, round_type, status)
          VALUES (p_tournament_id, 1, 'final', 'in_progress')
          RETURNING id INTO v_new_round_id;

          INSERT INTO public.tournament_matches (
            tournament_id, round_id, board_number, match_type, tiebreak_attempt,
            white_player_id, black_player_id, status, game_state
          ) VALUES (
            p_tournament_id, v_new_round_id, 1, 'final', 1,
            v_locked_f1, v_top1, 'in_progress', v_init_gs
          );

          UPDATE public.tournaments
          SET phase = 'final', status = 'final_in_progress', updated_at = NOW()
          WHERE id = p_tournament_id;
          RETURN;
        END IF;
      ELSE
        IF v_p2_pts > COALESCE(v_p3_pts, -1) THEN
          INSERT INTO public.tournament_rounds (tournament_id, round_number, round_type, status)
          VALUES (p_tournament_id, 1, 'final', 'in_progress')
          RETURNING id INTO v_new_round_id;

          INSERT INTO public.tournament_matches (
            tournament_id, round_id, board_number, match_type, tiebreak_attempt,
            white_player_id, black_player_id, status, game_state
          ) VALUES (
            p_tournament_id, v_new_round_id, 1, 'final', 1,
            v_top1, v_top2, 'in_progress', v_init_gs
          );

          UPDATE public.tournaments
          SET phase = 'final', status = 'final_in_progress', updated_at = NOW()
          WHERE id = p_tournament_id;
          RETURN;
        END IF;
      END IF;

      -- Still tied in mini-RR: start next cycle with reversed colors
      v_next_round_num := v_latest_round.round_number + 1;
      INSERT INTO public.tournament_rounds (tournament_id, round_number, round_type, status)
      VALUES (p_tournament_id, v_next_round_num, 'playoff', 'in_progress')
      RETURNING id INTO v_new_round_id;

      INSERT INTO public.tournament_matches (
        tournament_id, round_id, board_number, match_type, tiebreak_attempt,
        white_player_id, black_player_id, status, game_state
      ) VALUES (
        p_tournament_id, v_new_round_id, 1, 'playoff', v_attempt + 1,
        v_remaining[2], v_remaining[1], 'in_progress', v_init_gs
      );
      RETURN;
    END IF;
  END IF;

  -- 3. Championship Final Progression
  IF v_t.phase = 'final' THEN
    SELECT * INTO v_latest_match
    FROM public.tournament_matches
    WHERE round_id = v_latest_round.id
    LIMIT 1;

    IF v_latest_match.result = 'draw' THEN
      -- Drawn Final: automatic rematch with reversed colors!
      v_next_round_num := v_latest_round.round_number + 1;
      INSERT INTO public.tournament_rounds (tournament_id, round_number, round_type, status)
      VALUES (p_tournament_id, v_next_round_num, 'final', 'in_progress')
      RETURNING id INTO v_new_round_id;

      INSERT INTO public.tournament_matches (
        tournament_id, round_id, board_number, match_type, tiebreak_attempt,
        white_player_id, black_player_id, status, game_state
      ) VALUES (
        p_tournament_id, v_new_round_id, 1, 'final', v_latest_match.tiebreak_attempt + 1,
        v_latest_match.black_player_id, v_latest_match.white_player_id, 'in_progress', v_init_gs
      );
      RETURN;
    END IF;

    -- Decisive Championship Final Result!
    IF v_latest_match.result = 'white' THEN
      v_champion := v_latest_match.white_player_id;
      v_runner_up := v_latest_match.black_player_id;
    ELSE
      v_champion := v_latest_match.black_player_id;
      v_runner_up := v_latest_match.white_player_id;
    END IF;

    UPDATE public.tournament_players
    SET final_rank = 1
    WHERE tournament_id = p_tournament_id AND player_id = v_champion;

    UPDATE public.tournament_players
    SET final_rank = 2
    WHERE tournament_id = p_tournament_id AND player_id = v_runner_up;

    FOR v_rem IN
      SELECT ts.player_id
      FROM public.tournament_standings ts
      JOIN public.tournament_players tp ON tp.tournament_id = ts.tournament_id AND tp.player_id = ts.player_id
      WHERE ts.tournament_id = p_tournament_id
        AND tp.status = 'active'
        AND ts.player_id NOT IN (v_champion, v_runner_up)
      ORDER BY ts.rank ASC
    LOOP
      UPDATE public.tournament_players
      SET final_rank = v_rank_counter
      WHERE tournament_id = p_tournament_id AND player_id = v_rem.player_id;
      v_rank_counter := v_rank_counter + 1;
    END LOOP;

    UPDATE public.tournaments
    SET
      status = 'completed',
      phase = 'completed',
      champion_player_id = v_champion,
      runner_up_player_id = v_runner_up,
      completed_at = NOW(),
      updated_at = NOW()
    WHERE id = p_tournament_id;
  END IF;
END;
$$;

-- -----------------------------------------------------------------------------
-- 4. Public Authoritative RPC Functions
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_tournament(
  p_name TEXT,
  p_host_id UUID,
  p_host_name TEXT,
  p_player_secret TEXT,
  p_participant_limit INTEGER DEFAULT 12,
  p_time_control_id VARCHAR(20) DEFAULT '5|3',
  p_time_control INTEGER DEFAULT 300,
  p_increment INTEGER DEFAULT 3
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_tid UUID;
  v_code TEXT;
BEGIN
  IF p_host_id IS NULL OR p_player_secret IS NULL OR length(p_player_secret) < 16 THEN
    RAISE EXCEPTION 'Invalid player identity or secret';
  END IF;
  IF p_participant_limit < 4 OR p_participant_limit > 12 THEN
    RAISE EXCEPTION 'Participant limit must be between 4 and 12';
  END IF;
  IF p_time_control NOT IN (0, 180, 300, 600) OR p_increment NOT IN (0, 3) THEN
    RAISE EXCEPTION 'Invalid tournament time control';
  END IF;

  v_code := public._generate_room_code();

  INSERT INTO public.tournaments (
    room_code, name, host_id, status, phase, participant_limit,
    time_control_id, time_control, increment, total_rounds
  ) VALUES (
    v_code, trim(p_name), p_host_id, 'waiting_room', 'lobby', p_participant_limit,
    p_time_control_id, p_time_control, p_increment, 3
  )
  RETURNING id INTO v_tid;

  INSERT INTO public.tournament_players (
    tournament_id, player_id, display_name, status, ready
  ) VALUES (
    v_tid, p_host_id, trim(p_host_name), 'active', TRUE
  );

  INSERT INTO public.tournament_player_secrets (
    tournament_id, player_id, secret_hash
  ) VALUES (
    v_tid, p_host_id, public._hash_player_secret(p_player_secret)
  );

  INSERT INTO public.tournament_standings (tournament_id, player_id)
  VALUES (v_tid, p_host_id);

  RETURN jsonb_build_object(
    'tournament_id', v_tid,
    'room_code', v_code
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.join_tournament(
  p_room_code TEXT,
  p_player_id UUID,
  p_display_name TEXT,
  p_player_secret TEXT,
  p_as_spectator BOOLEAN DEFAULT FALSE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_t RECORD;
  v_existing RECORD;
  v_active_count INTEGER;
  v_secret_ok BOOLEAN;
BEGIN
  IF p_player_id IS NULL OR p_player_secret IS NULL OR length(p_player_secret) < 16 THEN
    RAISE EXCEPTION 'Invalid player credentials';
  END IF;

  SELECT * INTO v_t
  FROM public.tournaments
  WHERE upper(room_code) = upper(trim(p_room_code))
  FOR UPDATE;

  IF v_t.id IS NULL THEN
    RAISE EXCEPTION 'TOURNAMENT_NOT_FOUND';
  END IF;

  IF v_t.status = 'cancelled' THEN
    RAISE EXCEPTION 'TOURNAMENT_CANCELLED';
  END IF;

  SELECT * INTO v_existing
  FROM public.tournament_players
  WHERE tournament_id = v_t.id AND player_id = p_player_id;

  -- Reconnection / Rejoin path for existing participant
  IF v_existing.id IS NOT NULL THEN
    v_secret_ok := public._verify_player_secret(v_t.id, p_player_id, p_player_secret);
    IF NOT v_secret_ok THEN
      RAISE EXCEPTION 'ALREADY_PARTICIPATING_AUTH_MISMATCH';
    END IF;

    IF v_existing.status = 'active' THEN
      UPDATE public.tournament_players
      SET last_seen_at = NOW()
      WHERE id = v_existing.id;

      RETURN jsonb_build_object(
        'tournament_id', v_t.id,
        'room_code', v_t.room_code,
        'role', 'participant',
        'rejoined', TRUE
      );
    END IF;
  END IF;

  -- Late arrivals: if tournament already started, allow spectator entry only
  IF v_t.phase <> 'lobby' THEN
    IF p_as_spectator THEN
      RETURN jsonb_build_object(
        'tournament_id', v_t.id,
        'room_code', v_t.room_code,
        'role', 'spectator',
        'rejoined', FALSE
      );
    END IF;
    RAISE EXCEPTION 'TOURNAMENT_ALREADY_STARTED';
  END IF;

  SELECT COUNT(*) INTO v_active_count
  FROM public.tournament_players
  WHERE tournament_id = v_t.id AND status = 'active';

  IF v_active_count >= v_t.participant_limit THEN
    RAISE EXCEPTION 'TOURNAMENT_FULL';
  END IF;

  -- Prevent duplicate display name collision in the same lobby
  IF EXISTS (
    SELECT 1 FROM public.tournament_players
    WHERE tournament_id = v_t.id AND status = 'active'
      AND lower(trim(display_name)) = lower(trim(p_display_name))
      AND player_id <> p_player_id
  ) THEN
    RAISE EXCEPTION 'DUPLICATE_DISPLAY_NAME';
  END IF;

  IF v_existing.id IS NOT NULL THEN
    UPDATE public.tournament_players
    SET display_name = trim(p_display_name), status = 'active', joined_at = NOW(), last_seen_at = NOW(), ready = FALSE
    WHERE id = v_existing.id;
  ELSE
    INSERT INTO public.tournament_players (
      tournament_id, player_id, display_name, status, ready
    ) VALUES (
      v_t.id, p_player_id, trim(p_display_name), 'active', FALSE
    );
    INSERT INTO public.tournament_player_secrets (
      tournament_id, player_id, secret_hash
    ) VALUES (
      v_t.id, p_player_id, public._hash_player_secret(p_player_secret)
    )
    ON CONFLICT (tournament_id, player_id) DO NOTHING;
    INSERT INTO public.tournament_standings (tournament_id, player_id)
    VALUES (v_t.id, p_player_id)
    ON CONFLICT (tournament_id, player_id) DO NOTHING;
  END IF;

  v_active_count := v_active_count + 1;
  UPDATE public.tournaments
  SET
    status = CASE WHEN v_active_count >= 4 THEN 'ready_to_start' ELSE 'waiting_room' END,
    total_rounds = CASE WHEN v_active_count >= 9 THEN 4 ELSE 3 END,
    updated_at = NOW()
  WHERE id = v_t.id;

  RETURN jsonb_build_object(
    'tournament_id', v_t.id,
    'room_code', v_t.room_code,
    'role', 'participant',
    'rejoined', FALSE
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.set_player_ready(
  p_tournament_id UUID,
  p_player_id UUID,
  p_player_secret TEXT,
  p_ready BOOLEAN
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_t RECORD;
BEGIN
  IF NOT public._verify_player_secret(p_tournament_id, p_player_id, p_player_secret) THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  SELECT * INTO v_t FROM public.tournaments WHERE id = p_tournament_id FOR UPDATE;
  IF v_t.phase <> 'lobby' THEN
    RAISE EXCEPTION 'TOURNAMENT_ALREADY_STARTED';
  END IF;

  UPDATE public.tournament_players
  SET ready = p_ready, last_seen_at = NOW()
  WHERE tournament_id = p_tournament_id AND player_id = p_player_id AND status = 'active';
END;
$$;

CREATE OR REPLACE FUNCTION public.leave_tournament(
  p_tournament_id UUID,
  p_player_id UUID,
  p_player_secret TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_t RECORD;
  v_active_count INTEGER;
BEGIN
  IF NOT public._verify_player_secret(p_tournament_id, p_player_id, p_player_secret) THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  SELECT * INTO v_t FROM public.tournaments WHERE id = p_tournament_id FOR UPDATE;
  IF v_t.phase <> 'lobby' THEN
    RAISE EXCEPTION 'CANNOT_LEAVE_AFTER_START';
  END IF;
  IF v_t.host_id = p_player_id THEN
    RAISE EXCEPTION 'HOST_MUST_CANCEL';
  END IF;

  UPDATE public.tournament_players
  SET status = 'left', ready = FALSE
  WHERE tournament_id = p_tournament_id AND player_id = p_player_id;

  DELETE FROM public.tournament_standings
  WHERE tournament_id = p_tournament_id AND player_id = p_player_id;

  SELECT COUNT(*) INTO v_active_count
  FROM public.tournament_players
  WHERE tournament_id = p_tournament_id AND status = 'active';

  UPDATE public.tournaments
  SET
    status = CASE WHEN v_active_count >= 4 THEN 'ready_to_start' ELSE 'waiting_room' END,
    total_rounds = CASE WHEN v_active_count >= 9 THEN 4 ELSE 3 END,
    updated_at = NOW()
  WHERE id = p_tournament_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_tournament(
  p_tournament_id UUID,
  p_host_id UUID,
  p_player_secret TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_t RECORD;
BEGIN
  IF NOT public._verify_player_secret(p_tournament_id, p_host_id, p_player_secret) THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  SELECT * INTO v_t FROM public.tournaments WHERE id = p_tournament_id FOR UPDATE;
  IF v_t.host_id <> p_host_id THEN
    RAISE EXCEPTION 'ONLY_HOST_CAN_CANCEL';
  END IF;
  IF v_t.phase <> 'lobby' THEN
    RAISE EXCEPTION 'CANNOT_CANCEL_AFTER_START';
  END IF;

  UPDATE public.tournaments
  SET status = 'cancelled', phase = 'cancelled', updated_at = NOW()
  WHERE id = p_tournament_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.start_tournament(
  p_tournament_id UUID,
  p_host_id UUID,
  p_player_secret TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_t RECORD;
  v_active_count INTEGER;
  v_total_rounds INTEGER;
  v_player RECORD;
  v_seed INTEGER := 1;
BEGIN
  IF NOT public._verify_player_secret(p_tournament_id, p_host_id, p_player_secret) THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  SELECT * INTO v_t FROM public.tournaments WHERE id = p_tournament_id FOR UPDATE;
  IF v_t.id IS NULL THEN
    RAISE EXCEPTION 'TOURNAMENT_NOT_FOUND';
  END IF;
  IF v_t.host_id <> p_host_id THEN
    RAISE EXCEPTION 'ONLY_HOST_CAN_START';
  END IF;
  IF v_t.phase <> 'lobby' THEN
    RAISE EXCEPTION 'TOURNAMENT_ALREADY_STARTED';
  END IF;

  SELECT COUNT(*) INTO v_active_count
  FROM public.tournament_players
  WHERE tournament_id = p_tournament_id AND status = 'active';

  IF v_active_count < 4 THEN
    RAISE EXCEPTION 'MINIMUM_4_PLAYERS_REQUIRED';
  END IF;
  IF v_active_count > v_t.participant_limit OR v_active_count > 12 THEN
    RAISE EXCEPTION 'PARTICIPANT_LIMIT_EXCEEDED';
  END IF;

  v_total_rounds := CASE WHEN v_active_count >= 9 THEN 4 ELSE 3 END;

  -- Assign random initial seeds ONCE at tournament start; pairing after this is 100% deterministic
  FOR v_player IN
    SELECT id FROM public.tournament_players
    WHERE tournament_id = p_tournament_id AND status = 'active'
    ORDER BY gen_random_uuid()
  LOOP
    UPDATE public.tournament_players SET seed_rank = v_seed WHERE id = v_player.id;
    v_seed := v_seed + 1;
  END LOOP;

  UPDATE public.tournaments
  SET
    status = 'in_progress',
    phase = 'swiss',
    total_rounds = v_total_rounds,
    current_round = 1,
    started_at = NOW(),
    updated_at = NOW()
  WHERE id = p_tournament_id;

  PERFORM public._generate_swiss_round_locked(p_tournament_id, 1);
END;
$$;

CREATE OR REPLACE FUNCTION public._has_insufficient_material_fen(p_fen TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_board TEXT;
  v_minors TEXT;
BEGIN
  v_board := regexp_replace(split_part(COALESCE(p_fen, ''), ' ', 1), '[/1-8kK]', '', 'g');
  IF v_board ~ '[pPrRqQ]' THEN
    RETURN FALSE;
  END IF;
  v_minors := regexp_replace(v_board, '[^nNbB]', '', 'g');
  RETURN length(v_minors) <= 1;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_player_heartbeat(
  p_tournament_id UUID,
  p_player_id UUID,
  p_player_secret TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public._verify_player_secret(p_tournament_id, p_player_id, p_player_secret) THEN
    RETURN;
  END IF;

  UPDATE public.tournament_players
  SET last_seen_at = NOW()
  WHERE tournament_id = p_tournament_id AND player_id = p_player_id AND status = 'active';
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_tournament_move(
  p_match_id UUID,
  p_player_id UUID,
  p_player_secret TEXT,
  p_ply INTEGER,
  p_from TEXT,
  p_to TEXT,
  p_promotion TEXT,
  p_san TEXT,
  p_next_fen TEXT,
  p_claim_result VARCHAR(20) DEFAULT NULL,
  p_claim_reason VARCHAR(40) DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_m RECORD;
  v_t RECORD;
  v_gs JSONB;
  v_my_color TEXT;
  v_expected_turn TEXT;
  v_curr_ply INTEGER;
  v_now TIMESTAMPTZ := clock_timestamp();
  v_last_move_at TIMESTAMPTZ;
  v_elapsed_ms INTEGER;
  v_white_ms INTEGER;
  v_black_ms INTEGER;
  v_inc_ms INTEGER;
  v_moves JSONB;
  v_fen_history JSONB;
  v_halfmove INTEGER;
  v_rep_key TEXT;
  v_rep_count INTEGER;
  v_final_result VARCHAR(20) := NULL;
  v_final_reason VARCHAR(40) := NULL;
  v_next_turn TEXT;
BEGIN
  SELECT * INTO v_m FROM public.tournament_matches WHERE id = p_match_id FOR UPDATE;
  IF v_m.id IS NULL THEN
    RAISE EXCEPTION 'MATCH_NOT_FOUND';
  END IF;

  IF NOT public._verify_player_secret(v_m.tournament_id, p_player_id, p_player_secret) THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  -- Lock parent tournament row to prevent concurrent round-completion race conditions
  SELECT * INTO v_t FROM public.tournaments WHERE id = v_m.tournament_id FOR UPDATE;

  IF v_m.status = 'completed' THEN
    RAISE EXCEPTION 'MATCH_ALREADY_COMPLETED';
  END IF;

  IF v_m.white_player_id = p_player_id THEN
    v_my_color := 'w';
  ELSIF v_m.black_player_id = p_player_id THEN
    v_my_color := 'b';
  ELSE
    RAISE EXCEPTION 'NOT_A_MATCH_PARTICIPANT';
  END IF;

  v_gs := v_m.game_state;
  v_expected_turn := COALESCE(v_gs->>'turn', 'w');
  v_curr_ply := COALESCE((v_gs->>'ply')::int, 0);

  IF v_expected_turn <> v_my_color THEN
    RAISE EXCEPTION 'NOT_YOUR_TURN';
  END IF;
  IF p_ply <> v_curr_ply + 1 THEN
    RAISE EXCEPTION 'STALE_PLY';
  END IF;
  IF p_from !~ '^[a-h][1-8]$' OR p_to !~ '^[a-h][1-8]$' OR p_from = p_to THEN
    RAISE EXCEPTION 'INVALID_MOVE_COORDINATES';
  END IF;
  IF p_next_fen IS NULL OR array_length(string_to_array(p_next_fen, ' '), 1) <> 6 THEN
    RAISE EXCEPTION 'INVALID_FEN';
  END IF;

  -- Authoritative server-side clock calculation (skipped when time_control = 0 / Unlimited)
  v_white_ms := (v_gs->>'whiteTimeMs')::int;
  v_black_ms := (v_gs->>'blackTimeMs')::int;

  IF v_t.time_control > 0 THEN
    v_last_move_at := COALESCE((v_gs->>'lastMoveAt')::timestamptz, v_m.started_at);
    v_elapsed_ms := GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (v_now - v_last_move_at)) * 1000)::int);
    v_inc_ms := v_t.increment * 1000;

    IF v_my_color = 'w' THEN
      v_white_ms := v_white_ms - v_elapsed_ms;
      IF v_white_ms <= 0 THEN
        -- Timeout occurred before move landed on server
        v_gs := jsonb_set(v_gs, '{whiteTimeMs}', '0'::jsonb);
        v_final_result := CASE WHEN public._has_insufficient_material_fen(v_gs->>'fen') THEN 'draw' ELSE 'black' END;
        UPDATE public.tournament_matches
        SET status = 'completed', result = v_final_result, result_reason = 'timeout', game_state = v_gs, completed_at = v_now
        WHERE id = p_match_id;
        PERFORM public._advance_tournament_locked(v_m.tournament_id);
        RETURN jsonb_build_object('status', 'timeout', 'result', v_final_result);
      END IF;
      v_white_ms := v_white_ms + v_inc_ms;
    ELSE
      v_black_ms := v_black_ms - v_elapsed_ms;
      IF v_black_ms <= 0 THEN
        v_gs := jsonb_set(v_gs, '{blackTimeMs}', '0'::jsonb);
        v_final_result := CASE WHEN public._has_insufficient_material_fen(v_gs->>'fen') THEN 'draw' ELSE 'white' END;
        UPDATE public.tournament_matches
        SET status = 'completed', result = v_final_result, result_reason = 'timeout', game_state = v_gs, completed_at = v_now
        WHERE id = p_match_id;
        PERFORM public._advance_tournament_locked(v_m.tournament_id);
        RETURN jsonb_build_object('status', 'timeout', 'result', v_final_result);
      END IF;
      v_black_ms := v_black_ms + v_inc_ms;
    END IF;
  END IF;

  v_next_turn := CASE WHEN v_my_color = 'w' THEN 'b' ELSE 'w' END;
  IF split_part(p_next_fen, ' ', 2) <> v_next_turn THEN
    RAISE EXCEPTION 'INVALID_NEXT_FEN_TURN';
  END IF;

  v_moves := COALESCE(v_gs->'moves', '[]'::jsonb) || jsonb_build_array(
    jsonb_strip_nulls(jsonb_build_object(
      'from', p_from,
      'to', p_to,
      'promotion', NULLIF(p_promotion, ''),
      'san', p_san
    ))
  );
  v_fen_history := COALESCE(v_gs->'fenHistory', '[]'::jsonb) || jsonb_build_array(p_next_fen);

  -- Validate deterministic terminal claims server-side
  IF p_claim_reason IS NOT NULL THEN
    IF p_claim_reason = 'checkmate' THEN
      IF (v_my_color = 'w' AND p_claim_result <> 'white') OR (v_my_color = 'b' AND p_claim_result <> 'black') THEN
        RAISE EXCEPTION 'INVALID_CHECKMATE_WINNER';
      END IF;
      v_final_result := p_claim_result;
      v_final_reason := 'checkmate';
    ELSIF p_claim_reason IN ('stalemate', 'insufficient_material') THEN
      IF p_claim_result <> 'draw' THEN
        RAISE EXCEPTION 'INVALID_DRAW_RESULT';
      END IF;
      v_final_result := 'draw';
      v_final_reason := p_claim_reason;
    ELSIF p_claim_reason = 'fifty_moves' THEN
      v_halfmove := COALESCE(NULLIF(split_part(p_next_fen, ' ', 5), '')::int, 0);
      IF v_halfmove < 100 OR p_claim_result <> 'draw' THEN
        RAISE EXCEPTION 'FIFTY_MOVES_NOT_MET';
      END IF;
      v_final_result := 'draw';
      v_final_reason := 'fifty_moves';
    ELSIF p_claim_reason = 'threefold_repetition' THEN
      v_rep_key := split_part(p_next_fen, ' ', 1) || ' ' || split_part(p_next_fen, ' ', 2) || ' ' || split_part(p_next_fen, ' ', 3) || ' ' || split_part(p_next_fen, ' ', 4);
      SELECT COUNT(*) INTO v_rep_count
      FROM jsonb_array_elements_text(v_fen_history) AS f(val)
      WHERE (split_part(f.val, ' ', 1) || ' ' || split_part(f.val, ' ', 2) || ' ' || split_part(f.val, ' ', 3) || ' ' || split_part(f.val, ' ', 4)) = v_rep_key;
      IF v_rep_count < 3 OR p_claim_result <> 'draw' THEN
        RAISE EXCEPTION 'THREEFOLD_NOT_MET';
      END IF;
      v_final_result := 'draw';
      v_final_reason := 'threefold_repetition';
    ELSE
      RAISE EXCEPTION 'UNSUPPORTED_CLAIM_REASON';
    END IF;
  END IF;

  v_gs := jsonb_build_object(
    'fen', p_next_fen,
    'turn', v_next_turn,
    'ply', p_ply,
    'moves', v_moves,
    'fenHistory', v_fen_history,
    'drawOfferBy', NULL,
    'whiteTimeMs', v_white_ms,
    'blackTimeMs', v_black_ms,
    'lastMoveAt', v_now
  );

  UPDATE public.tournament_players
  SET last_seen_at = v_now
  WHERE tournament_id = v_m.tournament_id AND player_id = p_player_id;

  IF v_final_result IS NOT NULL THEN
    UPDATE public.tournament_matches
    SET
      status = 'completed',
      result = v_final_result,
      result_reason = v_final_reason,
      game_state = v_gs,
      completed_at = v_now
    WHERE id = p_match_id;

    PERFORM public._advance_tournament_locked(v_m.tournament_id);
  ELSE
    UPDATE public.tournament_matches
    SET game_state = v_gs
    WHERE id = p_match_id;
  END IF;

  RETURN jsonb_build_object(
    'status', CASE WHEN v_final_result IS NOT NULL THEN 'completed' ELSE 'ok' END,
    'result', v_final_result,
    'whiteTimeMs', v_white_ms,
    'blackTimeMs', v_black_ms
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.resign_tournament_match(
  p_match_id UUID,
  p_player_id UUID,
  p_player_secret TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_m RECORD;
  v_winner VARCHAR(20);
BEGIN
  SELECT * INTO v_m FROM public.tournament_matches WHERE id = p_match_id FOR UPDATE;
  IF v_m.id IS NULL THEN RAISE EXCEPTION 'MATCH_NOT_FOUND'; END IF;
  IF NOT public._verify_player_secret(v_m.tournament_id, p_player_id, p_player_secret) THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  PERFORM 1 FROM public.tournaments WHERE id = v_m.tournament_id FOR UPDATE;
  IF v_m.status = 'completed' THEN RETURN; END IF;

  IF v_m.white_player_id = p_player_id THEN
    v_winner := 'black';
  ELSIF v_m.black_player_id = p_player_id THEN
    v_winner := 'white';
  ELSE
    RAISE EXCEPTION 'NOT_A_MATCH_PARTICIPANT';
  END IF;

  UPDATE public.tournament_matches
  SET status = 'completed', result = v_winner, result_reason = 'resignation', completed_at = NOW()
  WHERE id = p_match_id;

  PERFORM public._advance_tournament_locked(v_m.tournament_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.offer_tournament_draw(
  p_match_id UUID,
  p_player_id UUID,
  p_player_secret TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_m RECORD;
  v_my_color TEXT;
BEGIN
  SELECT * INTO v_m FROM public.tournament_matches WHERE id = p_match_id FOR UPDATE;
  IF v_m.id IS NULL THEN RAISE EXCEPTION 'MATCH_NOT_FOUND'; END IF;
  IF NOT public._verify_player_secret(v_m.tournament_id, p_player_id, p_player_secret) THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;
  IF v_m.status = 'completed' THEN RETURN; END IF;

  IF v_m.white_player_id = p_player_id THEN v_my_color := 'w';
  ELSIF v_m.black_player_id = p_player_id THEN v_my_color := 'b';
  ELSE RAISE EXCEPTION 'NOT_A_MATCH_PARTICIPANT';
  END IF;

  UPDATE public.tournament_matches
  SET game_state = jsonb_set(game_state, '{drawOfferBy}', to_jsonb(v_my_color))
  WHERE id = p_match_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.respond_tournament_draw(
  p_match_id UUID,
  p_player_id UUID,
  p_player_secret TEXT,
  p_accept BOOLEAN
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_m RECORD;
  v_my_color TEXT;
  v_offer_by TEXT;
BEGIN
  SELECT * INTO v_m FROM public.tournament_matches WHERE id = p_match_id FOR UPDATE;
  IF v_m.id IS NULL THEN RAISE EXCEPTION 'MATCH_NOT_FOUND'; END IF;
  IF NOT public._verify_player_secret(v_m.tournament_id, p_player_id, p_player_secret) THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  PERFORM 1 FROM public.tournaments WHERE id = v_m.tournament_id FOR UPDATE;
  IF v_m.status = 'completed' THEN RETURN; END IF;

  IF v_m.white_player_id = p_player_id THEN v_my_color := 'w';
  ELSIF v_m.black_player_id = p_player_id THEN v_my_color := 'b';
  ELSE RAISE EXCEPTION 'NOT_A_MATCH_PARTICIPANT';
  END IF;

  v_offer_by := v_m.game_state->>'drawOfferBy';
  IF v_offer_by IS NULL OR v_offer_by = v_my_color THEN
    RAISE EXCEPTION 'NO_INCOMING_DRAW_OFFER';
  END IF;

  IF p_accept THEN
    UPDATE public.tournament_matches
    SET
      status = 'completed',
      result = 'draw',
      result_reason = 'draw_agreed',
      game_state = jsonb_set(game_state, '{drawOfferBy}', 'null'::jsonb),
      completed_at = NOW()
    WHERE id = p_match_id;

    PERFORM public._advance_tournament_locked(v_m.tournament_id);
  ELSE
    UPDATE public.tournament_matches
    SET game_state = jsonb_set(game_state, '{drawOfferBy}', 'null'::jsonb)
    WHERE id = p_match_id;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.claim_tournament_timeout(
  p_match_id UUID,
  p_player_id UUID,
  p_player_secret TEXT,
  p_insufficient_material BOOLEAN DEFAULT FALSE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_m RECORD;
  v_t RECORD;
  v_gs JSONB;
  v_turn TEXT;
  v_now TIMESTAMPTZ := clock_timestamp();
  v_last_move_at TIMESTAMPTZ;
  v_elapsed_ms INTEGER;
  v_remaining_ms INTEGER;
  v_result VARCHAR(20);
BEGIN
  SELECT * INTO v_m FROM public.tournament_matches WHERE id = p_match_id FOR UPDATE;
  IF v_m.id IS NULL THEN RAISE EXCEPTION 'MATCH_NOT_FOUND'; END IF;
  IF NOT public._verify_player_secret(v_m.tournament_id, p_player_id, p_player_secret) THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  SELECT * INTO v_t FROM public.tournaments WHERE id = v_m.tournament_id FOR UPDATE;
  IF v_m.status = 'completed' THEN
    RETURN jsonb_build_object('status', 'already_completed', 'result', v_m.result);
  END IF;
  IF v_t.time_control = 0 THEN
    RAISE EXCEPTION 'UNLIMITED_TIME_CONTROL';
  END IF;

  IF p_player_id NOT IN (v_m.white_player_id, v_m.black_player_id) THEN
    RAISE EXCEPTION 'NOT_A_MATCH_PARTICIPANT';
  END IF;

  v_gs := v_m.game_state;
  v_turn := COALESCE(v_gs->>'turn', 'w');
  v_last_move_at := COALESCE((v_gs->>'lastMoveAt')::timestamptz, v_m.started_at);
  v_elapsed_ms := GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (v_now - v_last_move_at)) * 1000)::int);

  IF v_turn = 'w' THEN
    v_remaining_ms := (v_gs->>'whiteTimeMs')::int - v_elapsed_ms;
    IF v_remaining_ms > 0 THEN
      RAISE EXCEPTION 'CLOCK_NOT_EXPIRED';
    END IF;
    v_gs := jsonb_set(v_gs, '{whiteTimeMs}', '0'::jsonb);
    v_result := CASE WHEN (p_insufficient_material OR public._has_insufficient_material_fen(v_gs->>'fen')) THEN 'draw' ELSE 'black' END;
  ELSE
    v_remaining_ms := (v_gs->>'blackTimeMs')::int - v_elapsed_ms;
    IF v_remaining_ms > 0 THEN
      RAISE EXCEPTION 'CLOCK_NOT_EXPIRED';
    END IF;
    v_gs := jsonb_set(v_gs, '{blackTimeMs}', '0'::jsonb);
    v_result := CASE WHEN (p_insufficient_material OR public._has_insufficient_material_fen(v_gs->>'fen')) THEN 'draw' ELSE 'white' END;
  END IF;

  UPDATE public.tournament_matches
  SET status = 'completed', result = v_result, result_reason = 'timeout', game_state = v_gs, completed_at = v_now
  WHERE id = p_match_id;

  PERFORM public._advance_tournament_locked(v_m.tournament_id);
  RETURN jsonb_build_object('status', 'completed', 'result', v_result);
END;
$$;

CREATE OR REPLACE FUNCTION public.claim_disconnect_forfeit(
  p_match_id UUID,
  p_player_id UUID,
  p_player_secret TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_m RECORD;
  v_t RECORD;
  v_opp_id UUID;
  v_opp_last_seen TIMESTAMPTZ;
  v_now TIMESTAMPTZ := clock_timestamp();
  v_result VARCHAR(20);
BEGIN
  SELECT * INTO v_m FROM public.tournament_matches WHERE id = p_match_id FOR UPDATE;
  IF v_m.id IS NULL THEN RAISE EXCEPTION 'MATCH_NOT_FOUND'; END IF;
  IF NOT public._verify_player_secret(v_m.tournament_id, p_player_id, p_player_secret) THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  SELECT * INTO v_t FROM public.tournaments WHERE id = v_m.tournament_id FOR UPDATE;
  IF v_m.status = 'completed' THEN
    RETURN jsonb_build_object('status', 'already_completed', 'result', v_m.result);
  END IF;

  IF v_m.white_player_id = p_player_id THEN
    v_opp_id := v_m.black_player_id;
    v_result := 'white';
  ELSIF v_m.black_player_id = p_player_id THEN
    v_opp_id := v_m.white_player_id;
    v_result := 'black';
  ELSE
    RAISE EXCEPTION 'NOT_A_MATCH_PARTICIPANT';
  END IF;

  SELECT last_seen_at INTO v_opp_last_seen
  FROM public.tournament_players
  WHERE tournament_id = v_m.tournament_id AND player_id = v_opp_id;

  -- Enforce configured reconnection grace period server-side
  IF v_opp_last_seen IS NOT NULL AND (v_now - v_opp_last_seen) < make_interval(secs => v_t.forfeit_grace_seconds) THEN
    RAISE EXCEPTION 'GRACE_PERIOD_NOT_ELAPSED';
  END IF;

  UPDATE public.tournament_matches
  SET status = 'completed', result = v_result, result_reason = 'disconnect_forfeit', completed_at = v_now
  WHERE id = p_match_id;

  PERFORM public._advance_tournament_locked(v_m.tournament_id);
  RETURN jsonb_build_object('status', 'completed', 'result', v_result);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_tournament_state(
  p_room_code TEXT,
  p_player_id UUID DEFAULT NULL,
  p_player_secret TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_t RECORD;
  v_players JSONB;
  v_rounds JSONB;
  v_byes JSONB;
  v_matches JSONB;
  v_standings JSONB;
  v_is_participant BOOLEAN := FALSE;
BEGIN
  SELECT * INTO v_t
  FROM public.tournaments
  WHERE upper(room_code) = upper(trim(p_room_code));

  IF v_t.id IS NULL THEN
    RETURN NULL;
  END IF;

  IF p_player_id IS NOT NULL AND p_player_secret IS NOT NULL THEN
    v_is_participant := public._verify_player_secret(v_t.id, p_player_id, p_player_secret);
  END IF;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', tp.id,
      'tournamentId', tp.tournament_id,
      'playerId', tp.player_id,
      'displayName', tp.display_name,
      'status', tp.status,
      'joinedAt', tp.joined_at,
      'lastSeenAt', tp.last_seen_at,
      'ready', tp.ready,
      'seedRank', tp.seed_rank,
      'byeCount', tp.bye_count,
      'finalRank', tp.final_rank
    ) ORDER BY tp.joined_at ASC
  ), '[]'::jsonb)
  INTO v_players
  FROM public.tournament_players tp
  WHERE tp.tournament_id = v_t.id AND tp.status = 'active';

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', tr.id,
      'tournamentId', tr.tournament_id,
      'roundNumber', tr.round_number,
      'roundType', tr.round_type,
      'status', tr.status,
      'startedAt', tr.started_at,
      'completedAt', tr.completed_at
    ) ORDER BY
      CASE tr.round_type WHEN 'swiss' THEN 1 WHEN 'playoff' THEN 2 WHEN 'final' THEN 3 END ASC,
      tr.round_number ASC
  ), '[]'::jsonb)
  INTO v_rounds
  FROM public.tournament_rounds tr
  WHERE tr.tournament_id = v_t.id;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', tb.id,
      'tournamentId', tb.tournament_id,
      'roundId', tb.round_id,
      'playerId', tb.player_id,
      'pointsAwarded', tb.points_awarded
    )
  ), '[]'::jsonb)
  INTO v_byes
  FROM public.tournament_byes tb
  WHERE tb.tournament_id = v_t.id;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', tm.id,
      'tournamentId', tm.tournament_id,
      'roundId', tm.round_id,
      'boardNumber', tm.board_number,
      'matchType', tm.match_type,
      'tiebreakAttempt', tm.tiebreak_attempt,
      'whitePlayerId', tm.white_player_id,
      'blackPlayerId', tm.black_player_id,
      'result', tm.result,
      'resultReason', tm.result_reason,
      'status', tm.status,
      'gameState', tm.game_state,
      'startedAt', tm.started_at,
      'completedAt', tm.completed_at
    ) ORDER BY tm.started_at ASC, tm.board_number ASC
  ), '[]'::jsonb)
  INTO v_matches
  FROM public.tournament_matches tm
  WHERE tm.tournament_id = v_t.id;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'playerId', ts.player_id,
      'displayName', tp.display_name,
      'points', ts.points,
      'matchesPlayed', ts.matches_played,
      'wins', ts.wins,
      'draws', ts.draws,
      'losses', ts.losses,
      'byes', ts.byes,
      'buchholz', ts.buchholz,
      'whiteGames', ts.white_games,
      'blackGames', ts.black_games,
      'colorBalance', ts.color_balance,
      'rank', ts.rank,
      'finalRank', tp.final_rank
    ) ORDER BY COALESCE(tp.final_rank, ts.rank) ASC, ts.rank ASC
  ), '[]'::jsonb)
  INTO v_standings
  FROM public.tournament_standings ts
  JOIN public.tournament_players tp ON tp.tournament_id = ts.tournament_id AND tp.player_id = ts.player_id
  WHERE ts.tournament_id = v_t.id AND tp.status = 'active';

  RETURN jsonb_build_object(
    'serverNow', clock_timestamp(),
    'isParticipant', v_is_participant,
    'tournament', jsonb_build_object(
      'id', v_t.id,
      'roomCode', v_t.room_code,
      'name', v_t.name,
      'hostId', v_t.host_id,
      'status', v_t.status,
      'phase', v_t.phase,
      'participantLimit', v_t.participant_limit,
      'timeControlId', v_t.time_control_id,
      'timeControl', v_t.time_control,
      'increment', v_t.increment,
      'totalRounds', v_t.total_rounds,
      'currentRound', v_t.current_round,
      'forfeitGraceSeconds', v_t.forfeit_grace_seconds,
      'championPlayerId', v_t.champion_player_id,
      'runnerUpPlayerId', v_t.runner_up_player_id,
      'createdAt', v_t.created_at,
      'startedAt', v_t.started_at,
      'completedAt', v_t.completed_at
    ),
    'players', v_players,
    'rounds', v_rounds,
    'byes', v_byes,
    'matches', v_matches,
    'standings', v_standings
  );
END;
$$;

-- Restrict internal helpers; expose only public RPCs
REVOKE ALL ON FUNCTION public._hash_player_secret(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._verify_player_secret(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._generate_room_code() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._recompute_standings_locked(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._solve_swiss_matching(BOOLEAN[], INTEGER, INTEGER[], INTEGER[][], INTEGER[], TEXT[], INTEGER[], BIGINT, INTEGER[], BIGINT, INTEGER[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._generate_swiss_round_locked(UUID, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._resolve_post_swiss_locked(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._advance_tournament_locked(UUID) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.has_tournament_read_access(UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_tournament(TEXT, UUID, TEXT, TEXT, INTEGER, VARCHAR, INTEGER, INTEGER) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.join_tournament(TEXT, UUID, TEXT, TEXT, BOOLEAN) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_player_ready(UUID, UUID, TEXT, BOOLEAN) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.leave_tournament(UUID, UUID, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_tournament(UUID, UUID, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.start_tournament(UUID, UUID, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_player_heartbeat(UUID, UUID, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_tournament_move(UUID, UUID, TEXT, INTEGER, TEXT, TEXT, TEXT, TEXT, TEXT, VARCHAR, VARCHAR) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resign_tournament_match(UUID, UUID, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.offer_tournament_draw(UUID, UUID, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.respond_tournament_draw(UUID, UUID, TEXT, BOOLEAN) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_tournament_timeout(UUID, UUID, TEXT, BOOLEAN) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_disconnect_forfeit(UUID, UUID, TEXT) TO anon, authenticated;
REVOKE ALL ON FUNCTION public._has_insufficient_material_fen(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_tournament_state(TEXT, UUID, TEXT) TO anon, authenticated;

-- Best-effort Realtime publication registration (excludes tournament_player_secrets)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.tournaments;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.tournament_players;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.tournament_rounds;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.tournament_byes;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.tournament_matches;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.tournament_standings;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;
