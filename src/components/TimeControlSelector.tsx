import React, { useState } from 'react';
import { type TimeControl, TIME_CONTROL_PRESETS } from '../types/chess';
import { X, Infinity as InfinityIcon } from 'lucide-react';
import './TimeControlSelector.css';

interface TimeControlSelectorProps {
  currentTc: TimeControl;
  onSelect: (tc: TimeControl) => void;
  onClose: () => void;
}

export const TimeControlSelector: React.FC<TimeControlSelectorProps> = ({
  currentTc,
  onSelect,
  onClose,
}) => {
  const [customMinutes, setCustomMinutes] = useState<number>(5);
  const [customIncrement, setCustomIncrement] = useState<number>(0);

  const bulletPresets = TIME_CONTROL_PRESETS.filter((p) => p.category === 'bullet');
  const blitzPresets = TIME_CONTROL_PRESETS.filter((p) => p.category === 'blitz');
  const rapidPresets = TIME_CONTROL_PRESETS.filter((p) => p.category === 'rapid' || p.category === 'classical');
  const unlimitedPreset = TIME_CONTROL_PRESETS.find((p) => p.id === 'unlimited')!;

  const handleCustomApply = () => {
    const mins = Math.max(1, Math.min(180, customMinutes));
    const inc = Math.max(0, Math.min(60, customIncrement));
    const customTc: TimeControl = {
      id: `custom-${mins}-${inc}`,
      name: `${mins} min | ${inc}s`,
      category: 'custom',
      initialSeconds: mins * 60,
      incrementSeconds: inc,
      isUnlimited: false,
    };
    onSelect(customTc);
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="tc-modal" onClick={(e) => e.stopPropagation()}>
        <div className="tc-header">
          <h2 className="tc-title">Time Controls</h2>
          <button type="button" className="tc-close-btn" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>

        {/* Highlighted Unlimited Mode */}
        <div className="tc-section">
          <div className="tc-section-title">No Time Limit</div>
          <button
            type="button"
            className={`tc-unlimited-btn ${currentTc.id === 'unlimited' ? 'selected' : ''}`}
            onClick={() => {
              onSelect(unlimitedPreset);
              onClose();
            }}
          >
            <div>
              <div style={{ fontSize: '16px', fontWeight: 700 }}>Unlimited</div>
              <div style={{ fontSize: '12px', color: '#9e9b97', marginTop: '2px' }}>
                Play with no clock or time constraints
              </div>
            </div>
            <InfinityIcon className="tc-infinity-icon" size={28} />
          </button>
        </div>

        {/* Rapid & Classical */}
        <div className="tc-section">
          <div className="tc-section-title">Rapid & Classical</div>
          <div className="tc-grid">
            {rapidPresets.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`tc-preset-btn ${currentTc.id === p.id ? 'selected' : ''}`}
                onClick={() => {
                  onSelect(p);
                  onClose();
                }}
              >
                {p.name}
              </button>
            ))}
          </div>
        </div>

        {/* Blitz */}
        <div className="tc-section">
          <div className="tc-section-title">Blitz</div>
          <div className="tc-grid">
            {blitzPresets.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`tc-preset-btn ${currentTc.id === p.id ? 'selected' : ''}`}
                onClick={() => {
                  onSelect(p);
                  onClose();
                }}
              >
                {p.name}
              </button>
            ))}
          </div>
        </div>

        {/* Bullet */}
        <div className="tc-section">
          <div className="tc-section-title">Bullet</div>
          <div className="tc-grid">
            {bulletPresets.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`tc-preset-btn ${currentTc.id === p.id ? 'selected' : ''}`}
                onClick={() => {
                  onSelect(p);
                  onClose();
                }}
              >
                {p.name}
              </button>
            ))}
          </div>
        </div>

        {/* Custom */}
        <div className="tc-section">
          <div className="tc-section-title">Custom Time</div>
          <div className="tc-custom-row">
            <div className="tc-custom-field">
              <label className="tc-custom-label">Minutes</label>
              <input
                type="number"
                min="1"
                max="180"
                className="tc-input"
                value={customMinutes}
                onChange={(e) => setCustomMinutes(parseInt(e.target.value, 10) || 1)}
              />
            </div>
            <div className="tc-custom-field">
              <label className="tc-custom-label">Increment (sec)</label>
              <input
                type="number"
                min="0"
                max="60"
                className="tc-input"
                value={customIncrement}
                onChange={(e) => setCustomIncrement(parseInt(e.target.value, 10) || 0)}
              />
            </div>
            <button type="button" className="tc-apply-custom-btn" onClick={handleCustomApply}>
              Set
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
