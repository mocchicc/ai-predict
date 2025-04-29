import React, { useState, useEffect, useRef } from 'react';
import { MarkdownPreview } from './MarkdownPreview';
import { useState as useLocalState } from 'react';

interface PredictiveEditorProps {
  initialContent?: string;
}

// ローカルストレージ関連の関数
const LOCAL_STORAGE_KEY = 'aipredict-content';

function saveToLocalStorage(content: string) {
  if (typeof window !== 'undefined') {
    localStorage.setItem(LOCAL_STORAGE_KEY, content);
  }
}

function getFromLocalStorage(): string {
  if (typeof window !== 'undefined') {
    return localStorage.getItem(LOCAL_STORAGE_KEY) || '';
  }
  return '';
}

// 予測テキスト取得用の関数 (AbortSignalを受け取るように変更)
type FetchPredictionResult = {
  prediction: string;
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
};

async function fetchPrediction(text: string, signal: AbortSignal): Promise<FetchPredictionResult> {
  try {
    // ローカル開発環境かどうかを判断
    // 静的なHTMLとして書き出す場合は、APIではなくダミーデータを使用
    if (typeof window !== 'undefined' && window.location.hostname === 'localhost') {
      // ローカル開発環境では、APIを呼び出す
      const response = await fetch('/api/predict', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ text }),
        signal, // AbortSignalをfetchに渡す
      });

      if (!response.ok) {
        throw new Error('Failed to fetch prediction');
      }

      const data = await response.json();
      return { prediction: data.prediction, usage: data.usage };
    } else {
      // 静的ファイルの場合は、ダミーデータを返す (ここもAbortを考慮できるとなお良いが、一旦省略)
      await new Promise(resolve => setTimeout(resolve, 100)); // ダミーの遅延
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
      const dummyResponses = [
        'これからの時代には、AIと人間の協働が重要になります。',
        '文章作成の効率を飛躍的に高めることができるでしょう。',
        '日本語の自然な文脈を理解し、適切な予測を提供します。',
        'この技術によって、執筆作業が大幅に効率化されます。'
      ];
      const randomIndex = Math.floor(Math.random() * dummyResponses.length);
      return { prediction: dummyResponses[randomIndex] };
    }
  } catch (error: any) {
    if (error.name === 'AbortError') {
      console.log('Fetch aborted');
      return { prediction: '' };
    }
    console.error('Prediction error:', error);
    return { prediction: '' };
  }
}

// 予測テキストを短縮するヘルパー関数
function truncatePrediction(text: string): string {
  if (!text) return '';
  // 日本語の句点、英語のピリオド、感嘆符、疑問符で分割
  const sentenceEndings = /[.。!?]/;
  const match = text.match(sentenceEndings);
  
  if (match && match.index !== undefined) {
    // 最初の文末文字が見つかった場合、そこまでを返す（文末文字も含む）
    return text.substring(0, match.index + 1);
  } else {
    // 文末文字が見つからない場合、最初の数単語（例: 10単語）に制限する
    const words = text.split(/\s+/); // スペースで単語分割
    return words.slice(0, 10).join(' ');
  }
}

type TokenUsage = {
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  prompt: string;
};

// トークン単価（USD）
const INPUT_TOKEN_USD = 0.40 / 1_000_000;
const OUTPUT_TOKEN_USD = 1.60 / 1_000_000;
const USD_TO_JPY = 150;

function toJPY(usd: number): string {
  return `¥${(usd * USD_TO_JPY).toFixed(4)}`;
}
function toUSD(usd: number): string {
  return `$${usd.toFixed(8)}`;
}

