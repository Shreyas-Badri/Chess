import type { EngineLine, RawEngineEval } from '../types/review.ts';

export interface StockfishEngine {
  init(): Promise<void>;
  evaluatePosition(
    fen: string,
    depth: number,
    timeoutMs?: number
  ): Promise<RawEngineEval>;
  stop(): void;
  terminate(): void;
}

export interface ParsedUciInfo {
  depth?: number;
  multipv?: number;
  cp?: number;
  mate?: number | null;
  pv: string[];
}

/**
 * Parses a UCI 'info' line from Stockfish.
 * Extracts depth, multipv rank, score (cp or mate), and principal variation (pv).
 */
export function parseUciInfoLine(line: string): ParsedUciInfo | null {
  const trimmed = line.trim();
  if (!trimmed.startsWith('info')) {
    return null;
  }

  const tokens = trimmed.split(/\s+/);
  let depth: number | undefined;
  let multipv: number = 1;
  let cp: number | undefined;
  let mate: number | null = null;
  const pv: string[] = [];

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token === 'depth' && i + 1 < tokens.length) {
      depth = parseInt(tokens[i + 1], 10);
      i++;
    } else if (token === 'multipv' && i + 1 < tokens.length) {
      multipv = parseInt(tokens[i + 1], 10);
      i++;
    } else if (token === 'score' && i + 2 < tokens.length) {
      const scoreType = tokens[i + 1];
      const scoreVal = parseInt(tokens[i + 2], 10);
      if (scoreType === 'cp') {
        cp = scoreVal;
        mate = null;
      } else if (scoreType === 'mate') {
        mate = scoreVal;
        // High centipawn equivalent for mate score
        cp = (10000 - Math.abs(scoreVal) * 100) * (scoreVal > 0 ? 1 : -1);
      }
      i += 2;
    } else if (token === 'pv') {
      for (let j = i + 1; j < tokens.length; j++) {
        const moveToken = tokens[j];
        // UCI moves are typically 4 or 5 characters: e2e4, e7e8q
        if (/^[a-h][1-8][a-h][1-8][qrbn]?$/i.test(moveToken)) {
          pv.push(moveToken.toLowerCase());
        } else {
          break;
        }
      }
      break;
    }
  }

  return { depth, multipv, cp, mate, pv };
}

/**
 * Parses a UCI 'bestmove' line.
 */
export function parseBestMoveLine(line: string): { bestMoveUci: string; ponder?: string } | null {
  const trimmed = line.trim();
  if (!trimmed.startsWith('bestmove')) {
    return null;
  }

  const tokens = trimmed.split(/\s+/);
  if (tokens.length < 2) {
    return null;
  }

  const rawBest = tokens[1];
  const bestMoveUci = rawBest === '(none)' ? '' : rawBest.toLowerCase();
  let ponder: string | undefined;

  if (tokens.length >= 4 && tokens[2] === 'ponder') {
    ponder = tokens[3].toLowerCase();
  }

  return { bestMoveUci, ponder };
}

/**
 * Normalizes UCI score and mate to White's perspective (+ = White advantage).
 * In UCI protocol, scores are reported from the perspective of the side to move.
 */
export function normalizeEvalToWhite(
  sideToMove: 'w' | 'b',
  rawCp: number,
  rawMate: number | null
): { evalScore: number; mate: number | null } {
  let evalScore = rawCp;
  let mate = rawMate;

  // Convert mate to high centipawn equivalent if cp was not computed
  if (mate !== null && (rawCp === undefined || rawCp === 0)) {
    evalScore = (10000 - Math.abs(mate) * 100) * (mate > 0 ? 1 : -1);
  }

  // If Black is to move, invert to normalize to White's perspective
  if (sideToMove === 'b') {
    evalScore = -evalScore;
    if (mate !== null) {
      mate = -mate;
    }
  }

  return { evalScore, mate };
}

/**
 * Determine the appropriate Stockfish worker URL.
 * Prefers WebAssembly build `/stockfish/stockfish.wasm.js` when supported,
 * falling back to `/stockfish/stockfish.js`.
 */
