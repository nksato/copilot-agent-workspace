# Azure icon cache

このフォルダは、PowerPoint 生成時に使用する Azure アイコンのローカルキャッシュ置き場です。

## 方針

- 実行時に都度ネットワークからダウンロードしない
- SVG マスターと PNG 出力を分離して管理する
- PowerPoint 埋め込み用には PNG を優先する
- SVG は編集・保管用のマスター素材として残す

## 推奨ディレクトリ構成

- `svg/` : 公式 SVG マスター
- `png/` : PPT 生成用の PNG キャッシュ

カテゴリ配下は両方でそろえる:

- `svg/networking/`
- `svg/containers/`
- `svg/ai + machine learning/`
- `png/networking/`
- `png/containers/`
- `png/ai + machine learning/`

## 推奨ファイル名例

- `svg/networking/application-gateway.svg`
- `svg/app services/app-services.svg`
- `svg/ai + machine learning/azure-ai-foundry.svg`
- `png/networking/application-gateway.png`
- `png/app services/app-services.png`
- `png/ai + machine learning/azure-ai-foundry.png`

## 運用メモ

- アイコンは Microsoft の公式 Azure Architecture Icons を利用する
- 日常の生成処理では `png/` を参照する
- SVG マスターは `src/convert_azure_icons_to_png.py` で一括 PNG 化する
- 新サービスが必要になったときだけ SVG を追加し、PNG を再生成する
