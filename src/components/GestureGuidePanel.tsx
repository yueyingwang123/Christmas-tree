const GESTURE_GUIDE = [
  {
    id: '1',
    name: 'Clockwise Circle',
    input: '1 hand · index extended, draw clockwise circle',
    effect: 'Grow the golden Christmas tree (Initial stage)',
  },
  {
    id: '2',
    name: 'V Sign',
    input: '1 hand · index & middle spread in V',
    effect: 'Generate 3D snowman beside the tree',
  },
  {
    id: '3',
    name: 'Index Finger Up ☝️',
    input: '1 hand · point index finger up (Formed/Chaos)',
    effect: 'Trigger 3D falling snowfall',
  },
  {
    id: '4',
    name: 'Open Palm',
    input: '1 hand · all five fingers spread open',
    effect: 'Disperse tree into Chaos particle cloud',
  },
  {
    id: '5',
    name: 'Closed Fist',
    input: '1 hand · fingers folded into fist',
    effect: 'Reform tree from Chaos back to Formed',
  },
  {
    id: '6',
    name: 'I LOVE YOU 🤟',
    input: '1 hand · thumb, index & little finger extended',
    effect: 'Launch 3D fireworks (once per gesture)',
  },
  {
    id: '7',
    name: 'Shaka 🤙 + Touch Tree',
    input: '1 hand 🤙 (thumb & pinky out) · touch tree',
    effect: 'Auto-design & wrap golden light ribbon',
  },
  {
    id: '8',
    name: 'Two-Hand Heart',
    input: '2 hands · join hands into a heart',
    effect: 'Summon luxury 3D Christmas gifts',
  },
  {
    id: '9',
    name: 'Steady Pinch (Enlarge)',
    input: '1 hand · pinch to zoom photo, release to return',
    effect: 'Zoom & enlarge Polaroid photo from tree branch',
  },
];

export function GestureGuidePanel() {
  return (
    <div className="custom-scrollbar grid max-h-36 grid-cols-1 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2">
      {GESTURE_GUIDE.map((item) => (
        <div
          key={item.id}
          className="border border-white/10 bg-[#0A120E] px-2.5 py-2 text-[11px] leading-snug"
        >
          <div className="flex items-center justify-between gap-2 text-[#E6CE9A]">
            <span className="font-semibold">
              {item.id}. {item.name}
            </span>
          </div>
          <div className="mt-0.5 text-[#A8A49B]">{item.input}</div>
          <div className="mt-0.5 text-[#F4EFE6]">{item.effect}</div>
        </div>
      ))}
    </div>
  );
}