export function getStockfishWorkerScriptUrl(): string {
  const hasWasm = typeof WebAssembly === 'object' && typeof WebAssembly.validate === 'function';
  return hasWasm ? '/stockfish/stockfish.wasm.js' : '/stockfish/stockfish.js';
}

interface PendingEvalRequest {
  fen: string;
  sideToMove: 'w' | 'b';
  resolve: (res: RawEngineEval) => void;
  reject: (err: Error) => void;
  timeoutId?: ReturnType<typeof setTimeout>;
  lastCp: number;
  lastMate: number | null;
  lastPv: string[];
  lines: Map<number, { cp: number; mate: number | null; pv: string[] }>;
}

export class BrowserStockfishEngine implements StockfishEngine {
  private worker: Worker | null = null;
  private isReady: boolean = false;
  private initPromise: Promise<void> | null = null;
  private currentEval: PendingEvalRequest | null = null;
  private evalQueue: Array<() => Promise<void>> = [];
  private isProcessingQueue: boolean = false;
  private customWorker?: Worker;

  constructor(customWorker?: Worker) {
    this.customWorker = customWorker;
  }

  public async init(): Promise<void> {
    if (this.isReady && this.worker) {
      return;
    }

    if (this.initPromise) {
      return this.initPromise;
    }

    this.initPromise = new Promise<void>((resolve, reject) => {
      try {
        if (this.customWorker) {
          this.worker = this.customWorker;
        } else if (typeof Worker !== 'undefined') {
          const workerUrl = getStockfishWorkerScriptUrl();
          this.worker = new Worker(workerUrl);
        } else {
          throw new Error('Web Workers are not supported in this environment');
        }

        let uciOkReceived = false;
        const initTimeout = setTimeout(() => {
          reject(new Error('Stockfish initialization timed out after 10000ms'));
        }, 10000);

        const onInitMessage = (event: MessageEvent) => {
          const line = typeof event.data === 'string' ? event.data.trim() : '';

          if (line === 'uciok') {
            uciOkReceived = true;
            // Enable MultiPV 3 for top 3 engine lines
            this.worker?.postMessage('setoption name MultiPV value 3');
            this.worker?.postMessage('isready');
          } else if (line === 'readyok' && uciOkReceived) {
            clearTimeout(initTimeout);
            this.isReady = true;
            this.attachMainMessageHandler();
            resolve();
          }
        };

        const onInitError = (err: ErrorEvent) => {
          clearTimeout(initTimeout);
          reject(new Error(`Stockfish worker error: ${err.message}`));
        };

        this.worker.addEventListener('message', onInitMessage);
        this.worker.addEventListener('error', onInitError, { once: true });

        // Trigger UCI initialization
        this.worker.postMessage('uci');
      } catch (err) {
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });

    return this.initPromise;
  }

  private attachMainMessageHandler(): void {
    if (!this.worker) return;

    this.worker.onmessage = (event: MessageEvent) => {
      const line = typeof event.data === 'string' ? event.data.trim() : '';
      if (!line) return;

      if (!this.currentEval) return;

      const info = parseUciInfoLine(line);
      if (info) {
        const rank = info.multipv || 1;
        if (!this.currentEval.lines.has(rank)) {
          this.currentEval.lines.set(rank, { cp: 0, mate: null, pv: [] });
        }
        const entry = this.currentEval.lines.get(rank)!;
        if (info.cp !== undefined) {
          entry.cp = info.cp;
          entry.mate = info.mate ?? null;
        }
        if (info.pv.length > 0) {
          entry.pv = info.pv;
        }

        if (rank === 1) {
          if (info.cp !== undefined) {
            this.currentEval.lastCp = info.cp;
            this.currentEval.lastMate = info.mate ?? null;
          }
          if (info.pv.length > 0) {
            this.currentEval.lastPv = info.pv;
          }
        }
      }

      const bestMove = parseBestMoveLine(line);
      if (bestMove) {
        if (this.currentEval.timeoutId) {
          clearTimeout(this.currentEval.timeoutId);
        }

        const { sideToMove, lastCp, lastMate, lastPv, lines, resolve } = this.currentEval;
        const normalized = normalizeEvalToWhite(sideToMove, lastCp, lastMate);

        // Build topLines array
        const topLines: EngineLine[] = [];
        const sortedRanks = Array.from(lines.keys()).sort((a, b) => a - b);
        for (const rank of sortedRanks) {
          const l = lines.get(rank)!;
          const norm = normalizeEvalToWhite(sideToMove, l.cp, l.mate);
          const uci = l.pv[0] || '';
          if (uci) {
            topLines.push({
              rank,
              uci,
              san: uci,
              evalScore: norm.evalScore,
              mate: norm.mate,
              pv: l.pv,
              pvSan: [],
            });
          }
        }

        const result: RawEngineEval = {
          evalScore: normalized.evalScore,
          mate: normalized.mate,
          bestMoveUci: bestMove.bestMoveUci || (lastPv[0] || ''),
          pv: lastPv,
          topLines,
        };

        this.currentEval = null;
        resolve(result);
        this.processNextInQueue();
      }
    };
  }

  public evaluatePosition(
    fen: string,
    depth: number,
    timeoutMs: number = 15000
  ): Promise<RawEngineEval> {
    return new Promise<RawEngineEval>((resolve, reject) => {
      const task = async () => {
        try {
          if (!this.isReady) {
            await this.init();
          }

          if (!this.worker) {
            throw new Error('Stockfish worker is not initialized');
          }

          const sideToMove: 'w' | 'b' = (fen.split(' ')[1] || 'w') as 'w' | 'b';

          const timeoutId = setTimeout(() => {
            if (this.currentEval) {
              // Send stop to force Stockfish to finish search and emit bestmove
              this.worker?.postMessage('stop');

              // If bestmove still doesn't arrive within 600ms, force resolve with accumulated data
              setTimeout(() => {
                if (this.currentEval) {
                  const { lastCp, lastMate, lastPv, resolve: pendingResolve } = this.currentEval;
                  const normalized = normalizeEvalToWhite(sideToMove, lastCp, lastMate);
                  this.currentEval = null;
                  pendingResolve({
                    evalScore: normalized.evalScore,
                    mate: normalized.mate,
                    bestMoveUci: lastPv[0] || '',
                    pv: lastPv,
                    topLines: [],
                  });
                  this.processNextInQueue();
                }
              }, 600);
            }
          }, timeoutMs);

          this.currentEval = {
            fen,
            sideToMove,
            resolve,
            reject,
            timeoutId,
            lastCp: 0,
            lastMate: null,
            lastPv: [],
            lines: new Map(),
          };

          this.worker.postMessage(`position fen ${fen}`);
          this.worker.postMessage(`go depth ${depth}`);
        } catch (err) {
          this.currentEval = null;
          reject(err instanceof Error ? err : new Error(String(err)));
          this.processNextInQueue();
        }
      };

      this.evalQueue.push(task);
      if (!this.isProcessingQueue) {
        this.processNextInQueue();
      }
    });
  }

  private processNextInQueue(): void {
    if (this.evalQueue.length === 0) {
      this.isProcessingQueue = false;
      return;
    }

    this.isProcessingQueue = true;
    const nextTask = this.evalQueue.shift();
    if (nextTask) {
      nextTask().catch(() => {
        this.processNextInQueue();
      });
    }
  }

  public stop(): void {
    if (this.worker) {
      this.worker.postMessage('stop');
    }
  }

  public terminate(): void {
    if (this.currentEval?.timeoutId) {
      clearTimeout(this.currentEval.timeoutId);
    }
    this.currentEval = null;
    this.evalQueue = [];
    this.isProcessingQueue = false;
    this.isReady = false;
    this.initPromise = null;

    if (this.worker) {
      try {
        this.worker.postMessage('quit');
      } catch {
        // Ignore if worker cannot receive messages
      }
      this.worker.terminate();
      this.worker = null;
    }
  }
}

// Global singleton instance for app-wide reuse
let globalEngineInstance: StockfishEngine | null = null;

export function getStockfishEngine(customWorker?: Worker): StockfishEngine {
  if (!globalEngineInstance || customWorker) {
    const engine = new BrowserStockfishEngine(customWorker);
    if (!customWorker) {
      globalEngineInstance = engine;
    }
    return engine;
  }
  return globalEngineInstance;
}

export function createStockfishEngine(customWorker?: Worker): StockfishEngine {
  return new BrowserStockfishEngine(customWorker);
}
