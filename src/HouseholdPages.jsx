import { ArrowLeft, Boxes, CalendarCheck, ChartColumn, CookingPot } from 'lucide-react';
import { HouseholdReview } from './HouseholdReview.jsx';
import { StorageMap } from './StorageMap.jsx';
import { Practice, Trends } from './Practice.jsx';
import { monthlyChecks } from './householdTools.js';

import { Crisis, Supplies } from './Crisis.jsx';
import { Calendar, Reports } from './Reports.jsx';
import { ShieldAlert, Backpack, CalendarDays, ChartPie } from 'lucide-react';
export const householdPages = {
  crisis: { title: '緊急モード', icon: ShieldAlert, component: Crisis },
  supplies: { title: '避難準備と個別条件', icon: Backpack, component: Supplies },
  calendar: { title: '備蓄カレンダー', icon: CalendarDays, component: Calendar },
  reports: { title: '月次防災レポート', icon: ChartPie, component: Reports },
  review: { title: '月次点検・分担', icon: CalendarCheck, component: HouseholdReview },
  storage: { title: '保管場所マップ', icon: Boxes, component: StorageMap },
  trends: { title: '備蓄日数の推移', icon: ChartColumn, component: Trends },
  practice: { title: '防災訓練と献立', icon: CookingPot, component: Practice },
};

export function HouseholdLinks({ state, summary, today, setPage }) {
  const tasks = monthlyChecks(state, summary, today);
  const hints = {
    crisis: '連絡先・使用記録・オフラインカード',
    supplies: '持ち物・食品・ペット・代替電源',
    calendar: '期限・買い物・訓練と通知',
    reports: '購入実績・更新費用・将来の不足',
    review: '今月の点検 ' + tasks.filter((t) => t.done).length + ' / ' + tasks.length,
    storage: '場所ごとの在庫と写真',
    trends: '利用日ごとの記録と廃棄件数',
    practice: '停電・断水時の食事と電力',
  };
  return (
    <nav className="household-links" aria-label="家族の備え">
      {Object.entries(householdPages).map(([key, { title, icon: Icon }]) => (
        <button key={key} onClick={() => setPage(key)}>
          <Icon />
          <span>
            {title}
            <small>{hints[key]}</small>
          </span>
        </button>
      ))}
    </nav>
  );
}

export function HouseholdPage({ page, ...props }) {
  const { component: Panel } = householdPages[page];
  return (
    <section className="wrap page-section household-page">
      <button onClick={() => props.setPage('planning')}>
        <ArrowLeft />
        備えの計画へ
      </button>
      <Panel {...props} />
    </section>
  );
}
