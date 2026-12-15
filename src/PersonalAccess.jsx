import { personalUrl } from './personalUrl.js';

export default function PersonalAccess() {
  const url = personalUrl(import.meta.env.VITE_PERSONAL_APP_URL);
  if (!url) return <aside className="personal-access"><div><b>デモの保存先はこのブラウザーです</b><p>個人用サイトは公開準備中です。実際の連絡先の入力はお控えください。</p></div></aside>;
  return <aside className="personal-access"><div><b>自分のデータを管理する</b><p>新規登録・ログインして、自分のページを開けます。</p></div>
    <a className="primary-button" href={url}>個人用を開く</a>
  </aside>;
}
