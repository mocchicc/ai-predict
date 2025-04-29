# AIPredict エディタ 開発ログ

このファイルは、AIPredict エディタの開発経緯や設計意図、技術的な詳細、実装・修正履歴を時系列で記録したものです。
開発者が引き継ぎやすいように詳細に記載しています。

最終更新: 2025年4月29日

---

## 2025年4月29日: プロジェクト初期構築

### プロジェクト目的
- AIによるテキスト予測エディタの開発
- ユーザーが文章を入力する途中で次の文章をセンテンス単位で予測
- Cursorのような文書予測機能をWeb上で実現
- 日本語に完全対応した軽快なUI

### 技術スタック
- **フロントエンド**: Next.js 14.1.0
- **UI**: TailwindCSS 3.3.0
- **言語モデル**: OpenAI API（gpt-3.5-turbo / gpt-4.1-mini）
- **デプロイ**: 静的ファイル出力（`next build && next export`）

### 初期実装内容
- `PredictiveEditor.tsx` を中心に、テキスト入力・AI予測機能を実装
- ローカルストレージによるコンテンツ保存機能
- マークダウンモード・プレビュー機能（`react-markdown`使用）
- シンプルなUI（ライト/ダークモード対応）

### API設計
- `/api/predict` エンドポイントを作成
- レスポンスに `prediction` と `usage` を含める
- 設定は `src/config/ai.ts` で一元管理：
  ```ts
  {
    modelName: 'gpt-3.5-turbo',
    promptTemplate: `以下のテキストの自然な続きを生成してください。...`,
    temperature: 0.7,
    maxTokens: 100
  }
  ```

### 工夫点
- ローカル開発時はAPIを呼び出し、静的書き出し時はダミーデータを返すように分岐
- `window.location.hostname === 'localhost'` での判定
- 日本語入力（IME）検出のため、CompositionEventを監視
- IME入力中は予測を一時停止する仕組み

---

## 2025年4月29日: 予測の応答性改善

### 課題
- 予測リクエストが遅い
- ユーザー入力中に複数リクエストが発生し競合

### 実装内容（コミット: 7c6e1649）
- デバウンス時間を短縮（300ms）
- `AbortController` によるリクエストキャンセル機能
  ```ts
  // 前のリクエストがあればキャンセル
  abortControllerRef.current?.abort();
  // 新しいAbortControllerを作成
  const controller = new AbortController();
  abortControllerRef.current = controller;
  ```
- 関連性チェックを追加
  ```ts
  // 現在のcontentがリクエスト時のテキストで始まっているか？
  if (!content.startsWith(requestText)) {
    setPrediction(''); // 関連性がなければ表示しない
    return;
  }
  ```

### 躓きポイント
- `AbortController` のライフサイクル管理
- 予測テキストの競合時の処理
- クリーンアップ関数でのアボート処理

---

## 2025年4月29日: トークン使用量の可視化

### 要望内容（コミット: 373b80dc）
- AI APIのトークン使用量（prompt, completion, total）を画面下部に表示

### 実装内容
- APIレスポンスに `usage` 情報を追加
  ```ts
  const usage = completion.usage ? {
    prompt_tokens: completion.usage.prompt_tokens,
    completion_tokens: completion.usage.completion_tokens,
    total_tokens: completion.usage.total_tokens
  } : undefined;
  ```
- フロントエンドでusage情報を受け取り・表示
  ```tsx
  const [usage, setUsage] = useState<FetchPredictionResult['usage']>();
  const [usageLog, setUsageLog] = useState<TokenUsage[]>([]);
  const [usageTotal, setUsageTotal] = useState<{prompt: number, completion: number, total: number}>({...});
  ```
- 使用量履歴をuseStateで積算管理
  ```tsx
  setUsageTotal(prev => ({
    prompt: prev.prompt + (result.usage?.prompt_tokens ?? 0),
    completion: prev.completion + (result.usage?.completion_tokens ?? 0),
    total: prev.total + (result.usage?.total_tokens ?? 0)
  }));
  ```

### 躓きポイント
- usage情報がない場合のフォールバック処理
- usageの積算値と直近値の混同に注意
- リクエストキャンセル時のusage状態管理

---

## 2025年4月29日: トークン料金の日本円換算表示

### 要望内容（コミット: a9178f6b）
- トークン数の横に、USD→JPY換算料金を表示
- レート: 1USD = 150JPY
- GPT-4.1 miniの料金: 入力 $0.40/百万トークン、出力 $1.60/百万トークン

### 実装内容
- 単価を定数として定義
  ```ts
  const INPUT_TOKEN_USD = 0.40 / 1_000_000;  // $0.40 per million tokens
  const OUTPUT_TOKEN_USD = 1.60 / 1_000_000; // $1.60 per million tokens
  const USD_TO_JPY = 150;
  ```
