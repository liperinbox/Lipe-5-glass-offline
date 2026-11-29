import React, { useMemo, useState } from 'react';
import { BalancePoint, LowestBalanceInfo, STATUS_META } from '../types/ledger';
import { formatCompactPeso, formatPeso, formatSignedPeso } from '../utils/currency';

interface TrajectoryChartProps {
  points: BalancePoint[];
  lowestPoint: LowestBalanceInfo;
  onSelectTransaction?: (transactionId: string) => void;
}

export const TrajectoryChart: React.FC<TrajectoryChartProps> = ({
  points,
  lowestPoint: _lowestPoint,
  onSelectTransaction,
}) => {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const chartGeometry = useMemo(() => {
    const width = 960;
    const height = 260;
    const padLeft = 72;
    const padRight = 24;
    const padTop = 24;
    const padBottom = 36;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    if (points.length === 0) return null;

    const values = points.map((p) => p.balance);
    let minVal = Math.min(...values);
    let maxVal = Math.max(...values);

    if (minVal === maxVal) {
      const pad = Math.max(Math.abs(minVal) * 0.2, 1000);
      minVal -= pad;
      maxVal += pad;
    } else {
      const span = maxVal - minVal;
      minVal -= span * 0.12;
      maxVal += span * 0.12;
    }

    const yFor = (val: number) => {
      const ratio = (val - minVal) / (maxVal - minVal);
      return padTop + plotH - ratio * plotH;
    };

    const xFor = (idx: number) => {
      if (points.length === 1) return padLeft + plotW / 2;
      return padLeft + (idx / (points.length - 1)) * plotW;
    };

    const coords = points.map((pt, idx) => ({
      ...pt,
      idx,
      x: xFor(idx),
      y: yFor(pt.balance),
    }));

    const linePath = coords
      .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(' ');

    const baselineY = Math.min(padTop + plotH, Math.max(padTop, yFor(0)));
    const areaPath =
      coords.length > 1
        ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${baselineY.toFixed(1)} L ${coords[0].x.toFixed(1)} ${baselineY.toFixed(1)} Z`
        : '';

    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => {
      const val = minVal + (maxVal - minVal) * t;
      return { val, y: yFor(val) };
    });

    const showZeroLine = minVal <= 0 && maxVal >= 0;
    const zeroY = yFor(0);

    let lowestIdx = 0;
    for (let i = 1; i < coords.length; i++) {
      if (coords[i].balance < coords[lowestIdx].balance) {
        lowestIdx = i;
      }
    }

    return {
      width,
      height,
      padLeft,
      padRight,
      padTop,
      padBottom,
      coords,
      linePath,
      areaPath,
      yTicks,
      showZeroLine,
      zeroY,
      lowestIdx,
    };
  }, [points]);

  const inspectedPoint = useMemo(() => {
    if (!chartGeometry || chartGeometry.coords.length === 0) return null;
    if (activeIndex !== null && chartGeometry.coords[activeIndex]) {
      return chartGeometry.coords[activeIndex];
    }
    return chartGeometry.coords[chartGeometry.coords.length - 1];
  }, [chartGeometry, activeIndex]);

  if (!chartGeometry || points.length <= 1) {
    return (
      <section
        id="trajectory-section"
        className="rounded-[26px] lg-sheet lg-refract-edge p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className="font-display text-base font-bold text-slate-900">
            Trajectory
          </h2>
          <span className="text-xs font-mono tabular-nums text-slate-600">
            Start: {formatPeso(points[0]?.balance ?? 0)}
          </span>
        </div>
        <div className="h-36 rounded-2xl lg-inset flex items-center justify-center text-xs text-slate-600 px-4 text-center">
          Add at least one inflow or outflow entry in this period to plot the transaction-by-transaction cashflow trajectory.
        </div>
      </section>
    );
  }

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const svg = e.currentTarget;
    const rect = svg.getBoundingClientRect();
    if (!rect.width) return;
    const relX = ((e.clientX - rect.left) / rect.width) * chartGeometry.width;

    let nearestIdx = 0;
    let minDist = Infinity;
    for (let i = 0; i < chartGeometry.coords.length; i++) {
      const d = Math.abs(chartGeometry.coords[i].x - relX);
      if (d < minDist) {
        minDist = d;
        nearestIdx = i;
      }
    }
    setActiveIndex(nearestIdx);
  };

  return (
    <section
      id="trajectory-section"
      className="rounded-[26px] lg-sheet lg-refract-edge p-4 sm:p-6 space-y-4"
    >
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <h2 className="font-display text-base font-bold text-slate-900">
          Trajectory
        </h2>

        {inspectedPoint && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs lg-inset rounded-2xl px-3.5 py-2">
            <span className="font-mono tabular-nums text-slate-600">{inspectedPoint.date}</span>
            <span className="text-slate-900 font-semibold max-w-[200px] truncate">
              {inspectedPoint.label}
            </span>
            {inspectedPoint.type !== 'start' && (
              <span
                className={`font-mono tabular-nums font-semibold ${
                  inspectedPoint.delta >= 0 ? 'text-emerald-700' : 'text-[#ff0000]'
                }`}
              >
                {formatSignedPeso(inspectedPoint.delta)}
              </span>
            )}
            <span
              className={`font-mono tabular-nums font-bold ${
                inspectedPoint.balance < 0 ? 'text-[#ff0000]' : 'text-[#0284C7]'
              }`}
            >
              Bal: {formatPeso(inspectedPoint.balance)}
            </span>
            {inspectedPoint.status && (
              <span title={STATUS_META[inspectedPoint.status].description}>
                {STATUS_META[inspectedPoint.status].emoji}
              </span>
            )}
          </div>
        )}
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${chartGeometry.width} ${chartGeometry.height}`}
          className="w-full min-w-[540px] h-auto select-none touch-pan-x"
          onPointerMove={handleSvgPointerMove}
          onPointerLeave={() => setActiveIndex(null)}
          role="img"
          aria-label="Running balance trajectory line chart"
        >
          <defs>
            <linearGradient id="cashflowAreaGradLight" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#31b5ff" stopOpacity="0.24" />
              <stop offset="100%" stopColor="#31b5ff" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {chartGeometry.yTicks.map((tick, idx) => (
            <g key={idx}>
              <line
                x1={chartGeometry.padLeft}
                x2={chartGeometry.width - chartGeometry.padRight}
                y1={tick.y}
                y2={tick.y}
                stroke="#E2E8F0"
                strokeWidth="1"
              />
              <text
                x={chartGeometry.padLeft - 10}
                y={tick.y + 4}
                textAnchor="end"
                className="fill-slate-500 text-[10px] font-mono tabular-nums"
              >
                {formatCompactPeso(tick.val)}
              </text>
            </g>
          ))}

          {chartGeometry.showZeroLine && (
            <g>
              <line
                x1={chartGeometry.padLeft}
                x2={chartGeometry.width - chartGeometry.padRight}
                y1={chartGeometry.zeroY}
                y2={chartGeometry.zeroY}
                stroke="#ff0000"
                strokeOpacity="0.55"
                strokeWidth="1.25"
                strokeDasharray="4 4"
              />
              <text
                x={chartGeometry.width - chartGeometry.padRight}
                y={chartGeometry.zeroY - 5}
                textAnchor="end"
                className="fill-[#ff0000] text-[10px] font-mono"
              >
                ₱0 Threshold
              </text>
            </g>
          )}

          {chartGeometry.areaPath && (
            <path d={chartGeometry.areaPath} fill="url(#cashflowAreaGradLight)" />
          )}

          <path
            d={chartGeometry.linePath}
            fill="none"
            stroke="#31b5ff"
            strokeWidth="2.5"
            strokeLinejoin="round"
            strokeLinecap="round"
          />

          {inspectedPoint && (
            <line
              x1={inspectedPoint.x}
              x2={inspectedPoint.x}
              y1={chartGeometry.padTop}
              y2={chartGeometry.height - chartGeometry.padBottom}
              stroke="#94A3B8"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
          )}

          {chartGeometry.coords.map((pt) => {
            const isActive = inspectedPoint?.idx === pt.idx;
            const isLowest = chartGeometry.lowestIdx === pt.idx;
            const dotColor =
              pt.balance < 0
                ? '#ff0000'
                : pt.type === 'start'
                  ? '#64748B'
                  : pt.type === 'inflow'
                    ? '#16A34A'
                    : '#ff0000';

            const showBaseDot = chartGeometry.coords.length <= 80 || isActive || isLowest;

            return (
              <g
                key={pt.id}
                className={pt.transactionId ? 'cursor-pointer' : undefined}
                onClick={() => {
                  setActiveIndex(pt.idx);
                  if (pt.transactionId && onSelectTransaction) {
                    onSelectTransaction(pt.transactionId);
                  }
                }}
              >
                {isLowest && (
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={isActive ? 9 : 7}
                    fill="none"
                    stroke={pt.balance < 0 ? '#ff0000' : '#D97706'}
                    strokeWidth="2"
                  />
                )}
                {showBaseDot && (
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={isActive ? 5.5 : isLowest ? 4.5 : 3.2}
                    fill={dotColor}
                    stroke="#FFFFFF"
                    strokeWidth="1.5"
                  />
                )}
              </g>
            );
          })}

          <text
            x={chartGeometry.padLeft}
            y={chartGeometry.height - 10}
            textAnchor="start"
            className="fill-slate-500 text-[10px] font-mono tabular-nums"
          >
            Start ({chartGeometry.coords[0].date})
          </text>
          <text
            x={chartGeometry.width - chartGeometry.padRight}
            y={chartGeometry.height - 10}
            textAnchor="end"
            className="fill-slate-500 text-[10px] font-mono tabular-nums"
          >
            Latest ({chartGeometry.coords[chartGeometry.coords.length - 1].date})
          </text>
        </svg>
      </div>
    </section>
  );
};
