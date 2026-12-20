import {
  Compass,
  CalendarDays,
  ArrowLeft,
  Wallet,
  House,
  Network,
  Backpack,
  BatteryCharging,
  ListChecks,
} from 'lucide-react';
import { lazy, Suspense } from 'react';
const AnnualPlan = lazy(() => import('./AnnualPlan.jsx'));
const DrillLab = lazy(() => import('./DrillLab.jsx'));
const BudgetLab = lazy(() => import('./BudgetLab.jsx'));
const PowerLab = lazy(() => import('./PowerLab.jsx'));
const BagLab = lazy(() => import('./BagLab.jsx'));
const familyPage = (name) =>
  lazy(() => import('./FamilyPlans.jsx').then((module) => ({ default: module[name] })));
const MissionBoard = familyPage('MissionBoard');
const Rooms = familyPage('Rooms');
const SkillPaths = familyPage('SkillPaths');
export const planPages = {
  simulation: [DrillLab, Compass, '災害シミュレーション', '1日ずつ選んで再挑戦'],
  missions: [MissionBoard, ListChecks, 'ミッション', '今日の候補から選ぶ'],
  budget: [BudgetLab, Wallet, '購入シミュレーション', '予算と備蓄日数を比較'],
  annual: [AnnualPlan, CalendarDays, '年間計画', '予定・積立と買い替え費用'],
  rooms: [Rooms, House, '自宅の防災マップ', '部屋ごとの点検と収納'],
  skills: [SkillPaths, Network, '防災スキルツリー', '優先する分野を選ぶ'],
  pack: [BagLab, Backpack, 'バッグの詰め方', '家族に分けて容量を確認'],
  outage: [PowerLab, BatteryCharging, '停電シミュレーション', '家電と天候で残量を試算'],
};
export function PlanLinks({ setPage }) {
  return (
    <nav className="pl-links" aria-label="試算と点検">
      {Object.entries(planPages).map(([key, [, Icon, title, caption]]) => (
        <button key={key} onClick={() => setPage(key)}>
          <Icon />
          <b>{title}</b>
          <small>{caption}</small>
        </button>
      ))}
    </nav>
  );
}
export function PlanPage({ page, ...ctx }) {
  const [Panel, Icon, title] = planPages[page];
  return (
    <section className="wrap page-section household-page pl-page">
      <button onClick={() => ctx.setPage('planning')}>
        <ArrowLeft />
        備えの計画へ
      </button>
      <h1>
        <Icon />
        {title}
      </h1>
      <Suspense fallback={<p role="status">読み込み中…</p>}>
        <Panel {...ctx} />
      </Suspense>
    </section>
  );
}
