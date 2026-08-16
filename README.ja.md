# testability-lint

[English / 英語版はこちら](./README.md)

描画済みのページを検査して、**「自動テストから一意に特定できるか」**を報告します。

アクセシビリティ検査 (axe など) と目的が重なりますが、同じではありません。

```html
<form><button type="submit">送信</button></form>
<form><button type="submit">送信</button></form>
```

これは**アクセシビリティ上は問題ありません**。スクリーンリーダー利用者はフォームの構造を辿れるので、どちらのボタンかを取り違えません。一方 `getByRole('button', { name: '送信' })` は 2 つに当たって落ちます。**人間には曖昧でないが、ロケータには曖昧**という領域があり、そこを埋めるのがこのライブラリです。

## インストール

```bash
npm install --save-dev testability-lint
```

Playwright の `Page` を渡して使うので、`playwright-core` が peer dependency です (`@playwright/test` を使っていればすでに入っています)。

## 使い方

```js
import { expect, test } from '@playwright/test';
import { analyzeTestability, formatFindings } from 'testability-lint';

test('タスク画面がロールベースのロケータで操作できる形になっている', async ({ page }) => {
  await page.goto('/tasks/1/');

  const findings = await analyzeTestability(page);
  expect(findings, formatFindings(findings)).toHaveLength(0);
});
```

問題があると、アサーションのメッセージが「何が」「どこで」を示します。

```
[error] ambiguous-control
  target: link "開く"
  link "開く" appears 2 times inside navigation "タスク操作", so a locator matches all
  of them. Give the enclosing form, region, or list item an accessible name to scope to.
```

> 実行時のメッセージは英語です。ロールや名前など、ページから取った文字列はそのまま表示されます。

### オプション

```js
await analyzeTestability(page, {
  rules: ['ambiguous-control'], // 検査するルールを絞る
  root: page.getByRole('main'), // 検査範囲を限定する (既定は page.locator('body'))
});
```

`root` は曖昧さの検査と `aria-label` の検査の両方に効きます。ページ全体を一度に直さなくても、領域ごとに少しずつ導入できます。

### 段階的に導入する

`analyzeTestability` はデータを返すだけなので、どこで落とすかは自分で決められます。まずは `error` だけで落とし、warning は宿題として溜めていくのが始めやすい形です。

```js
const findings = await analyzeTestability(page);
const errors = findings.filter((f) => f.severity === 'error');
expect(errors, formatFindings(errors)).toHaveLength(0);
```

## ルール

| ルール                   | 深刻度  | 内容                                                                                            |
| ------------------------ | ------- | ----------------------------------------------------------------------------------------------- |
| `ambiguous-control`      | error   | 同じ (role, 名前) の操作要素が複数あり、名前付きの祖先でも区別できない                          |
| `unnamed-control`        | error   | 操作要素にアクセシブルネームが無い                                                              |
| `ineffective-aria-label` | error   | 名前を持てない role (`<p>` / `<span>` など) への `aria-label`。支援技術にもロケータにも効かない |
| `redundant-aria-label`   | warning | 中身から名前が決まる要素への、中身と同じ `aria-label`                                           |
| `label-not-in-name`      | error   | 操作できる要素の名前に可視テキストが含まれない (WCAG 2.5.3 Label in Name)                       |

## `aria-label` は足せばいいわけではない

このライブラリは「`aria-label` が足りない」だけでなく、**「付けすぎ」も報告します**。

```html
<!-- ✗ ineffective: <p> は名前を持てないので、この aria-label はどこにも効かない -->
<p aria-label="説明">タスクの説明</p>

<!-- ✗ redundant: button は中身から名前が決まるので不要。残すと、表示文言を変えたときに
     名前だけ古いまま取り残される -->
<button aria-label="削除">削除</button>

<!-- ✗ label-not-in-name: 名前が「送信」なので、「確定」と言っても押せない -->
<button aria-label="送信">確定</button>

<!-- ○ 中身がアイコンだけで、導出できる名前が無いので与える -->
<button aria-label="閉じる"><svg …></svg></button>

<!-- ○ landmark やグループは中身から名前が決まらないので、名前を与えてよい -->
<nav aria-label="ページ送り">…</nav>
<form aria-label="コメント">…</form>
```

**原則: 中身から名前が導出できる要素には `aria-label` を付けない。** 導出できない要素 (landmark・グループ・アイコンのみのボタン) にだけ付けます。

これは細かい作法の話ではありません。ボタンに `aria-label` を付けると、そのボタンの名前の出どころが 2 つになります。表示文言を変えても `aria-label` は取り残されるので、**誰にも見えない文字列を指したまま、テストは通り続けます**。

## 曖昧さの直し方

`ambiguous-control` が出たら、テスト専用の属性 (`data-testid`) は**最後の手段**にしてください。まず、囲っている要素に名前を与えられないかを検討します。

