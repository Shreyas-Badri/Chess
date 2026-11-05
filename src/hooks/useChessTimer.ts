import { useState, useEffect, useRef, useCallback } from 'react';
import type { PlayerColor, TimeControl } from '../types/chess';
import { soundFX } from '../utils/audio';

interface UseChessTimerProps {
  timeControl: TimeControl;
  activeColor: PlayerColor;
  isGameActive: boolean;
  hasStarted: boolean;
  onTimeout: (timedOutColor: PlayerColor) => void;
}

export function useChessTimer({
  timeControl,
  activeColor,
  isGameActive,
  hasStarted,
  onTimeout,
}: UseChessTimerProps) {
  const [whiteTimeMs, setWhiteTimeMs] = useState<number>(timeControl.initialSeconds * 1000);
  const [blackTimeMs, setBlackTimeMs] = useState<number>(timeControl.initialSeconds * 1000);
  const [whiteElapsedMs, setWhiteElapsedMs] = useState<number>(0);
  const [blackElapsedMs, setBlackElapsedMs] = useState<number>(0);

  const lastTickRef = useRef<number | null>(null);
  const warnedWhiteLowTime = useRef<boolean>(false);
  const warnedBlackLowTime = useRef<boolean>(false);

  // Reset timer state when timeControl changes or new game starts
  const resetTimer = useCallback((newTc: TimeControl) => {
    setWhiteTimeMs(newTc.initialSeconds * 1000);
    setBlackTimeMs(newTc.initialSeconds * 1000);
    setWhiteElapsedMs(0);
    setBlackElapsedMs(0);
    lastTickRef.current = null;
    warnedWhiteLowTime.current = false;
    warnedBlackLowTime.current = false;
  }, []);

  // Add increment after a player makes a move
  const addIncrement = useCallback(
    (color: PlayerColor) => {
      if (timeControl.isUnlimited || timeControl.incrementSeconds <= 0) return;
      const incMs = timeControl.incrementSeconds * 1000;
      if (color === 'w') {
        setWhiteTimeMs((prev) => prev + incMs);
      } else {
        setBlackTimeMs((prev) => prev + incMs);
      }
    },
    [timeControl]
  );

  useEffect(() => {
    if (!isGameActive || !hasStarted) {
      lastTickRef.current = null;
      return;
    }

    lastTickRef.current = performance.now();

    const interval = setInterval(() => {
      const now = performance.now();
      const delta = lastTickRef.current ? now - lastTickRef.current : 0;
      lastTickRef.current = now;

      if (timeControl.isUnlimited) {
        // Track elapsed time
        if (activeColor === 'w') {
          setWhiteElapsedMs((prev) => prev + delta);
        } else {
          setBlackElapsedMs((prev) => prev + delta);
        }
        return;
      }

      // Decrement remaining time
      if (activeColor === 'w') {
        setWhiteTimeMs((prev) => {
          const next = prev - delta;
          if (next <= 10000 && next > 0 && !warnedWhiteLowTime.current) {
            soundFX.playLowTimeWarning();
            warnedWhiteLowTime.current = true;
          }
          if (next <= 0) {
            clearInterval(interval);
            onTimeout('w');
            return 0;
          }
          return next;
        });
      } else {
        setBlackTimeMs((prev) => {
          const next = prev - delta;
          if (next <= 10000 && next > 0 && !warnedBlackLowTime.current) {
            soundFX.playLowTimeWarning();
            warnedBlackLowTime.current = true;
          }
          if (next <= 0) {
            clearInterval(interval);
            onTimeout('b');
            return 0;
          }
          return next;
        });
      }
    }, 100);

    return () => clearInterval(interval);
  }, [isGameActive, hasStarted, activeColor, timeControl.isUnlimited, onTimeout]);

  // Time formatter like Chess.com: mm:ss or m:ss.s when under 10 seconds
  const formatTime = useCallback(
    (color: PlayerColor): string => {
      if (timeControl.isUnlimited) {
        return '∞';
      }

      const totalMs = color === 'w' ? whiteTimeMs : blackTimeMs;
      if (totalMs <= 0) return '0:00';

      const totalSeconds = Math.max(0, Math.ceil(totalMs / 1000));
      const minutes = Math.floor(totalSeconds / 60);
      const seconds = totalSeconds % 60;

      // If under 10 seconds, show decimal precision like Chess.com (e.g., 9.4)
      if (totalSeconds < 10) {
        const secsWithDecimal = (Math.max(0, totalMs) / 1000).toFixed(1);
        return `0:0${secsWithDecimal}`;
      }

      const paddedSeconds = seconds < 10 ? `0${seconds}` : `${seconds}`;
      return `${minutes}:${paddedSeconds}`;
    },
    [timeControl.isUnlimited, whiteTimeMs, blackTimeMs]
  );

  const isLowTime = useCallback(
    (color: PlayerColor): boolean => {
      if (timeControl.isUnlimited) return false;
      const ms = color === 'w' ? whiteTimeMs : blackTimeMs;
      return ms > 0 && ms <= 20000; // 20s or under
    },
    [timeControl.isUnlimited, whiteTimeMs, blackTimeMs]
  );

  return {
    whiteTimeMs,
    blackTimeMs,
    whiteElapsedMs,
    blackElapsedMs,
    formatTime,
    isLowTime,
    addIncrement,
    resetTimer,
  };
}
