# スライド配置ルール標準化ガイド

## 目的

アイコン配置のブレを防ぎ、複数人・複数回の作成でも同じ見た目を再現できるようにする。

## スコープ

- 対象: `output/slides/**/*.svg`
- 対象要素: 製品タイトル行のアイコン、タイトル、サブタイトル、区切り線
- 非対象: 図中ノードの小アイコン、装飾用途アイコン

## 運用原則

1. 製品アイコンは必ず製品名の直前に置く。
2. 製品アイコンを装飾として右上に置かない。
3. 座標はスライドごとの手調整を禁止し、トークン値のみ使う。
4. 修正は PPT ではなく SVG を編集して再生成する。

## レイアウトトークン

トークン本体は [icon-layout-tokens.json](icon-layout-tokens.json) を参照する。

| 項目 | 値 | 説明 |
|---|---:|---|
| slideWidth | 960 | スライド幅 |
| slideHeight | 540 | スライド高 |
| titleBlockX | 80 | タイトルブロック開始 X |
| titleBlockY | 148 | タイトルブロック開始 Y |
| productIconSize | 56 | タイトル前アイコンの標準サイズ |
| titleGap | 20 | アイコンと製品名の間隔 |
| titleTextY | 190 | 製品名ベースライン |
| subtitleTextY | 290 | サブタイトルベースライン |
| accentLineY | 250 | 区切り線 Y |

## 実装ルール

### 1. タイトル行

- アイコン位置: `(titleBlockX, titleBlockY)`
- タイトル位置: `x = titleBlockX + productIconSize + titleGap`, `y = titleTextY`
- サブタイトル位置: `x = タイトルと同じ`, `y = subtitleTextY`
- 区切り線位置: `x = タイトルと同じ`, `y = accentLineY`

### 2. 例（SVG）

```xml
<image x="80" y="148" width="56" height="56" href=".../product.png"/>
<text x="156" y="190" font-family="Segoe UI" font-size="44" font-weight="bold" fill="#FFFFFF">製品名</text>
<rect x="156" y="250" width="120" height="4" fill="url(#accentLine)" rx="2"/>
<text x="156" y="290" font-family="Segoe UI" font-size="22" fill="#B0C4D8">説明文</text>
```

## レビュー観点

- 製品アイコンはタイトル直前か
- 右上の製品アイコンが残っていないか
- 位置がトークン値から逸脱していないか
- 1枚目とN枚目で同じ見た目規則になっているか

## 変更管理

1. ルール変更時は `icon-layout-tokens.json` を先に更新する。
2. 変更理由を `document.md` の更新履歴へ追記する。
3. 過去スライドへ反映する場合は一括変換を実施する。

## 更新履歴

- 2026-04-28: 初版作成（製品アイコンを製品名の前に統一）
