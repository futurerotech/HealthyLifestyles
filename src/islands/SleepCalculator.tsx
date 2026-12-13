/** @jsxImportSource preact */
import { useState } from 'preact/hooks';
import {
  MIN_PER_CYCLE,
  FALL_ASLEEP_MIN,
  parseTime,
  addMinutes,
  formatClock,
  formatHours,
} from '../lib/time';
import { sleepRegularity, type NightTimes } from '../lib/sleep-regularity';

const round1 = (n: number): number => Math.round(n * 10) / 10;

function Seg<T extends string>({
  value, options, onChange, label,
}: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div class="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          type="button"
          class={`seg__btn${value === o.value ? ' is-active' : ''}`}
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function TimeField({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div class="calc__field">
      <label class="calc__label" for={id}>{label}</label>
      <div class="calc__input">
        <input type="time" id={id} value={value} onInput={(e) => onChange((e.target as HTMLInputElement).value)} />
      </div>
    </div>
  );
}

// ---------- 1. Sleep cycle calculator ----------
const CYCLES = [6, 5, 4];

function SleepCycleCalc() {
  const [mode, setMode] = useState<'wake' | 'bed'>('wake');
  const [time, setTime] = useState('07:00');
  const base = parseTime(time);

  const options =
    base == null
      ? []
      : CYCLES.map((c) => {
          const sleepMin = c * MIN_PER_CYCLE;
          const target =
            mode === 'wake'
              ? addMinutes(base, -(sleepMin + FALL_ASLEEP_MIN))
              : addMinutes(base, FALL_ASLEEP_MIN + sleepMin);
          return { cycles: c, hours: sleepMin / 60, time: target, good: c >= 5 };
        });

  return (
    <div class="calc">
      <div class="calc__form">
        <div class="calc__toolbar">
          <h2 class="calc__heading">Sleep Calculator</h2>
        </div>
        <div class="calc__field">
          <span class="calc__label">I want to…</span>
          <Seg
            label="Calculation mode"
            value={mode}
            onChange={setMode}
            options={[{ value: 'wake', label: 'Wake up at' }, { value: 'bed', label: 'Go to bed at' }]}
          />
        </div>
        <TimeField
          id="sleep-time"
          label={mode === 'wake' ? 'Wake-up time' : 'Bedtime'}
          value={time}
          onChange={setTime}
        />
        <p class="calc__help">Assumes about {FALL_ASLEEP_MIN} minutes to fall asleep, with {MIN_PER_CYCLE}-minute cycles.</p>
      </div>

      <div class="calc__result" aria-live="polite">
        {base == null ? (
          <p class="calc__error">Enter a valid time to see suggestions.</p>
        ) : (
          <>
            <span class="calc__result-label">
              {mode === 'wake'
                ? `To wake at ${formatClock(base)}, go to bed at:`
                : `Going to bed at ${formatClock(base)}, wake at:`}
            </span>
            <ul class="sleep-list">
              {options.map((o) => (
                <li class={`sleep-opt${o.good ? ' is-good' : ''}`}>
                  <span class="sleep-opt__meta">
                    <span class="sleep-opt__cycles">{o.cycles} cycles</span>
                    <span class="sleep-opt__hours">{formatHours(o.hours)} of sleep</span>
                  </span>
                  <span class="sleep-opt__time">{formatClock(o.time)}</span>
                  {o.good && <span class="sleep-opt__tag">Recommended</span>}
                </li>
              ))}
            </ul>
            <p class="calc__note">Most adults need 7–9 hours of sleep; 5–6 cycles is about 7.5–9 hours. Cycle length varies between people and through the night (roughly 70–120 minutes), so treat these times as approximate — a consistent schedule matters more than exact timing.</p>
            <div class="calc__callout calc__callout--info">
              <strong>Circadian tip:</strong> Get bright light (ideally outdoors) within 30 minutes of waking to anchor your body clock. Dim lights and screens 60 minutes before bed.
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ---------- 2. Nap calculator ----------
function NapCalc() {
  const [start, setStart] = useState('14:00');
  const base = parseTime(start);

  return (
    <div class="calc">
      <div class="calc__form">
        <div class="calc__toolbar">
          <h2 class="calc__heading">Nap Calculator</h2>
        </div>
        <TimeField id="nap-start" label="If you fall asleep at" value={start} onChange={setStart} />
        <p class="calc__help">Set the time you expect to drift off, and we’ll suggest when to wake.</p>
      </div>

      <div class="calc__result" aria-live="polite">
        {base == null ? (
          <p class="calc__error">Enter a valid time to see nap options.</p>
        ) : (
          <>
            <span class="calc__result-label">Best times to wake up</span>
            <ul class="sleep-list">
              <li class="sleep-opt is-good">
                <span class="sleep-opt__meta">
                  <span class="sleep-opt__cycles">Power nap</span>
                  <span class="sleep-opt__hours">10–20 minutes — quick energy boost</span>
                </span>
                <span class="sleep-opt__time">{formatClock(addMinutes(base, 10))} – {formatClock(addMinutes(base, 20))}</span>
              </li>
              <li class="sleep-opt is-good">
                <span class="sleep-opt__meta">
                  <span class="sleep-opt__cycles">Full cycle</span>
                  <span class="sleep-opt__hours">90 minutes — full restorative cycle</span>
                </span>
                <span class="sleep-opt__time">{formatClock(addMinutes(base, MIN_PER_CYCLE))}</span>
              </li>
            </ul>
            <p class="calc__callout calc__callout--info">
              Avoid naps of 30-60 minutes: you're likely to wake mid-cycle in deep sleep and feel groggy (sleep inertia). Keep it short, or commit to a full 90-minute cycle.
            </p>
            <div class="calc__callout calc__callout--info">
              <strong>Circadian tip:</strong> Nap before 3 PM if you can - late naps eat into your sleep drive and can push bedtime later. Bright light after your nap helps shake off grogginess.
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ---------- 3. Sleep debt calculator ----------
const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function SleepDebtCalc() {
  const [target, setTarget] = useState('8');
  const [days, setDays] = useState<string[]>(['7', '6.5', '7', '6', '8', '7.5', '6.5']);

  // Blank or out-of-range entries were silently counted (a blank night as 0 h).
  const inRange = (v: string, lo: number, hi: number) => { const n = Number(v.trim()); return v.trim() !== '' && Number.isFinite(n) && n >= lo && n <= hi; };
  const targetOk = inRange(target, 4, 12);
  const badNights = DAY_LABELS.filter((_, i) => !inRange(days[i], 0, 14));
  const T = parseFloat(target) || 0;
  const actuals = days.map((d) => parseFloat(d) || 0);
  const totalActual = actuals.reduce((a, b) => a + b, 0);
  // Whole minutes: the published wording is "zero or negative debt = Well rested", so any
  // positive shortfall of a minute or more counts as debt (the old > 0.05 h cut-off labelled
  // up to 3 minutes of debt "Well rested"). Rounding also absorbs float noise from typed decimals.
  const debtMin = Math.round((T * 7 - totalActual) * 60);
  const debt = debtMin / 60;
  const avg = totalActual / 7;
  const nightsBelow = actuals.filter((a) => a < T).length;

  const inDebt = debtMin > 0;
  let badge: { label: string; color: string };
  if (!inDebt) badge = { label: 'Well rested', color: '#16a34a' };
  else if (debt < 5) badge = { label: 'Mild sleep debt', color: '#f59e0b' };
  else badge = { label: 'High sleep debt', color: '#ef4444' };

  const setDay = (i: number, v: string) => setDays((d) => d.map((x, idx) => (idx === i ? v : x)));

  const tips = inDebt
    ? [
        'Repay debt gradually over several nights — about 30–60 extra minutes a night — rather than one long weekend lie-in.',
        'Go to bed 30–60 minutes earlier rather than sleeping in late, to protect your body clock.',
        'Keep a consistent wake-up time every day, including weekends.',
        'A short early-afternoon nap (10–20 minutes) can ease daytime sleepiness while you recover.',
      ]
    : [
        'You’re meeting your target — keep your sleep and wake times consistent to stay there.',
        'Protect your routine on weekends to avoid building debt during the week.',
      ];

  return (
    <>
    <div class="calc">
      <div class="calc__form">
        <div class="calc__toolbar">
          <h2 class="calc__heading">Sleep Debt Calculator</h2>
        </div>
        <div class="calc__field">
          <label class="calc__label" for="sleep-target">Target sleep per night</label>
          <div class="calc__input">
            <input
              type="number" inputMode="decimal" min="4" max="12" step="0.5"
              id="sleep-target" value={target}
              onInput={(e) => setTarget((e.target as HTMLInputElement).value)}
            />
            <span class="calc__suffix">hrs</span>
          </div>
        </div>
        <span class="calc__label">Hours slept each night</span>
        <div class="sleep-week">
          {DAY_LABELS.map((d, i) => (
            <div class="sleep-week__day">
              <label class="sleep-week__label" for={`sleep-day-${i}`}>{d}</label>
              <input
                type="number" inputMode="decimal" min="0" max="14" step="0.5"
                id={`sleep-day-${i}`} value={days[i]}
                onInput={(e) => setDay(i, (e.target as HTMLInputElement).value)}
              />
            </div>
          ))}
        </div>
      </div>

      <div class="calc__result" aria-live="polite">
        {!targetOk || badNights.length > 0 ? (
          <p class="calc__callout calc__callout--warn" role="status">
            {!targetOk ? 'Enter a target between 4 and 12 hours. ' : ''}
            {badNights.length > 0 ? `Enter hours slept between 0 and 14 for: ${badNights.join(', ')}.` : ''}
          </p>
        ) : (<>
        <div class="calc__headline">
          <span class="calc__result-label">Weekly sleep {inDebt ? 'debt' : 'balance'}</span>
          <span class="calc__value">{Math.abs(debtMin) < 6 ? `${Math.abs(debtMin)} min` : `${round1(Math.abs(debt))} hrs`}</span>
          <span class="calc__badge" style={`--badge:${badge.color}`}>{badge.label}</span>
        </div>
        <dl class="calc__rows">
          <div class="calc__row">
            <dt>Average sleep / night</dt>
            <dd>{formatHours(avg)}</dd>
          </div>
          <div class="calc__row">
            <dt>Your target / night</dt>
            <dd>{formatHours(T)}</dd>
          </div>
          <div class="calc__row is-strong">
            <dt>Nights below target</dt>
            <dd>{nightsBelow} of 7</dd>
          </div>
        </dl>
        <div class="sleep-tips">
          <h3>{inDebt ? 'How to recover' : 'Keep it up'}</h3>
          <ul>
            {tips.map((t) => <li>{t}</li>)}
          </ul>
        </div>
        <div class="calc__callout calc__callout--info">
          <strong>Circadian tip:</strong> To repay sleep debt, go to bed 30-60 min earlier rather than sleeping in - a consistent wake time protects your body clock. Get morning light to lock the rhythm in.
        </div>
        </>)}
      </div>
    </div>
    <SleepTimingLog />
    </>
  );
}

// ---------- Sleep timing consistency (Phase 5 Candidate 4) ----------
const fmtMin = (m: number): string => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`);

function SleepTimingLog() {
  const [nights, setNights] = useState<NightTimes[]>(() => DAY_LABELS.map(() => ({ bed: '', wake: '' })));
  const setNight = (i: number, k: keyof NightTimes, v: string) =>
    setNights((ns) => ns.map((n, idx) => (idx === i ? { ...n, [k]: v } : n)));
  const res = sleepRegularity(nights);
  const shift = res?.weekendShift ?? null;

  return (
    <details class="sleep-reg card">
      <summary class="sleep-reg__summary">Check your sleep timing consistency (optional)</summary>
      <p class="sleep-reg__intro">Enter the time you went to bed and woke up for each night (at least 3 nights). This shows how much your timing moves from night to night. Regular bed and wake times are part of healthy sleep, alongside getting enough of it. Nothing is saved or sent.</p>
      <div class="sleep-reg__grid">
        {DAY_LABELS.map((d, i) => (
          <fieldset class="sleep-reg__night">
            <legend>{d} night</legend>
            <label for={`sleep-bed-${i}`}>Bedtime</label>
            <input type="time" id={`sleep-bed-${i}`} value={nights[i].bed} onInput={(e) => setNight(i, 'bed', (e.target as HTMLInputElement).value)} />
            <label for={`sleep-wake-${i}`}>Wake time</label>
            <input type="time" id={`sleep-wake-${i}`} value={nights[i].wake} onInput={(e) => setNight(i, 'wake', (e.target as HTMLInputElement).value)} />
          </fieldset>
        ))}
      </div>
      <div class="sleep-reg__result" aria-live="polite">
        {!res ? (
          <p class="calc__callout calc__callout--info">Enter bed and wake times for at least 3 nights to see your consistency.</p>
        ) : (<>
          {res.implausible.length > 0 && (
            <p class="calc__callout calc__callout--warn" role="status">
              Check the times for {res.implausible.map((i) => DAY_LABELS[i]).join(', ')}: they give less than 3 or more than 14 hours in bed.
            </p>
          )}
          <dl class="calc__rows">
            <div class="calc__row"><dt>Nights entered</dt><dd>{res.nights}</dd></div>
            <div class="calc__row"><dt>Average time in bed (from your times)</dt><dd>{formatHours(res.meanDuration)}</dd></div>
            <div class="calc__row"><dt>Bedtime varies by about</dt><dd>± {fmtMin(res.bedSd)}</dd></div>
            <div class="calc__row"><dt>Wake time varies by about</dt><dd>± {fmtMin(res.wakeSd)}</dd></div>
            <div class="calc__row is-strong"><dt>Sleep midpoint varies by about</dt><dd>± {fmtMin(res.midSd)}</dd></div>
            {shift !== null && (
              <div class="calc__row">
                <dt>Weekend (Fri and Sat nights) vs weekdays</dt>
                <dd>{shift === 0 ? 'Same timing' : `${fmtMin(Math.abs(shift))} ${shift > 0 ? 'later' : 'earlier'}`}</dd>
              </div>
            )}
          </dl>
          <p class="sleep-reg__note">"Varies by about" is the standard deviation: on a typical night your time differs from your own average by roughly this much. Smaller numbers mean a steadier routine. A large weekend shift works like a small weekly time-zone change for your body clock. If you work weekends or shifts, this comparison may not apply. If you want steadier timing, keeping the same wake time every day, weekends included, is the usual first step.</p>
        </>)}
        <div class="calc__callout calc__callout--warn">
          <strong>Talk to a clinician if</strong> you often snore loudly or someone notices pauses in your breathing, you are very sleepy during the day despite enough time in bed, or trouble falling or staying asleep happens most nights for several weeks. This log is for education and cannot diagnose a sleep disorder.
        </div>
      </div>
    </details>
  );
}

export default function SleepCalculator({ slug }: { slug: string }) {
  if (slug === 'nap-calculator') return <NapCalc />;
  if (slug === 'sleep-debt-calculator') return <SleepDebtCalc />;
  return <SleepCycleCalc />;
}