// キャレット位置取得ヘルパー
function getCaretInfo(editableDiv: HTMLDivElement | null): {textBefore: string, textAfter: string, caretOffset: number} {
  if (!editableDiv) return {textBefore: '', textAfter: '', caretOffset: 0};
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return {textBefore: '', textAfter: '', caretOffset: 0};
  const range = selection.getRangeAt(0);
  if (!range.collapsed) return {textBefore: '', textAfter: '', caretOffset: 0};
  // contentEditable直下のテキストノードを結合
  let caretOffset = 0;
  let textBefore = '';
  let textAfter = '';
  let found = false;
  function walk(node: Node) {
    if (node.nodeType === Node.TEXT_NODE) {
      if (!found && node === range.startContainer) {
        textBefore += node.textContent?.slice(0, range.startOffset) ?? '';
        textAfter = (node.textContent?.slice(range.startOffset) ?? '') + textAfter;
        caretOffset += range.startOffset;
        found = true;
      } else if (!found) {
        textBefore += node.textContent ?? '';
        caretOffset += node.textContent?.length ?? 0;
      } else {
        textAfter += node.textContent ?? '';
      }
    } else {
      for (let i = 0; i < node.childNodes.length; i++) {
        walk(node.childNodes[i]);
      }
    }
  }
  walk(editableDiv);
  return {textBefore, textAfter, caretOffset};
}

