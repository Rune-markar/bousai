# ローカル環境とデモ環境の分離

## 境界

| 対象 | ローカル | デモ |
| --- | --- | --- |
| Vite mode | `local-app` | `demo` |
| 開発ポート | `5173` | `5174` |
| Node配信ポート | `4173` | `4174` |
| ビルド出力 | `dist/` | `dist-demo/` |
| ブラウザ保存キー | `sonae-note-state-v1` | `sonae-note-demo-state-v1` |
| Nodeアプリ内API | 有効 | 無効 |
| パスキー個人管理 | 有効 | 無効 |
| オフライン再起動 | オンライン認証後12時間以内 | 初回表示後に利用可 |
| 商品検索 | 同一オリジンAPIを優先 | Open Food Factsへ直接接続 |
| PWAキャッシュ接頭辞 | `sonae-note-local` | `sonae-note-demo` |

ローカル環境は従来の保存キーを維持するため、既存データをそのまま読み込みます。デモ環境は従来キーを読まず、デモ専用キーだけを読み書きします。環境を間違えた場合にローカルへ暗黙フォールバックしないよう、未定義の環境名はビルドを失敗させます。

## 実行

別々のターミナルで同時に起動できます。

```text
npm run dev:local
npm run dev:demo
```

本番相当の静的成果物とNode配信も分かれます。

```text
npm run build:local && npm run start:local
npm run build:demo && npm run start:demo
```

GitHub Pagesは `.github/workflows/deploy-pages.yml` からデモビルドだけを公開します。

## 設定の扱い

- ブラウザへ公開してよい値だけを `VITE_` 接頭辞の変数にします。秘密情報は置きません。
- `APP_BASE` は配信パス、`PUBLIC_URL` はQRコード候補、`APP_CONTACT_URL` はNode側の商品API識別子です。
- 個人用ホストの `PASSKEY_SETUP_SECRET` は初回登録とパスキー復旧の両方を許可します。十分長い値を使い、ブラウザデータやJSONバックアップとは別の安全な場所で管理します。
- デモ用の非秘密設定は `.env.demo` で管理します。端末固有値や秘密情報はコミットしません。
- 同じホストへ両環境を配置する場合は、オリジンまたは `APP_BASE` を分けます。Service Workerのスコープまで完全に分離するため、同じオリジン・同じパスへ両方を配置しません。

新しい環境を増やす場合は、`src/appEnvironment.js` のプロファイル、Viteの出力先・ポート、サーバーのAPI可否、CIの配信先を一組として追加します。


## 複数ユーザーの個人用サイト（personal）

[本番の個人用サイト](https://sonae-memo-personal.rune-markar.workers.dev/)はCloudflare Workersで配信し、認証情報と利用者別の備蓄データはSQLite Durable Objectsに保存する。更新手順は[Workers版の運用](personal-workers.md)を参照。GitHub Pagesの配備では個人用サイトは更新されない。

`VITE_APP_ENV=personal` / Vite mode `personal` を追加。開発5175、Node配信4175、出力`dist-personal/`。`npm run dev:personal`、`npm run build:personal`、`PASSKEY_ORIGIN=https://... npm run start:personal` を使う。

- `/api/account/*` の専用認証とユーザー別サーバー保存を使用。一人用 `/api/passkey/*` は個人用サイトで無効。
- CookieはHttpOnly、SameSite=Strict、HTTPS時Secure。有効期限は12時間の固定期限。Node版は再起動時に再ログイン。Workers版では期限付きのセッションを永続化する。
- 認証器が選択したパスキーから本人を特定。表示名の一致だけでは同じユーザーにならない。
- 個人データはセッションのユーザーIDだけで保存先を決定。要求ヘッダーのIDとの不一致も拒否し、別タブでのアカウント切替による誤保存を防ぐ。
- 未送信の変更はユーザーID別のsessionStorage。旧localStorage／demoデータは自動では読まない。JSON取り込み前コピーもユーザー別キー。
- オフラインでは開いているページを編集できるがサーバーへ未送信と表示。新しいログインと再読込後の認証には接続が必要。未送信分を残したままタブを閉じると失う可能性があるため、ファイル保存を案内する。
- 同時編集はrevision一致時のみ保存。競合時は未送信データをファイル保存してからサーバー版を読み込む。
- 復旧コードはユーザーごとに発行し、サーバーにはハッシュだけを保存。復旧でコードを更新し、旧パスキーと旧セッションを失効。

運用・制約は [personal-hosting.md](personal-hosting.md) を参照。