```html
<!-- Before: 2 つの「送信」を区別できない -->
<form><button>送信</button></form>
<form><button>送信</button></form>

<!-- After: 名前を与えたフォームは特定できるので、その下のボタンを絞り込める -->
<form aria-label="コメント"><button>送信</button></form>
<form aria-label="添付ファイル"><button>送信</button></form>
```

```js
page.getByRole('form', { name: 'コメント' }).getByRole('button', { name: '送信' });
```

一覧や表の行なら、行そのものに名前を持たせます。

```html
<li aria-label="TB-1"><a href="/1">編集</a></li>
<li aria-label="TB-2"><a href="/2">編集</a></li>
```

```js
page.getByRole('listitem', { name: 'TB-1' }).getByRole('link', { name: '編集' });
```

この直し方には、`data-testid` と違って**実利用者にも意味がある**という利点があります。スクリーンリーダーはどの行にいるかを読み上げますし、テストがなぞる構造と人がたどる構造が同じものになります。

名前さえあれば、次の role を持つ祖先はどれでもスコープとして使えます: `form` / `region` / `navigation` / `group` / `banner` / `main` / `complementary` / `contentinfo` / `dialog` / `search` / `table` / `grid` / `list` / `listitem` / `row` / `tabpanel` / `article`。

## 検出できないもの

「問題なし」が何を意味しないのかを、正直に書いておきます。

- **いま描画されていないもの** — 閉じた `<details>`、たたまれたメニュー、開いていないダイアログの中身はアクセシビリティツリーに出ないため、検査されません。開いた状態でもう一度 `analyzeTestability()` を呼んでください。
- **データによって変わる名前** — ログインユーザー名やプロジェクト名が名前になる要素は、手元のデータでは一意でも本番では曖昧になりえます。これは「ある 1 回の描画のスナップショット」であって、証明ではありません。
- **アクセシブルネームの厳密な計算** — 曖昧さの検査は Playwright のアクセシビリティスナップショット (正確) を通しますが、`aria-label` の検査は意図的に簡略化した role 推定を使っており、HTML-AAM / accname の完全な実装ではありません。珍しい要素では role を取り違えることがあります。
- **DOM の命名の外にあるもの** — 色コントラスト、フォーカス順序、キーボードトラップは対象外です。

## axe との使い分け

「テストが書けない/壊れた」原因を実プロジェクトから集め、両方に当てた結果です。

| 実際に困った形                                         | axe                                                                | testability-lint           |
| ------------------------------------------------------ | ------------------------------------------------------------------ | -------------------------- |
| 名前の無いフォームが 2 つ並ぶ                          | –                                                                  | ✓ `ambiguous-control`      |
| 一覧に同じ文言のリンクが並ぶ                           | –                                                                  | ✓ `ambiguous-control`      |
| 名前を持てない要素への `aria-label` (`<p>` / `<span>`) | ⚠︎ `aria-prohibited-attr`、ただし _要確認_ 扱い                     | ✓ `ineffective-aria-label` |
| 名前に可視テキストが含まれない                         | ⚠︎ `label-content-name-mismatch`、experimental を有効にしたときのみ | ✓ `label-not-in-name`      |
| 名前の無いボタン                                       | ✓ `button-name`                                                    | ✓ `unnamed-control`        |
| ラベルの無い入力                                       | ✓ `label`                                                          | ✓ `unnamed-control`        |
| 名前の無い landmark が重複                             | ✓ `landmark-unique`                                                | –                          |
| 閉じた開閉メニューの中身                               | –                                                                  | –                          |

axe-core 4.13.0 で、`tests/` のフィクスチャに対して実測しました。⚠︎ は「axe も気づくが、ビルドを落とせる violation としては出ない」という意味です。

**両方を併用してください。** 色コントラスト・見出し順・landmark の一意性・ARIA 属性の妥当性は axe の領分で、このライブラリは扱いません。ロケータの曖昧さはこのライブラリの領分で、axe が気にする理由はありません。

## 動作条件

- Node.js 20 以降
- Playwright 1.40 以降 (`locator.ariaSnapshot()`)

## 開発

```bash
npm install
npx playwright install chromium
npm test          # Playwright の自己テスト。断片 HTML を描画して検査結果を確かめる
npm run lint
npm run format
npm run typecheck # src/index.d.ts が API と合っているかを確認する
```

すべてのルールは `setContent` で断片 HTML を描画して検査しているので、サーバーもアプリも要りません。

このパッケージはソースをそのまま公開します。ビルド工程もバンドラも無く、型定義は生成物ではなく手書きの `src/index.d.ts` です。コンパイルするものがほとんど無いからでもありますが、もう一つ理由があります。`src/aria-label.js` は `page.evaluate` でページ内に送り込まれて実行されるため、**読むコードとブラウザで動くコードを同じもの**にしておきたいからです。トランスパイラがヘルパ参照を差し込むと、その参照はページ側に存在せず壊れます。

## ライセンス

MIT © Takuya Suemura
