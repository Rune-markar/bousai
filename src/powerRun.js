import { calculatePowerSystem } from './power.js';
import { normalizeRun } from './planState.js';

export const yieldFactors = { sun: 1, cloud: 0.4, rain: 0.1, off: 0 };
export function simulateRun(input, choices = []) {
  const run = normalizeRun(input);
  const system = calculatePowerSystem(run.plan);
  const { inverterEfficiency, batteryUsableFraction, reserveFraction, solarSystemEfficiency } =
    system.assumptions;
  const ceiling = run.capacity * batteryUsableFraction;
  const reserve = ceiling * reserveFraction;
  let stored = (ceiling * run.charge) / 100;
  const demand = system.selected.reduce((sum, r) => sum + r.dailyWh, 0) / inverterEfficiency;
  const days = run.weather.slice(0, Math.round(run.plan.autonomyDays)).map((sky, index) => {
    const start = stored;
    const supply = run.solar * run.plan.sunHours * solarSystemEfficiency * yieldFactors[sky];
    const load = choices[index]?.economy
      ? system.selected
          .filter((d) => !['laptop', 'router'].includes(d.id))
          .reduce((sum, r) => sum + r.dailyWh * (r.id === 'led' ? 0.5 : 1), 0) / inverterEfficiency
      : demand;
    const night = (load * (run.nightPercent ?? 0)) / 100;
    const daytime = load - night;
    const dayGap = Math.max(0, daytime - supply - Math.max(0, start - reserve));
    const dusk = Math.min(ceiling, Math.max(0, start + supply - daytime + dayGap));
    const nightGap = Math.max(0, night - Math.max(0, dusk - reserve));
    stored = Math.max(0, dusk - night + nightGap);
    return { index, sky, load, start, supply, dusk, dayGap, nightGap, gap: dayGap + nightGap, end: stored };
  });
  const errors = [];
  if (!system.selected.length) errors.push('使う機器を選んでください。');
  if (!run.output || !run.surge) errors.push('定格・瞬間最大出力を確認してください。');
  if (run.output && system.runningLoadW > run.output) errors.push('同時使用時に定格出力を超えます。');
  if (!system.outputSizingComplete)
    errors.push('起動電力が未確認です。' + system.unconfirmedSurgeDevices.map((d) => d.name).join('・'));
  else if (run.surge && system.surgeLoadW > run.surge) errors.push('起動時に瞬間最大出力を超えます。');
  return { nightPercent: run.nightPercent, system, days, ceiling, reserve, demand, errors };
}
