-- Optional Database Schema for Chess Rooms in Supabase
-- If you want database persistence alongside Realtime Broadcast, run this in your Supabase SQL Editor:

CREATE TABLE IF NOT EXISTS chess_rooms (
  id BIGSERIAL PRIMARY KEY,
  code VARCHAR(3) UNIQUE NOT NULL,
  fen TEXT NOT NULL DEFAULT 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  white_player TEXT,
  black_player TEXT,
  turn VARCHAR(1) NOT NULL DEFAULT 'w',
  history JSONB DEFAULT '[]'::jsonb,
  time_control JSONB NOT NULL,
  white_time INTEGER NOT NULL DEFAULT 0,
  black_time INTEGER NOT NULL DEFAULT 0,
  status VARCHAR(20) NOT NULL DEFAULT 'waiting', -- 'waiting', 'playing', 'game_over'
  game_over JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable Row Level Security (RLS)
ALTER TABLE chess_rooms ENABLE ROW LEVEL SECURITY;

-- Allow public read and write access for game rooms
CREATE POLICY "Public room access" ON chess_rooms
  FOR ALL
  USING (true)
  WITH CHECK (true);

-- Enable Supabase Realtime on this table
ALTER PUBLICATION supabase_realtime ADD TABLE chess_rooms;
