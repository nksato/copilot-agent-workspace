---
name: slide-layout-governance
description: 'スライドのアイコン配置を標準化し、複数スライドで位置ブレを防ぐスキル。USE WHEN: "アイコン位置がズレる", "製品アイコンをタイトル前に置く", "スライド配置ルールを統一", "SVGスライドの再現性を上げる", "タイトル行のレイアウトを固定", "チェックリストでレビュー"。'
---

# Slide Layout Governance

## 概要

SVG ベースのスライドで、製品アイコンとタイトル配置のばらつきを防ぐ。
「人が守る運用ルール」と「機械可読トークン」を併用し、再現性を確保する。

## 参照ファイル

- `docs/standards/slide-layout/rules.md`
- `docs/standards/slide-layout/icon-layout-tokens.json`
- `docs/standards/slide-layout/icon-placement-checklist.md`

## 使う場面

- 同一デザインテーマで複数スライドを作成する
- タイトル前の製品アイコン位置がスライドごとに変わる
- 右上など装飾位置に製品アイコンが紛れ込む
- SVG -> PPTX 変換後に手調整が増えて崩れやすい

## 使わない場面

- 一枚物のラフ作成で再利用を想定しない場合
- 製品アイコンではなく図中ノードの小アイコン整列
- 一般ドキュメント作成（提案書、議事録）

## ルール（必須）

1. 製品アイコンは必ず製品名の直前に置く。
2. 製品アイコンを右上の装飾用途で配置しない。
3. タイトル行の座標はトークンから計算し、手入力で都度調整しない。
4. 位置調整は PPT ではなく SVG 側で行い、再生成する。

## 実行フロー

1. `icon-layout-tokens.json` を読み、対象スライドのタイトル行座標を決める。
2. 対象 SVG の `<image>` と `<text>` を、トークン規約に合わせて配置する。
3. 不要な装飾アイコン（右上の製品アイコンなど）を除去する。
4. `icon-placement-checklist.md` でレビューする。
5. 必要に応じて `src/svg2pptx.py` で再変換し、最終確認する。

## 最低限の配置テンプレート

```xml
<image x="80" y="148" width="56" height="56" href=".../product.png"/>
<text x="156" y="190" font-family="Segoe UI" font-size="44" font-weight="bold" fill="#FFFFFF">製品名</text>
<rect x="156" y="250" width="120" height="4" fill="url(#accentLine)" rx="2"/>
<text x="156" y="290" font-family="Segoe UI" font-size="22" fill="#B0C4D8">説明文</text>
```

## レビュー基準

- 製品アイコンはタイトル直前か
- タイトルとサブタイトルの X は揃っているか
- 右上に製品アイコンが残っていないか
- 座標がトークン値から逸脱していないか

## 期待成果

- スライド間の見た目が揃う
- 修正コストが下がる
- レビュー観点が固定化される
- SVG を Source of Truth とする運用が定着する
