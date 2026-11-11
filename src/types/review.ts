export type MoveClassification = 'best' | 'excellent' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';
export type AnalysisPreset = 'quick' | 'standard' | 'deep';

export interface PositionEvaluation {
  ply: number;
  moveNumber: number;
  color: 'w' | 'b';
  san: string;
  uci: string;
  from: string;
  to: string;
  fenBefore: string;
  fenAfter: string;
  playedEval: number; // in centipawns from White's perspective (+ = White advantage)
  playedMate: number | null; // e.g. +2 (White mates in 2) or -3 (Black mates in 3)
  bestMoveUci: string;
  bestMoveSan: string;
  bestEval: number;
  bestMate: number | null;
  centipawnLoss: number;
  winChanceLoss: number;
  classification: MoveClassification;
  explanation: string;
  pv: string[]; // line of engine moves
}

export interface GameReviewData {
  whiteAccuracy: number;
  blackAccuracy: number;
  whiteStats: Record<MoveClassification, number>;
  blackStats: Record<MoveClassification, number>;
  evaluations: PositionEvaluation[];
  initialFen: string;
  totalPlies: number;
}

export interface RawEngineEval {
  evalScore: number; // In centipawns from White's perspective
  mate: number | null; // From White's perspective (+ = White mates, - = Black mates)
  bestMoveUci: string;
  pv: string[];
  depth?: number;
}

export interface SinglePositionAnalysis {
  fen: string;
  depth: number;
  evalScore: number;
  mate: number | null;
  bestMoveUci: string;
  bestMoveSan: string;
  pv: string[];
  pvSan: string[];
}

export interface MoveInput {
  from: string;
  to: string;
  promotion?: string;
}

export const ANALYSIS_DEPTHS: Record<AnalysisPreset, number> = {
  quick: 10,
  standard: 14,
  deep: 18,
};
