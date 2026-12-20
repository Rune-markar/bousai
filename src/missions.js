import { ALL_PREPAREDNESS_TASKS, preparednessProgress } from './preparedness.js';
import { monthlyChecks } from './householdTools.js';
import { shift } from './operations.js';
import { replaceBy } from './planState.js';
export const paths = [
  [
    'stock',
    '備蓄',
    ['water-3', 'food-core', 'toilet-3', 'food-fit', 'cooking-water', 'water-7', 'toilet-7'],
  ],
  [
    'house',
    '住環境',
    ['furniture', 'light-fire', 'seasonal-temperature', 'distributed-stock', 'home-assessment'],
  ],
  [
    'energy',
    '電源・通信',
    ['alerts', 'power-budget', 'battery-system', 'solar-system', 'comms-redundancy'],
  ],
  [
    'escape',
    '避難',
    ['hazard-map', 'medicine', 'family-route', 'bag-primary', 'bag-secondary', 'cash-docs'],
  ],
  ['training', '訓練・地域', ['drill', 'mutual-aid', 'season-review']],
];
export const rooms = [
  ['kitchen', '台所', ['food-core', 'food-fit', 'cooking-water']],
  ['living', '居間', ['light-fire', 'alerts', 'seasonal-temperature', 'home-assessment']],
  ['storage', '収納庫', ['water-3', 'toilet-3', 'distributed-stock']],
  ['door', '玄関', ['bag-primary', 'bag-secondary', 'family-route']],
  ['electric', '電源設備', ['power-budget', 'battery-system', 'solar-system']],
  ['bed', '寝室', ['furniture', 'medicine']],
];
const tasksById = new Map(ALL_PREPAREDNESS_TASKS.map((t) => [t.id, t]));
const free = [
  'alerts',
  'hazard-map',
  'family-route',
  'power-budget',
  'season-review',
  'mutual-aid',
  'distributed-stock',
  'drill',
  'food-fit',
  'home-assessment',
];
export const routeFor = {
  'family-route': 'plan',
  furniture: 'disasters',
  'power-budget': 'outage',
  'bag-primary': 'pack',
  'bag-secondary': 'bags',
  'distributed-stock': 'storage',
  drill: 'practice',
  'battery-system': 'power',
  'solar-system': 'power',
  'water-3': 'budget',
  'water-7': 'budget',
  'food-core': 'budget',
  'toilet-3': 'budget',
  'toilet-7': 'budget',
};
export function missions(state, summary, today) {
  const progress = preparednessProgress(state, summary);
  const { focus, reviews, later } = state.plans;
  const get = (id) => {
    const task = tasksById.get(id);
    const last = reviews.find((t) => t.id === id)?.date;
    const until = later.find((t) => t.id === id)?.until;
    return {
      ...task,
      done: progress.completed.has(id),
      last,
      until: until > today ? until : '',
      minutes: id === 'drill' ? 240 : task.auto ? 5 : task.pillar === 'power' ? 15 : 10,
      cost: free.includes(id) ? '購入不要' : task.auto ? '購入額を試算' : '手持ちを確認',
    };
  };
  const groups = paths.map(([id, name, ids]) => ({ id, name, tasks: ids.map(get) }));
  const priority = groups.find((g) => g.id === focus);
  const choices = [...new Set([priority, ...groups])]
    .filter(Boolean)
    .map((g) => g.tasks.find((t) => !t.done && !t.until))
    .filter(Boolean);
  const monthly = monthlyChecks(state, summary, today).map((t) => ({
    ...t,
    id: 'month-' + t.key,
    minutes: 10,
    cost: '購入不要',
    until: later.find((d) => d.id === 'month-' + t.key && d.until > today)?.until,
  }));
  const check = monthly.find((t) => !t.done && !t.until);
  const picks = [
    choices[0],
    check,
    ...choices.slice(1),
    ...monthly.filter((t) => !t.done && !t.until && t !== check),
  ]
    .filter(Boolean)
    .slice(0, 3);
  return { progress, groups, picks, monthly, get };
}
export function schedule(s, task, date, owner) {
  const event = {
    kind: task.id === 'drill' ? '訓練' : '点検',
    taskId: task.id,
    name: task.title,
    date,
    owner: owner.trim(),
    done: false,
  };
  if (
    s.ops.events.length >= 200 ||
    s.ops.events.some((e) => e.date === date && e.taskId === task.id && !e.done)
  )
    return s;
  return { ...s, ops: { ...s.ops, events: [...s.ops.events, event] } };
}
export const defer = (plans, id, today) => replaceBy(plans.later, 'id', { id, until: shift(today, 7) });
