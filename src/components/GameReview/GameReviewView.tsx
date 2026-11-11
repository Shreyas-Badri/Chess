import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { Chess } from 'chess.js';
import type { PlayerColor } from '../../types/chess';
import type {
  AnalysisPreset,
  EngineLine,
  GameReviewData,
  MoveClassification,
  MoveInput,
  PositionEvaluation,
  SinglePositionAnalysis,
} from '../../types/review';
import {
  analyzeGame,
  analyzeSinglePosition,
} from '../../services/chessReviewService';
import { ChessBoard, type ReviewArrow, type ReviewHighlight } from '../ChessBoard';
import { EvalBar } from './EvalBar';
import { EvalGraph } from './EvalGraph';
import { MoveReviewList, getClassificationBadge, getClassificationIcon } from './MoveReviewList';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ArrowUpDown,
  Square as StopIcon,
  RotateCw,
  Sparkles,
  BookOpen,
} from 'lucide-react';
import './GameReview.css';

export interface GameReviewViewProps {
  moves: MoveInput[];
  initialFen?: string;
  whitePlayerName?: string;
  blackPlayerName?: string;
  resultTitle?: string;
  playerColor?: PlayerColor;
  onBack: () => void;
}

export const GameReviewView: React.FC<GameReviewViewProps> = ({
  moves,
  initialFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  whitePlayerName = 'White',
  blackPlayerName = 'Black',
  resultTitle = 'Game Over',
  playerColor = 'w',
  onBack,
}) => {
  // Review configuration & state
  const [preset, setPreset] = useState<AnalysisPreset>('standard');
  const [reviewData, setReviewData] = useState<GameReviewData | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [progress, setProgress] = useState<{ current: number; total: number }>({
    current: 0,
    total: moves.length,
  });

  // Navigation state (ply 0 = starting position, ply 1 = after 1st move, ...)
  const [selectedPly, setSelectedPly] = useState<number>(0);
  const [orientation, setOrientation] = useState<PlayerColor>(playerColor);

  // Selected engine line (for previewing top 3 lines: 0, 1, or 2)
  const [selectedLineIdx, setSelectedLineIdx] = useState<number | null>(null);

  // Single position deep analysis state
  const [isDeepening, setIsDeepening] = useState<boolean>(false);
  const [deepAnalysis, setDeepAnalysis] = useState<SinglePositionAnalysis | null>(null);

  // Cancellation controller ref
  const cancelRequestedRef = useRef<boolean>(false);

  // Pre-calculate all FEN positions from the move list so the user can freely navigate even before Stockfish finishes
  const fenByPly = useMemo<string[]>(() => {
    const list: string[] = [initialFen];
    try {
      const c = new Chess(initialFen);
      for (const m of moves) {
        c.move({ from: m.from, to: m.to, promotion: m.promotion || 'q' });
        list.push(c.fen());
      }
    } catch {
      // Reached illegal or incomplete move
    }
    return list;
  }, [moves, initialFen]);

  // Main review runner
  const runReview = useCallback(
    async (selectedPreset: AnalysisPreset) => {
      cancelRequestedRef.current = false;
      setIsAnalyzing(true);
      setProgress({ current: 0, total: moves.length });

      try {
        const data = await analyzeGame(
          moves,
          initialFen,
          selectedPreset,
          (analyzed, total, latest) => {
            setProgress({ current: analyzed, total });
            // Update evaluations progressively
            setReviewData((prev) => {
              const currentEvals = prev ? [...prev.evaluations] : [];
              const existingIdx = currentEvals.findIndex((e) => e.ply === latest.ply);
              if (existingIdx >= 0) {
                currentEvals[existingIdx] = latest;
              } else {
                currentEvals.push(latest);
              }

              const emptyStats: Record<MoveClassification, number> = {
                brilliant: 0,
                great: 0,
                best: 0,
                excellent: 0,
                good: 0,
                book: 0,
                inaccuracy: 0,
                mistake: 0,
                blunder: 0,
                miss: 0,
              };

              return {
                whiteAccuracy: prev?.whiteAccuracy ?? 100,
                blackAccuracy: prev?.blackAccuracy ?? 100,
                whiteStats: prev?.whiteStats ?? { ...emptyStats },
                blackStats: prev?.blackStats ?? { ...emptyStats },
                evaluations: currentEvals,
                initialFen,
                totalPlies: currentEvals.length,
                openingName: latest.openingName || prev?.openingName,
              };
            });
          },
          () => cancelRequestedRef.current
        );

        if (!cancelRequestedRef.current) {
          setReviewData(data);
          setProgress({ current: moves.length, total: moves.length });
        }
      } catch (err) {
        console.error('Game review failed:', err);
      } finally {
        setIsAnalyzing(false);
      }
    },
    [moves, initialFen]
  );

  // Run on mount or when preset is changed
  useEffect(() => {
    runReview(preset);
    return () => {
      cancelRequestedRef.current = true;
    };
  }, [preset, runReview]);

  // Stop analysis handler
  const handleStopAnalysis = () => {
    cancelRequestedRef.current = true;
    setIsAnalyzing(false);
  };

  // Preset switch handler
  const handlePresetChange = (newPreset: AnalysisPreset) => {
    if (newPreset === preset) return;
    setPreset(newPreset);
  };

  // Keyboard navigation (ArrowLeft = prev, ArrowRight = next)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'SELECT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) {
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setSelectedPly((p) => Math.max(0, p - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setSelectedPly((p) => Math.min(moves.length, p + 1));
      } else if (e.key === 'Home') {
        e.preventDefault();
        setSelectedPly(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        setSelectedPly(moves.length);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [moves.length]);

  // Current display FEN
  const currentFen = fenByPly[selectedPly] || initialFen;

  // Current move evaluation (for ply > 0)
  const currentEval: PositionEvaluation | null = useMemo(() => {
    if (selectedPly === 0 || !reviewData) return null;
    return reviewData.evaluations[selectedPly - 1] || null;
  }, [selectedPly, reviewData]);

  // Eval score and mate
  const evalScore = currentEval ? currentEval.playedEval : 0;
  const mate = currentEval ? currentEval.playedMate : null;

  // Clear single-position deep analysis and selected line when ply changes
  useEffect(() => {
    setDeepAnalysis(null);
    setSelectedLineIdx(null);
  }, [selectedPly]);

  // Run single position deep analysis (depth 20)
  const handleDeepenAnalysis = async () => {
    if (isDeepening) return;
    setIsDeepening(true);
    try {
      const result = await analyzeSinglePosition(currentFen, 20);
      setDeepAnalysis(result);
    } catch (err) {
      console.error('Deep analysis failed:', err);
    } finally {
      setIsDeepening(false);
    }
  };

  // Top 3 engine lines to display (either from deep analysis or current evaluation)
  const topLinesToDisplay: EngineLine[] = useMemo(() => {
    if (deepAnalysis?.topLines && deepAnalysis.topLines.length > 0) {
      return deepAnalysis.topLines;
    }
    if (currentEval?.topLines && currentEval.topLines.length > 0) {
      return currentEval.topLines;
    }
    return [];
  }, [deepAnalysis, currentEval]);

  // Review arrows for board
  const reviewArrows = useMemo<ReviewArrow[]>(() => {
    if (!currentEval && !deepAnalysis) return [];
    const arrows: ReviewArrow[] = [];

    // Engine recommended move
    let bestMoveUci = deepAnalysis?.bestMoveUci || currentEval?.bestMoveUci;

    // If user clicked a specific recommended line (1, 2, or 3)
    if (selectedLineIdx !== null && topLinesToDisplay[selectedLineIdx]) {
      bestMoveUci = topLinesToDisplay[selectedLineIdx].uci;
    }

    if (bestMoveUci && bestMoveUci.length >= 4) {
      arrows.push({
        from: bestMoveUci.slice(0, 2) as any,
        to: bestMoveUci.slice(2, 4) as any,
        color: '#22c55e',
        opacity: 0.9,
      });
    }

    // Played move (if blunder/mistake/inaccuracy/miss)
    if (
      currentEval &&
      ['blunder', 'mistake', 'inaccuracy', 'miss'].includes(currentEval.classification) &&
      currentEval.uci.toLowerCase() !== bestMoveUci?.toLowerCase()
    ) {
      const color =
        currentEval.classification === 'blunder'
          ? '#ef4444'
          : currentEval.classification === 'miss'
          ? '#b33430'
          : currentEval.classification === 'mistake'
          ? '#f97316'
          : '#eab308';
      arrows.push({
        from: currentEval.from as any,
        to: currentEval.to as any,
        color,
        opacity: 0.85,
      });
    }

    return arrows;
  }, [currentEval, deepAnalysis, selectedLineIdx, topLinesToDisplay]);

  // Review square highlights
  const reviewHighlights = useMemo<ReviewHighlight[]>(() => {
    if (!currentEval) return [];
    const colorClass =
      currentEval.classification === 'blunder'
        ? 'rgba(239, 68, 68, 0.35)'
        : currentEval.classification === 'miss'
        ? 'rgba(179, 52, 48, 0.35)'
        : currentEval.classification === 'mistake'
        ? 'rgba(249, 115, 22, 0.35)'
        : currentEval.classification === 'inaccuracy'
        ? 'rgba(234, 179, 8, 0.35)'
        : currentEval.classification === 'book'
        ? 'rgba(168, 139, 100, 0.3)'
        : 'rgba(34, 197, 94, 0.3)';

    return [
      { square: currentEval.from as any, color: colorClass },
      { square: currentEval.to as any, color: colorClass },
    ];
  }, [currentEval]);

  // Navigation handlers
  const goToFirst = () => setSelectedPly(0);
  const goToPrev = () => setSelectedPly((p) => Math.max(0, p - 1));
  const goToNext = () => setSelectedPly((p) => Math.min(moves.length, p + 1));
  const goToLast = () => setSelectedPly(moves.length);
  const toggleOrientation = () => setOrientation((o) => (o === 'w' ? 'b' : 'w'));

  // Calculate progress percentage
  const progressPercent =
    progress.total > 0 ? Math.round((progress.current / progress.total) * 100) : 0;

  // Active opening name to show
  const activeOpening = currentEval?.openingName || reviewData?.openingName;

  return (
    <div className="game-review-container">
      {/* Top Header */}
      <header className="game-review-header">
        <div className="review-header-left">
          <button type="button" className="review-back-btn" onClick={onBack}>
            <ArrowLeft size={16} />
            <span>Back to Game</span>
          </button>
          <div className="review-title-group">
            <h1 className="review-title">Game Review</h1>
            <span className="review-subtitle">{resultTitle}</span>
          </div>
        </div>

        <div className="review-header-right">
          {/* Analysis Preset Selection */}
          <div className="preset-selector-group">
            <span>Engine Depth:</span>
            <select
              className="preset-select"
              value={preset}
              disabled={isAnalyzing}
              onChange={(e) => handlePresetChange(e.target.value as AnalysisPreset)}
            >
              <option value="quick">Quick (Depth 10)</option>
              <option value="standard">Standard (Depth 14)</option>
              <option value="deep">Deep (Depth 18)</option>
            </select>
          </div>

          {/* Stop / Re-analyze Button */}
          {isAnalyzing ? (
            <button
              type="button"
              className="review-action-btn stop"
              onClick={handleStopAnalysis}
            >
              <StopIcon size={14} />
              <span>Stop</span>
            </button>
          ) : (
            <button
              type="button"
              className="review-action-btn rerun"
              onClick={() => runReview(preset)}
            >
              <RotateCw size={14} />
              <span>Re-analyze</span>
            </button>
          )}
        </div>
      </header>

      {/* Progress Bar (when analysis is running) */}
      {isAnalyzing && (
        <div className="review-progress-container">
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${progressPercent}%` }} />
          </div>
          <span className="progress-text">
            Analyzing move {progress.current} of {progress.total} ({progressPercent}%)
          </span>
        </div>
      )}

      {/* Main Review Body */}
      <main className="game-review-body">
        {/* Left Section: EvalBar + Board + Controls + Advantage Chart */}
        <div className="review-board-section">
          <div className="board-eval-row">
            {/* Dynamic Evaluation Bar */}
            <EvalBar
              evalScore={evalScore}
              mate={mate}
              orientation={orientation}
              height="100%"
            />

            {/* ChessBoard with Game Review Annotations */}
            <div className="review-board-wrapper">
              <ChessBoard
                fen={currentFen}
                orientation={orientation}
                selectedSquare={null}
                validMoves={[]}
                lastMove={
                  currentEval
                    ? { from: currentEval.from as any, to: currentEval.to as any }
                    : null
                }
                checkSquare={null}
                onSquareClick={() => {}}
                onPieceDrop={() => {}}
                reviewArrows={reviewArrows}
                reviewHighlights={reviewHighlights}
              />
            </div>
          </div>

          {/* Navigation Controls Toolbar */}
          <div className="review-controls-toolbar">
            <button
              type="button"
              className="review-ctrl-btn"
              title="Flip Board"
              onClick={toggleOrientation}
            >
              <ArrowUpDown size={16} />
            </button>

            <div className="review-ctrl-separator" />

            <button
              type="button"
              className="review-ctrl-btn"
              title="First Move (Home)"
              disabled={selectedPly === 0}
              onClick={goToFirst}
            >
              <ChevronsLeft size={18} />
            </button>
            <button
              type="button"
              className="review-ctrl-btn"
              title="Previous Move (Left Arrow)"
              disabled={selectedPly === 0}
              onClick={goToPrev}
            >
              <ChevronLeft size={18} />
            </button>

            <span className="review-ply-indicator">
              {selectedPly === 0
                ? 'Start'
                : `Move ${Math.ceil(selectedPly / 2)}${selectedPly % 2 !== 0 ? '' : '...'}`}
            </span>

            <button
              type="button"
              className="review-ctrl-btn"
              title="Next Move (Right Arrow)"
              disabled={selectedPly >= moves.length}
              onClick={goToNext}
            >
              <ChevronRight size={18} />
            </button>
            <button
              type="button"
              className="review-ctrl-btn"
              title="Last Move (End)"
              disabled={selectedPly >= moves.length}
              onClick={goToLast}
            >
              <ChevronsRight size={18} />
            </button>
          </div>

          {/* Advantage Timeline Graph */}
          {reviewData && reviewData.evaluations.length > 0 && (
            <EvalGraph
              evaluations={reviewData.evaluations}
              currentPly={selectedPly}
              onSelectPly={(ply) => setSelectedPly(ply + 1)}
              width={560}
              height={85}
            />
          )}
        </div>

        {/* Right Section: Accuracy Card + Current Move Details + Top 3 Lines + Move Review List */}
        <div className="review-panel">
          {/* Recognized Opening Banner */}
          {activeOpening && (
            <div className="opening-banner">
              <BookOpen size={16} />
              <span>Opening: {activeOpening}</span>
            </div>
          )}

          {/* Accuracy Overview Card */}
          <div className="accuracy-overview-card">
            <div className="accuracy-scores-row">
              {/* White Player Accuracy */}
              <div className="accuracy-player-box">
                <div className="player-avatar-badge white">W</div>
                <div className="accuracy-info">
                  <span className="accuracy-player-name">{whitePlayerName}</span>
                  <span className="accuracy-percentage">
                    {reviewData ? `${reviewData.whiteAccuracy}%` : '--%'}
                  </span>
                </div>
              </div>

              {/* Black Player Accuracy */}
              <div className="accuracy-player-box">
                <div className="player-avatar-badge black">B</div>
                <div className="accuracy-info">
                  <span className="accuracy-player-name">{blackPlayerName}</span>
                  <span className="accuracy-percentage">
                    {reviewData ? `${reviewData.blackAccuracy}%` : '--%'}
                  </span>
                </div>
              </div>
            </div>

            {/* Classification breakdown chips */}
            {reviewData && (
              <div className="classification-counts-grid">
                {(
                  [
                    'brilliant',
                    'great',
                    'best',
                    'excellent',
                    'good',
                    'book',
                    'inaccuracy',
                    'mistake',
                    'blunder',
                  ] as const
                ).map((c) => {
                  const wCount = reviewData.whiteStats[c] || 0;
                  const bCount = reviewData.blackStats[c] || 0;
                  if (wCount === 0 && bCount === 0 && ['brilliant', 'great'].includes(c)) {
                    return null;
                  }
                  return (
                    <div key={c} className="stat-chip">
                      <span className="stat-chip-label">
                        {getClassificationIcon(c)}
                        <span style={{ textTransform: 'capitalize' }}>{c}</span>
                      </span>
                      <span className="stat-chip-counts">
                        <span className="white-count">{wCount}</span>
                        <span className="black-count">{bCount}</span>
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Current Move Explanation Card */}
          <div className="current-move-card">
            {selectedPly === 0 ? (
              <>
                <div className="move-header-row">
                  <span className="played-move-san">Starting Position</span>
                  <span className="eval-diff-pill neutral">0.0 (Equal)</span>
                </div>
                <p className="move-explanation-text">
                  Standard chess starting position. White has the first move advantage.
                </p>
              </>
            ) : currentEval ? (
              <>
                <div className="move-header-row">
                  <div className="played-move-display">
                    <span className="played-move-san">
                      {currentEval.color === 'w'
                        ? `${currentEval.moveNumber}. ${currentEval.san}`
                        : `${currentEval.moveNumber}... ${currentEval.san}`}
                    </span>
                    {getClassificationBadge(currentEval.classification)}
                  </div>

                  {currentEval.classification === 'book' ? (
                    <span className="eval-diff-pill neutral">Book Move</span>
                  ) : currentEval.centipawnLoss > 0 ? (
                    <span className="eval-diff-pill loss">
                      -{(currentEval.centipawnLoss / 100).toFixed(1)} pawns
                    </span>
                  ) : (
                    <span className="eval-diff-pill neutral">Optimal</span>
                  )}
                </div>

                {/* Best Move Suggestion (if move wasn't best or book) */}
                {currentEval.bestMoveSan &&
                  currentEval.san !== currentEval.bestMoveSan &&
                  currentEval.classification !== 'book' && (
                    <div className="best-move-suggestion-box">
                      <span className="best-move-label">Engine Best Move:</span>
                      <span className="best-move-val">
                        {currentEval.color === 'w'
                          ? `${currentEval.moveNumber}. ${currentEval.bestMoveSan}`
                          : `${currentEval.moveNumber}... ${currentEval.bestMoveSan}`}
                      </span>
                    </div>
                  )}

                {/* Human-readable explanation */}
                <p className="move-explanation-text">{currentEval.explanation}</p>

                {/* Top 3 Stockfish Recommended Lines (MultiPV 3) */}
                {topLinesToDisplay.length > 0 && (
                  <div className="top-lines-section">
                    <div className="top-lines-header">
                      <span className="top-lines-title">Top 3 Engine Lines</span>
                      <span className="top-lines-depth">Depth {deepAnalysis?.depth || (preset === 'quick' ? 10 : preset === 'standard' ? 14 : 18)}</span>
                    </div>
                    <div className="top-lines-list">
                      {topLinesToDisplay.slice(0, 3).map((line, idx) => {
                        const evalText =
                          line.mate !== null
                            ? `M${Math.abs(line.mate)}`
                            : `${line.evalScore > 0 ? '+' : ''}${(line.evalScore / 100).toFixed(1)}`;
                        const isLineSelected = selectedLineIdx === idx;
                        return (
                          <div
                            key={`line-${line.rank}-${line.uci}`}
                            className={`engine-line-item ${isLineSelected ? 'selected' : ''}`}
                            onClick={() =>
                              setSelectedLineIdx((prev) => (prev === idx ? null : idx))
                            }
                            title="Click to highlight this line on the board"
                          >
                            <span className="line-rank">{idx + 1}</span>
                            <span className="line-move-san">{line.san}</span>
                            <span
                              className={`line-eval ${
                                line.evalScore >= 0 ? 'white-lead' : 'black-lead'
                              }`}
                            >
                              {evalText}
                            </span>
                            <span className="line-pv-preview">
                              {line.pvSan && line.pvSan.length > 1
                                ? line.pvSan.slice(1, 6).join(' ')
                                : ''}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Deepen Analysis (Depth 20) */}
                <div className="deepen-analysis-row">
                  <button
                    type="button"
                    className="deepen-btn"
                    disabled={isDeepening}
                    onClick={handleDeepenAnalysis}
                  >
                    {isDeepening ? (
                      <RotateCw size={13} className="spin-icon" />
                    ) : (
                      <Sparkles size={13} />
                    )}
                    <span>{isDeepening ? 'Deepening...' : 'Deepen Analysis (Depth 20)'}</span>
                  </button>

                  {deepAnalysis && (
                    <span className="deep-pv-preview">
                      Depth {deepAnalysis.depth}:{' '}
                      {deepAnalysis.pvSan.slice(0, 4).join(' ')}
                    </span>
                  )}
                </div>
              </>
            ) : (
              <div className="move-header-row">
                <span className="played-move-san">Analyzing position...</span>
              </div>
            )}
          </div>

          {/* Turn-by-Turn Move Review List */}
          {reviewData && reviewData.evaluations.length > 0 && (
            <MoveReviewList
              evaluations={reviewData.evaluations}
              currentPly={Math.max(0, selectedPly - 1)}
              onSelectPly={(plyIndex) => setSelectedPly(plyIndex + 1)}
            />
          )}
        </div>
      </main>
    </div>
  );
};
