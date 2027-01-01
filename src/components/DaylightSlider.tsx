export const DAYLIGHT_STORAGE_KEY = "appforge.daylight";
export const DAYLIGHT_MANUAL_KEY = "appforge.daylight.manual";

/**
 * The daylight value that matches the visitor's local clock.
 *
 * 0 = golden sunrise, 50 = bright day, 100 = midnight starlight. Used only until
 * the visitor moves the slider or taps a preset; from then on their own choice
 * is remembered and wins.
 */
export function daylightForLocalTime(now: Date = new Date()): number {
  const hour = now.getHours() + now.getMinutes() / 60;
  if (hour < 5.5) return 100;
  if (hour < 9) return 12;
  if (hour < 17) return 50;
  if (hour < 20.5) return 20;
  return 100;
}

export function daylightPhase(value: number): "sunrise" | "day" | "night" {
  if (value < 34) return "sunrise";
  if (value < 67) return "day";
  return "night";
}

/**
 * Three weights that sum to 1, so the scene crossfades continuously rather than
 * snapping between phases.
 */
export function daylightTints(value: number): {
  sunrise: string;
  day: string;
  night: string;
} {
  const v = Math.max(0, Math.min(100, value)) / 100;
  const sunrise = Math.max(0, 1 - v * 2);
  const night = Math.max(0, v * 2 - 1);
  const day = Math.max(0, 1 - sunrise - night);
  return {
    sunrise: sunrise.toFixed(3),
    day: day.toFixed(3),
    night: night.toFixed(3),
  };
}

const PRESETS = [
  { label: "Sunrise", value: 8 },
  { label: "Day", value: 50 },
  { label: "Night", value: 96 },
] as const;

/**
 * Daylight control.
 *
 * A native range input for fine control, plus three presets that jump to each
 * phase. The slider follows the visitor's clock until they take over, and their
 * choice is remembered. It only ever changes the scene — never the brief, the
 * build or the credits.
 */
export function DaylightSlider({
  value,
  onChange,
  followingLocalTime,
}: {
  value: number;
  onChange: (next: number) => void;
  followingLocalTime: boolean;
}) {
  const phase = daylightPhase(value);

  return (
    <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
      <div className="af-daylight-pill flex items-center gap-2 px-3 py-1.5">
        <span aria-hidden="true" className="text-xs">
          {phase === "night" ? "🌙" : "☀️"}
        </span>
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          value={value}
          onChange={(event) => onChange(Number(event.target.value))}
          aria-label="Scene daylight"
          className="af-daylight-range"
        />
        <span className="min-w-[4.25rem] text-[10px] font-bold tracking-[0.12em] text-forge-text-muted uppercase">
          {phase}
        </span>
      </div>

      {PRESETS.map((preset) => (
        <button
          key={preset.label}
          type="button"
          className="af-daylight-preset"
          aria-pressed={phase === preset.label.toLowerCase()}
          onClick={() => onChange(preset.value)}
        >
          {preset.label}
        </button>
      ))}

      {followingLocalTime && (
        <span className="text-[10px] text-forge-text-muted">
          Following your local time
        </span>
      )}
    </div>
  );
}
