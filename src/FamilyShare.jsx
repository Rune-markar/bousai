import { useState } from 'react';
import { Download, Share2 } from 'lucide-react';

export function FamilyShare({ title, lines }) {
  const [message, report] = useState('');
  const text = [title, ...lines].join('\n');
  if (!lines.length) return null;
  async function share() {
    try {
      await navigator.share({ title, text });
      report('共有画面を閉じました');
    } catch (error) {
      if (error.name !== 'AbortError') report('共有できませんでした。テキストを保存できます。');
    }
  }
  function save() {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    link.download = title + '.txt';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  return (
    <details className="family-share">
      <summary>家族に共有する内容を確認</summary>
      <p>下記だけを渡します。送信後の変更は同期されません。</p>
      <pre>{text}</pre>
      {navigator.share && (
        <button type="button" onClick={share}>
          <Share2 />
          共有先を選択
        </button>
      )}
      <button type="button" onClick={save}>
        <Download />
        テキストを保存
      </button>
      <span role="status">{message}</span>
    </details>
  );
}
