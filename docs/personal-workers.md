# そなえメモ個人用のCloudflare運用手順

従来の[Docker版](personal-hosting.md)と同じ登録・ログイン・復旧・データ形式を使う。Cloudflare版では配信とAPIを専用のWorkerにまとめる。パスキー、復旧コードのハッシュ、期限付きのセッションは認証用のSQLite Durable Objectに保存し、備蓄や収納写真は利用者ごとの別のSQLite Durable Objectに保存する。Dockerの保存先とは独立している。片方から片方への自動移行は行わない。

## ローカルでの検証

Node.js 22とWrangler 4.171.0で検証。別々の端末ウィンドウで開発サーバーと確認コマンドを実行する。

```bash
npm ci
npm run remote:verify
npm run build:personal
npx --yes wrangler@4.171.0 dev -c wrangler.personal.jsonc --local --ip 127.0.0.1 --port 45220 --var PASSKEY_ORIGIN:http://localhost:45220
```

```bash
npm run check:personal -- http://localhost:45220/ --match-build
```

localhostをブラウザーで開き、合成データで登録、保存、ログアウト、再ログイン、復旧を検証する。ローカルのWrangler状態やパスキーはGitや公開用のファイルに含めない。

## 初回公開と更新

1. 対象アカウントとホスト名、保存先、登録を開放する範囲、公開の許可を確認する。パスキーはホスト名に結び付く。初回登録後に変更すると旧ホストのパスキーを引き続き使えない場合がある。登録はURLを知る人に開放する仕様。サイト運用者は内容を読める。
2. `SONAE_DOMAIN` に承認された `sonae-memo-personal.<アカウントのサブドメイン>.workers.dev` 形式のホスト名だけを設定し、配備対象とWranglerの接続先を照合する。新規契約や有料プラン変更はこの手順に含まない。Worker名とクラス名、認証用オブジェクト名を変えると元の保存先を参照できなくなるため維持する。
3. 配備対象コミットで次を実行する。Wranglerの認証情報はホスト側で管理し、コマンド・Git・Notionに貼り付けない。

```bash
set -eu
: "${SONAE_DOMAIN:?SONAE_DOMAIN required}"
export REMOTE_HOST_ROLE=cloudflare-publisher
npm run remote:check
npm run remote:verify
npm run build:personal
npx --yes wrangler@4.171.0 deploy -c wrangler.personal.jsonc --dry-run --var "PASSKEY_ORIGIN:https://${SONAE_DOMAIN}"
npm run remote:guard-deploy
npx --yes wrangler@4.171.0 deploy -c wrangler.personal.jsonc --var "PASSKEY_ORIGIN:https://${SONAE_DOMAIN}"
npm run check:personal -- "https://${SONAE_DOMAIN}/" --match-build
```

4. 配信直後はHTTPSの反映を待って再確認する。`check:personal` はアカウントを新規登録せず未ログイン状態、データ取得の拒否、QRの公開先、個人用マニフェスト、JavaScript、Service Workerを確認する。実機でも新規登録、復旧コードの保存、備蓄登録と再ログインを確認する。
5. 個人用の動作確認後にGitHubのRepository variable `PERSONAL_APP_URL` に末尾スラッシュを含むURLを設定する。mainの公開前に再度guardを通し、GitHub Pagesを再配備して初期設定とオプションのリンクを確認する。デモのデータ移行は利用者がJSONで個別に行う。

## 障害対応

- 保存失敗時は利用者にタブを閉じず変更をファイルに保存するよう案内する。同一版の競合では保存前の強制上書きは行わない。容量上限は更新リクエスト全体で2MiB。
- 利用者は「バックアップ・復元」で定期的にJSONを保存する。復旧コードはパスキーを再登録するためのもので、備蓄データのコピーを含まない。
- 更新障害ではデモの入口を必要に応じて外し、保存形式の互換性を確認したうえで同じWorkerに検証済み版を再配備する。名前空間やクラスは削除しない。データの巻き戻しは配備の切り戻しと分ける。認証ディレクトリ全体を戻すと失効した登録情報まで戻り得るため、認証障害と世帯データの復旧を切り分ける。利用者データの復元は本人のJSONを優先する。
- 障害対応の記録には時刻、対象コミット、Workerバージョン、状態コード、再確認結果を残す。アカウントID、パスキー、復旧コード、備蓄内容、写真は載せない。
