import { ArrowLeft, Boxes, CalendarCheck, ChartColumn, CookingPot } from 'lucide-react';
import { HouseholdReview } from './HouseholdReview.jsx';
import { StorageMap } from './StorageMap.jsx';
import { Practice, Trends } from './Practice.jsx';
import { monthlyChecks } from './householdTools.js';

export const householdPages = {
  review: { title: '月次点検・分担', icon: CalendarCheck, component: HouseholdReview },
  storage: { title: '保管場所マップ', icon: Boxes, component: StorageMap },
  trends: { title: '備蓄日数の推移', icon: ChartColumn, component: Trends },
  practice: { title: '防災訓練と献立', icon: CookingPot, component: Practice },
};

export function HouseholdLinks({ state, summary, today, setPage }) {
  const tasks = monthlyChecks(state, summary, today);
  const hints = {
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
