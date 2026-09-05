import { personalUrl } from './personalUrl.js';

export default function PersonalAccess() {
  const url = personalUrl(import.meta.env.VITE_PERSONAL_APP_URL);
  return <aside className="personal-access"><div><b>自分のデータを管理する</b><p>新規登録・ログインして、自分のページを開けます。</p></div>
    {url ? <a className="primary-button" href={url}>個人用を開く</a> : <span>個人用サイトは公開準備中です</span>}
  </aside>;
}
