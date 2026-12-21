import type { GestureDebugSnapshot } from '../gestures/types';

interface DebugTelemetryPanelProps {
  snapshot: GestureDebugSnapshot;
}

export function DebugTelemetryPanel({ snapshot }: DebugTelemetryPanelProps) {
  return (
    <div className="border-t border-[#D4AF37]/20 bg-[#070C0A] px-4 py-3 font-mono text-[11px] text-[#D8D3C8] tabular-nums">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[#D4AF37]">Debug Telemetry</span>
          <span aria-hidden="true" className="text-white/30">·</span>
          <span>Hands: {snapshot.handCount}</span>
          <span aria-hidden="true" className="text-white/30">·</span>
          <span>Stage: {snapshot.interactionState}</span>
          <span aria-hidden="true" className="text-white/30">·</span>
          <span>Ribbon: {snapshot.ribbonState}</span>
        </div>
        <div className="flex items-center gap-2">
          <span>Recognized: {snapshot.recognizedGesture}</span>
          <span aria-hidden="true" className="text-white/30">·</span>
          <span>Conf: {(snapshot.confidence * 100).toFixed(0)}%</span>
        </div>
      </div>

      <div className="mt-2 flex items-center gap-3">
        <span className="shrink-0 text-[#A8A49B]">Confirm</span>
        <div className="h-1.5 flex-1 overflow-hidden rounded-sm bg-white/10">
          <div
            className="h-full bg-[#D4AF37] transition-transform duration-75"
            style={{ width: `${Math.round(snapshot.confirmationProgress * 100)}%` }}
          />
        </div>
        <span className="w-10 text-right">{Math.round(snapshot.confirmationProgress * 100)}%</span>
      </div>

      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
        <p className="truncate text-[#E6CE9A]">{snapshot.statusReason}</p>
        {snapshot.blockedReason && (
          <p className="truncate text-[#F2B8C0]">Blocked: {snapshot.blockedReason}</p>
        )}
      </div>

      {snapshot.hands.length > 0 && (
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {snapshot.hands.map((hand) => (
            <div
              key={hand.handIndex}
              className="border border-white/10 bg-black/30 p-2 leading-relaxed"
            >
              <div className="flex items-center justify-between text-[#E6CE9A]">
                <span>
                  Hand {hand.handIndex + 1} ({hand.handedness})
                </span>
                <span>
                  {hand.pinchState} {hand.isIndexPointPose ? '· Index☝️' : ''}
                  {hand.isShakaPose ? ' · Shaka🤙' : ''}
                </span>
              </div>
              <div className="mt-1 text-[#A8A49B]">
                Ext T:{hand.extensions.thumb.toFixed(2)} I:{hand.extensions.index.toFixed(2)} M:
                {hand.extensions.middle.toFixed(2)} R:{hand.extensions.ring.toFixed(2)} P:
                {hand.extensions.pinky.toFixed(2)}
              </div>
              <div className="text-[#A8A49B]">
                Angles TMCP:{Math.round(hand.jointAngles.thumbMcpDeg)}° TIP:
                {Math.round(hand.jointAngles.thumbIpDeg)}° IPIP:
                {Math.round(hand.jointAngles.indexPipDeg)}° PPIP:
                {Math.round(hand.jointAngles.pinkyPipDeg)}°
              </div>
              <div className="text-[#A8A49B]">
                PinchDist: {hand.thumbIndexDistance.toFixed(2)} · Hold:{' '}
                {Math.round(hand.pinchDurationMs)}ms · Vel: {hand.tipVelocity.toFixed(2)}
              </div>
              <div className="text-[#A8A49B]">
                ILY Conf: {(hand.iLoveYouConfidence * 100).toFixed(0)}% · Circle:{' '}
                {hand.circularDirection} ({hand.circularSweepRad.toFixed(1)})
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