- 変換ヘルパー関数の作成
  ```ts
  function toJPY(usd: number): string {
    return `¥${(usd * USD_TO_JPY).toFixed(4)}`;
  }
  function toUSD(usd: number): string {
    return `$${usd.toFixed(8)}`;
  }
  ```
- 各トークン数（Input/Output/Total）ごとに個別計算
- 積算にも対応

### 工夫点
- 小数点以下の桁数調整（toFixed）
- Input/Output別々の単価設定
- 変換ロジックを関数に分離し再利用可能に

---

## 2025年4月29日: UX最適化

### 要望内容（コミット: 1cb10636）
- 情報量が多くなり、見やすく・使いやすくしたい

### 実装内容
1. **表示の最適化**
   - ドル・円換算は小さな文字で補足表示
   ```tsx
   <span style={{fontSize:'11px',color:'#888'}}>（{toJPY(usage.prompt_tokens * INPUT_TOKEN_USD)} / {toUSD(usage.prompt_tokens * INPUT_TOKEN_USD)}）</span>
   ```
   - ラベルを日本語に統一（Input→入力、Output→出力、Total→合計）

2. **積算表示の改善**
   - アコーディオン形式で折りたたみ可能に
   ```tsx
   // 積算アコーディオン開閉用
   const [showUsageTotal, setShowUsageTotal] = useLocalState(false);
   
   <div style={{display:'flex',alignItems:'center',cursor:'pointer'}} onClick={()=>setShowUsageTotal(v=>!v)}>
     <span style={{fontWeight:'bold',marginRight:8}}>▼</span>🔎 <strong>トークン使用量（積算）</strong>
   </div>
   {showUsageTotal && (
     <>
       {/* 内容 */}
     </>
   )}
   ```

3. **送信テキスト表示の改善**
   - デフォルトは非表示、ボタンで個別に展開
   ```tsx
   // 詳細テキスト開閉用
   const [showDetailIndex, setShowDetailIndex] = useLocalState<number|null>(null);
   
   <button onClick={()=>setShowDetailIndex(showDetailIndex===i?null:i)}>
     {showDetailIndex===i ? '▲ 送信テキスト非表示' : '▼ 送信テキスト表示'}
   </button>
   ```

### 躓きポイント
- Reactのイベント伝播でアコーディオンとボタンの挙動が競合しないよう注意
- `useState` のインポート衝突を避けるためエイリアス使用（`useLocalState`）
- スタイリングとレイアウトの調整

---

## 2025年4月30日: ロールバックと積算料金表示の安定化

### 内容
- 予測表示・カーソル位置・改行挙動の複雑な修正を一旦ロールバックし、安定していたバージョン（コミット: 9885b20e）に戻した
- 積算トークン表示に日本円での総料金を追加
- README, DEVLOG も現状に合わせて更新

### コメント
- 予測表示の挙動はシンプルな実装が一番安定することが多い
- 今後はUI/UXやビジネス化、スマホ対応などの方向でブラッシュアップを検討

---

## 技術的詳細・Tips

### ローカルストレージ
- キー: `aipredict-content`
- 保存・取得ロジックをヘルパー関数化
  ```ts
  function saveToLocalStorage(content: string) {
    if (typeof window !== 'undefined') {
      localStorage.setItem(LOCAL_STORAGE_KEY, content);
    }
  }
  ```

### APIエラー処理
- AbortSignal対応でキャンセル可能
- エラー時は空文字列を返却
- API通信中のローディング状態を管理

### 予測テキストの処理
- テキスト切り詰め処理（truncatePrediction）
  ```ts
  function truncatePrediction(text: string): string {
    if (!text) return '';
    // 日本語の句点、英語のピリオド、感嘆符、疑問符で分割
    const sentenceEndings = /[.。!?]/;
    const match = text.match(sentenceEndings);
    // 最初の文末文字まで...
  }
  ```
- 重複チェック（入力済みテキストと予測が重複しないよう）

### UI/UX
- contentEditableを活用した編集領域
- マークダウンプレビュー機能
- ダークモード対応
- 予測テキストのスタイリング（グレーアウト表示）

---

## 今後の課題

### 機能拡張
- API切り替え機能（複数のAIモデルに対応）
- トークン料金の変動対応（管理画面）
- ユーザー認証と履歴管理
- 文書保存・共有機能

### パフォーマンス
- 予測精度のチューニング
- APIプロンプトの最適化
- ストリーミングAPIの活用

### UX
- モバイル対応の強化
- キーボードショートカットの拡充
- テーマカスタマイズ

---

このログは開発の進行に合わせて随時更新されます。変更履歴や詳細な実装情報を時系列で記録し、開発の経緯や意図を明確に残すことを目的としています。 