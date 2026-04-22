# Azure icon cache

このフォルダは、PowerPoint 生成時に使用する Azure アイコンのローカルキャッシュ置き場です。

## 方針

- 実行時に都度ネットワークからダウンロードしない
- まずは代表的な Azure サービスのアイコンをここに保存する
- PowerPoint 埋め込み用には `png` を優先する
- 公式配布元の `svg` はマスター素材として別途保持してもよい

## 推奨ディレクトリ例

- `network/`
- `compute/`
- `data/`
- `security/`
- `integration/`
- `ai/`

## 推奨ファイル名例

- `network/application-gateway.png`
- `compute/app-service.png`
- `data/sql-database.png`
- `security/key-vault.png`
- `ai/azure-openai.png`

## 運用メモ

- アイコンは Microsoft の公式 Azure Architecture Icons を利用する
- 日常の生成処理ではこのローカルフォルダを参照する
- 新サービスが必要になったときだけ追加する
