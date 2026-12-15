# スマホ・複数ユーザーの個人用サイト

同じHTTPS URLを全員が開き、それぞれのパスキーで自分のページへログインする。表示名は重複してよい。URLにユーザーIDや復旧コードを埋め込まない。個人ページは公開プロフィールではない。

公開先の構成はDocker Composeと[Cloudflare Workers版](personal-workers.md)から選べる。以下のHTTPS配信・保存先の記述はDocker版を対象にしている。

## 通常操作

1. 個人用URLをSafari／Chromeで開く。「はじめての方 · 新規登録」で表示名を入力し、パスキーを作成する。
2. 復旧コードを安全な場所へ保存して「自分のページへ」を押す。
3. 家族人数・備蓄目標・連絡先を設定する。「サーバーに保存済み」を確認する。
4. 別端末で同じURLを開き、同期されたパスキーまたは別端末のパスキーを使ってログインする。必要なら元端末から「予備パスキー」を追加する。
5. 共有端末では利用後にログアウトする。未送信の変更があれば先に再送信またはファイル保存する。

登録ごとに独立したアカウントが作られる。別端末で既存データを開くときは新規登録せずログインする。以前のローカル版・デモのデータを自動では読み込まない。移行したい本人が以前の画面でJSONを保存し、個人用の備蓄画面から取り込む。

## 開発・検証

Node.js 22を使用する。

```bash
REMOTE_HOST_ROLE=development npm run remote:check
npm run dev:personal
```

既定URLは `http://localhost:5175`。別ポートで検証する場合は `PASSKEY_ORIGIN` も同じオリジンへ変更する。開発サーバーのLAN公開はしない。

```bash
npm run remote:verify
npm run build:personal
PASSKEY_ORIGIN=http://localhost:4175 npm run start:personal
```

HTTP localhostは同じPCでの検証専用。スマホのパスキーはHTTPSが必要。

## HTTPS配信

この構成はDocker Compose、Node 22、Caddyを使用する。GitHub Pagesはデモ専用で、個人用APIは実行できない。独自ホスト名のDNSを公開担当サーバーへ向け、80／443の到達性を用意する。共有VPSを自動的に本番へ変更しない。

1. 公開先・公開担当ホストと公開許可を確認する。
2. そのホストでコードを取得し、`SONAE_DOMAIN` に公開先のホスト名を設定して次の検証を実行する。

```bash
REMOTE_HOST_ROLE=personal-publisher npm run remote:check
npm run remote:verify
npm run build:personal
```

3. `SONAE_DOMAIN` にホスト名だけを設定する（例は実際のドメインへ置換）。

```bash
export SONAE_DOMAIN=sonae.example.com
docker compose -f compose.personal.yml config --quiet
REMOTE_HOST_ROLE=personal-publisher npm run remote:guard-deploy
docker compose -f compose.personal.yml up -d --build
```

Caddyはホスト名に対して証明書を取得し、HTTPをHTTPSへ転送する。アプリの4175番ポートはホストへ公開しない。既存の80／443サービスがあるホストでは競合するため、既存のリバースプロキシへ統合する。

4. `npm run check:personal -- "https://${SONAE_DOMAIN}/"` で配信と未ログイン時の状態を確認し、スマホで新規登録・保存・ログアウト・再ログインまで確認する。
5. GitHub Repository variable `PERSONAL_APP_URL` に `https://対象ドメイン/` を設定してデモを再ビルド・公開する。デモから「個人用を開く」で移動できる。未設定の場合は「公開準備中」と表示する。

ビルド時のリンクだけを個別に検証する場合は `VITE_PERSONAL_APP_URL=https://対象ドメイン/ APP_BASE=/bousai/ npm run build:demo` を使う。

## 保存・復旧・停止

- `account_data` volume：パスキー公開鍵、復旧コードのハッシュ、ユーザー別アプリデータ。`ACCOUNT_DATA_DIR` で保存先を変更可能。
- 一人用の `.data/passkeys.json` は読み込まない。管理者共通の設定コードで他ユーザーを復旧しない。
- `tls_data` / `tls_config` volume：Caddyの証明書と状態。Git、Notionや別PCへコピーしない。
- 復旧コードは作成直後に一度表示。紛失パスキーの復旧時に更新し、旧コード・旧パスキー・旧セッションを失効させる。
- データのバックアップはユーザーのJSON出力、運用側の保存先内でのvolumeバックアップを別々に行う。Notionへ個人データを添付しない。
- 停止：`docker compose -f compose.personal.yml stop`。再開：同じcomposeの `start`。更新は `up -d --build`。ロールバックは既存volumeを保持して確認済みコードで再ビルドする。
- `down -v` はデータを削除するため通常の停止・更新で使わない。サーバー再起動後は全員再ログインが必要。

## 運用上の範囲

単一Nodeプロセス・単一volumeの小規模運用向け。複数プロセスから同じ保存ディレクトリへ書き込まない。登録はサイトにアクセスできるユーザーに開放し、最大1000アカウント、1アカウント20パスキー、データ更新2MiBまで。認証操作は接続元ごと毎分120回に制限する（リバースプロキシ配下では全員が同じ接続元になる）。公開前に想定人数に合うか確認する。大規模運用ではDB・分散セッション・プロキシを考慮したレート制限への移行が必要。

データをエンドツーエンド暗号化する構成ではない。運用管理者は保存先を読み取れる。自動バックアップ、アカウント削除、メール復旧は含まない。端末実機での顔・指紋・PIN、iOS／AndroidのPWAインストールは別途確認する。

参考： [WebAuthnの安全な接続条件](https://developer.mozilla.org/en-US/docs/Web/API/Web_Authentication_API)、[SimpleWebAuthnのパスキー実装](https://simplewebauthn.dev/docs/advanced/passkeys)、[Caddy HTTPS](https://caddyserver.com/docs/quick-starts/https)。