export function PredictiveEditor({ initialContent = '' }: PredictiveEditorProps) {
  // ローカルストレージから初期コンテンツを取得
  const [content, setContent] = useState('');
  const [prediction, setPrediction] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isIMEComposing, setIsIMEComposing] = useState(false);
  const editorRef = useRef<HTMLDivElement>(null);
  const [markdown, setMarkdown] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const predictionAcceptedRef = useRef(false); // 予測を受け入れた直後かのフラグ
  const abortControllerRef = useRef<AbortController | null>(null); // AbortControllerを保持するRef
  const [usage, setUsage] = useState<FetchPredictionResult['usage']>();
  const [usageLog, setUsageLog] = useState<TokenUsage[]>([]);
  const [usageTotal, setUsageTotal] = useState<{prompt: number, completion: number, total: number}>({prompt: 0, completion: 0, total: 0});
  // 積算アコーディオン開閉用
  const [showUsageTotal, setShowUsageTotal] = useLocalState(false);
  // 詳細テキスト開閉用
  const [showDetailIndex, setShowDetailIndex] = useLocalState<number|null>(null);

  // 初期化時にローカルストレージから内容を読み込み
  useEffect(() => {
    const savedContent = getFromLocalStorage();
    if (savedContent) {
      setContent(savedContent);
      // 初期ロード時にDOMも更新
      if (editorRef.current) {
        editorRef.current.innerText = savedContent;
      }
    }
  }, []); // Mount時に一度だけ実行

  // コンテンツが変更されたらローカルストレージに保存
  useEffect(() => {
    if (content) {
      saveToLocalStorage(content);
    }
  }, [content]);

  // キャレット直前までのテキストで予測
  const getPrediction = async (requestText: string, signal: AbortSignal) => {
    // リクエスト開始前にAbortされていないか確認
    if (signal.aborted) return;

    try {
      setIsLoading(true);
      let currentText = content;
      // キャレット直前までのテキストを取得
      if (editorRef.current) {
        const caretInfo = getCaretInfo(editorRef.current);
        currentText = caretInfo.textBefore;
      }
      // 空文字の場合は予測しない
      if (!currentText || currentText.trim() === '') {
        setPrediction('');
        setUsage(undefined);
        return;
      }
      const result = await fetchPrediction(currentText, signal);
      const fullPredictionText = result.prediction;
      setUsage(result.usage);

      // レスポンス取得後にもAbortされていないか確認
      if (signal.aborted || !fullPredictionText) {
        setPrediction('');
        setUsage(undefined);
        return;
      }

      // ★関連性チェック: 現在のcontentがリクエスト時のテキストで始まっているか？
      if (!content.startsWith(currentText)) {
        setPrediction(''); // 関連性がなければ表示しない
        setUsage(undefined);
        return;
      }

      const truncatedPrediction = truncatePrediction(fullPredictionText);

      // 繰り返しチェック (既存)
      if (content.endsWith(truncatedPrediction.trim())) {
        setPrediction('');
        setUsage(undefined);
      } else {
        setPrediction(truncatedPrediction);
        // usage履歴に追加
        if (result.usage) {
          setUsageLog(prev => [
            ...prev,
            {
              prompt_tokens: result.usage?.prompt_tokens ?? 0,
              completion_tokens: result.usage?.completion_tokens ?? 0,
              total_tokens: result.usage?.total_tokens ?? 0,
              prompt: currentText
            }
          ]);
          setUsageTotal(prev => ({
            prompt: prev.prompt + (result.usage?.prompt_tokens ?? 0),
            completion: prev.completion + (result.usage?.completion_tokens ?? 0),
            total: prev.total + (result.usage?.total_tokens ?? 0)
          }));
        }
      }
    } catch (error: any) {
      if (error.name !== 'AbortError') {
        console.error('Prediction error in getPrediction:', error);
        setPrediction(''); // Abort以外のエラーで予測をクリア
        setUsage(undefined);
      }
    } finally {
      // Abortされていなければローディング解除
      if (!signal.aborted) {
         setIsLoading(false);
      }
      // このリクエストに対応するControllerであればRefをクリア
      if (abortControllerRef.current?.signal === signal) {
        abortControllerRef.current = null;
      }
    }
  };

  // 内容が変更されたときに予測を取得 (debounce時間とAbort処理を追加)
  useEffect(() => {
    const currentText = content; // トリガー時のテキストを保持
    const timer = setTimeout(() => {
      const lastChar = currentText.slice(-1);
      const shouldPreventPrediction = lastChar === '\n' || lastChar === ' ' || lastChar === '　';

      if (!predictionAcceptedRef.current && currentText && !isIMEComposing && !shouldPreventPrediction) {
        // 前のリクエストがあればキャンセル
        abortControllerRef.current?.abort();
        // 新しいAbortControllerを作成してRefに保存
        const controller = new AbortController();
        abortControllerRef.current = controller;
        
        // リクエスト時のテキストとsignalを渡す
        getPrediction(currentText, controller.signal);
        
      } else if (predictionAcceptedRef.current) {
        predictionAcceptedRef.current = false;
        setPrediction('');
        // 不要になったかもしれない進行中のリクエストをキャンセル
        abortControllerRef.current?.abort(); 
        abortControllerRef.current = null;
      } else {
        setPrediction('');
        // 不要になったかもしれない進行中のリクエストをキャンセル
        abortControllerRef.current?.abort();
        abortControllerRef.current = null;
      }
    }, 300); // デバウンス時間を短縮 (300ms)

    // クリーンアップ関数
    return () => {
      clearTimeout(timer);
      // コンポーネントアンマウント時や依存配列変更時にもキャンセル
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
    };
  }, [content, isIMEComposing]);

  // テキスト入力ハンドラー
  const handleInput = (e: any) => {
    predictionAcceptedRef.current = false; // ユーザー入力があったらフラグをリセット
    // DOM -> State の同期
    const newContent = e.currentTarget.innerText;
    setContent(newContent);
    
    // 内容が空になったら、予測もクリアする
    if (newContent === '') {
      setPrediction('');
    }
  };

  // キー押下ハンドラー
  const handleKeyDown = (e: any) => {
    if ((e.key === 'Tab' || e.key === 'Enter') && prediction && !isIMEComposing) {
      e.preventDefault();
      // 予測テキストを挿入
      const newContent = content + prediction;
      setContent(newContent);
      setPrediction('');
      predictionAcceptedRef.current = true; // 予測を受け入れたフラグを立てる
      
      // State変更後にDOMも手動更新 & カーソル移動
      if (editorRef.current) {
        editorRef.current.innerText = newContent;
        // カーソルを末尾に移動
        const range = document.createRange();
        const sel = window.getSelection();
        range.selectNodeContents(editorRef.current);
        range.collapse(false); // 末尾にカーソルを移動
        sel?.removeAllRanges();
        sel?.addRange(range);
      }
    }
  };

  // IME 入力検出ハンドラー
  const handleCompositionStart = () => setIsIMEComposing(true);
  const handleCompositionEnd = (e: any) => {
    predictionAcceptedRef.current = false; // ユーザー入力(確定)があったらフラグをリセット
    setIsIMEComposing(false);
    // IME入力完了後、最終的なテキストでコンテンツを更新 (DOM -> State)
    setContent(e.currentTarget.innerText);
  };

  // テキストをクリアする
  const clearText = () => {
    setContent('');
    setPrediction('');
    setUsage(undefined);
    setUsageLog([]);
    setUsageTotal({prompt: 0, completion: 0, total: 0});
    // State変更後にDOMも手動更新
    if (editorRef.current) {
      editorRef.current.innerText = '';
    }
    localStorage.removeItem(LOCAL_STORAGE_KEY);
  };

  return (
    <div className="editor-container">
      <style jsx>{`
        .prediction-text {
          color: #999;
          opacity: 0.8;
          pointer-events: none;
        }
        .editor {
          white-space: pre-wrap;
          word-break: break-word;
          min-height: 200px;
          padding: 1rem;
          border: 1px solid #e2e8f0;
          border-radius: 0.5rem;
          outline: none;
          background: white;
          position: relative;
        }
        .prediction-overlay {
          position: absolute;
          top: 0;
          left: 0;
          width: 100%;
          height: 100%;
          padding: 1rem;
          pointer-events: none;
          white-space: pre-wrap;
          word-break: break-word;
          font: inherit;
        }
        .invisible-content {
          visibility: hidden;
        }
      `}</style>

      <div className="flex justify-between items-center mb-4">
        <h2 className="text-xl font-semibold">AIPredict エディタ</h2>
        <div className="flex items-center gap-4">
          <div className="flex items-center">
            <div className={`w-3 h-3 rounded-full mr-2 ${isLoading ? 'bg-yellow-400' : 'bg-green-500'}`}></div>
            <span className="text-sm">{isLoading ? '予測中...' : '準備完了'}</span>
          </div>
          <div className="flex gap-2">
            <label className="inline-flex items-center cursor-pointer">
              <input 
                type="checkbox" 
                className="sr-only peer"
                checked={markdown}
                onChange={() => setMarkdown(!markdown)}
              />
              <div className="relative w-11 h-6 bg-gray-200 rounded-full peer peer-checked:bg-blue-600 peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-0.5 after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all"></div>
              <span className="ml-2 text-sm font-medium">マークダウン</span>
            </label>
            {markdown && (
              <label className="inline-flex items-center cursor-pointer">
                <input 
                  type="checkbox" 
                  className="sr-only peer"
                  checked={showPreview}
                  onChange={() => setShowPreview(!showPreview)}
                />
                <div className="relative w-11 h-6 bg-gray-200 rounded-full peer peer-checked:bg-blue-600 peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-0.5 after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all"></div>
                <span className="ml-2 text-sm font-medium">プレビュー</span>
              </label>
            )}
          </div>
        </div>
      </div>

      <div className={`${showPreview && markdown ? 'flex gap-4' : ''}`}>
        <div className={`relative mb-4 ${showPreview && markdown ? 'w-1/2' : 'w-full'}`}>
          <div
            ref={editorRef}
            className="editor"
            contentEditable
            suppressContentEditableWarning
            onInput={handleInput}
            onKeyDown={handleKeyDown}
            onCompositionStart={handleCompositionStart}
            onCompositionEnd={handleCompositionEnd}
          />
          {prediction && !isIMEComposing && (
            <div className="prediction-overlay">
              <span className="invisible-content">{content}</span>
              <span className="prediction-text">{prediction}</span>
            </div>
          )}
          {prediction && !isIMEComposing && (
            <div className="absolute bottom-4 left-4 text-sm text-gray-500">
              <span>Tab/Enterキーで予測を採用</span>
            </div>
          )}
        </div>

        {showPreview && markdown && (
          <div className="w-1/2 border rounded-lg p-4 overflow-auto">
            <MarkdownPreview markdown={content} />
          </div>
        )}
      </div>

      <div className="flex justify-between items-center mt-4 mb-2">
        <div></div>
        <button
          onClick={clearText}
          className="bg-red-100 text-red-600 hover:bg-red-200 px-3 py-1 rounded-md text-sm font-medium"
        >
          テキストをクリア
        </button>
      </div>

      <div className="text-sm text-gray-600 dark:text-gray-300 space-y-2">
        <p>💡 <strong>ヒント:</strong> 文章を入力すると、AIが続きを予測します。</p>
        <p>💡 <strong>操作方法:</strong> Tab または Enter キーで予測テキストを挿入できます。</p>
        {usage && (
          <div className="mt-2 p-2 bg-gray-50 dark:bg-gray-800 rounded border text-xs">
            <div>🔎 <strong>トークン使用量（直近）</strong></div>
            <div>
              入力: {usage.prompt_tokens} トークン <span style={{fontSize:'11px',color:'#888'}}>（{toJPY(usage.prompt_tokens * INPUT_TOKEN_USD)} / {toUSD(usage.prompt_tokens * INPUT_TOKEN_USD)}）</span><br />
              出力: {usage.completion_tokens} トークン <span style={{fontSize:'11px',color:'#888'}}>（{toJPY(usage.completion_tokens * OUTPUT_TOKEN_USD)} / {toUSD(usage.completion_tokens * OUTPUT_TOKEN_USD)}）</span><br />
              合計: {usage.total_tokens} トークン <span style={{fontSize:'11px',color:'#888'}}>（{toJPY(usage.prompt_tokens * INPUT_TOKEN_USD + usage.completion_tokens * OUTPUT_TOKEN_USD)} / {toUSD(usage.prompt_tokens * INPUT_TOKEN_USD + usage.completion_tokens * OUTPUT_TOKEN_USD)}）</span>
            </div>
          </div>
        )}
        {usageLog.length > 0 && (
          <div className="mt-2 p-2 bg-gray-50 dark:bg-gray-800 rounded border text-xs">
            <div style={{display:'flex',alignItems:'center',cursor:'pointer'}} onClick={()=>setShowUsageTotal(v=>!v)}>
              <span style={{fontWeight:'bold',marginRight:8}}>▼</span>🔎 <strong>トークン使用量（積算）</strong>
            </div>
            {showUsageTotal && (
              <>
                <div style={{margin:'8px 0'}}>
                  合計: 入力 {usageTotal.prompt} トークン <span style={{fontSize:'11px',color:'#888'}}>（{toJPY(usageTotal.prompt * INPUT_TOKEN_USD)} / {toUSD(usageTotal.prompt * INPUT_TOKEN_USD)}）</span> / 出力 {usageTotal.completion} トークン <span style={{fontSize:'11px',color:'#888'}}>（{toJPY(usageTotal.completion * OUTPUT_TOKEN_USD)} / {toUSD(usageTotal.completion * OUTPUT_TOKEN_USD)}）</span> / 合計 {usageTotal.total} トークン <span style={{fontSize:'11px',color:'#888'}}>（{toJPY(usageTotal.prompt * INPUT_TOKEN_USD + usageTotal.completion * OUTPUT_TOKEN_USD)} / {toUSD(usageTotal.prompt * INPUT_TOKEN_USD + usageTotal.completion * OUTPUT_TOKEN_USD)}）</span>
                </div>
                <div className="mt-2">
                  {usageLog.map((u, i) => (
                    <div key={i} style={{marginBottom: 8}}>
                      <div>
                        #{i+1} 入力: {u.prompt_tokens} / 出力: {u.completion_tokens} / 合計: {u.total_tokens}
                        <button style={{marginLeft:8,fontSize:'11px',color:'#0070f3'}} onClick={()=>setShowDetailIndex(showDetailIndex===i?null:i)}>
                          {showDetailIndex===i ? '▲ 送信テキスト非表示' : '▼ 送信テキスト表示'}
                        </button>
                      </div>
                      {showDetailIndex===i && (
                        <div style={{color:'#888', fontSize:'11px', wordBreak:'break-all',marginTop:2}}>{u.prompt}</div>
                      )}
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
        {markdown && (
          <div className="mt-4 p-3 bg-gray-100 dark:bg-gray-700 rounded">
            <h3 className="font-medium mb-2">マークダウン記法:</h3>
            <ul className="list-disc pl-5 space-y-1">
              <li># 見出し1</li>
              <li>## 見出し2</li>
              <li>**太字**</li>
              <li>*斜体*</li>
              <li>- 箇条書き</li>
              <li>[リンク](URL)</li>
            </ul>
          </div>
        )}
      </div>
    </div>
  );
} 