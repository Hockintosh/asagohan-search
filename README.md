# あさごはんサーチ（東京・神奈川 朝ごはん特化検索Webアプリ）

Yahoo!ローカルサーチAPI × Cloudflare Pages（無料枠）で動作する、朝ごはん特化の飲食店検索Webアプリです。

## ファイル構成
- `index.html` : 画面本体（スマホ最適化UI・Leafletマップ・詳細ボトムシート）
- `functions/api/search.js` : Cloudflare Pages Functions（Yahoo! APIキーを安全に隠して通信するサーバー処理）

## 公開手順（概要）
1. Yahoo! JAPAN デベロッパーネットワークで無料の Client ID（アプリケーションID）を発行する
2. GitHubに新しいリポジトリを作成し、このフォルダ内のファイル（`index.html` と `functions/`）をアップロードする
3. Cloudflare Pages で GitHub リポジトリを連携してデプロイする（ビルドコマンドは空欄）
4. Cloudflare Pages の「設定 > 環境変数」に `YAHOO_APP_ID` として Yahoo! の Client ID を登録し、再デプロイする
