import React, { useState, useEffect, useRef } from 'react';
import { MarkdownPreview } from './MarkdownPreview';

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

// 予測テキスト取得用の関数
async function fetchPrediction(text: string): Promise<string> {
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
      });

      if (!response.ok) {
        throw new Error('Failed to fetch prediction');
      }

      const data = await response.json();
      return data.prediction;
    } else {
      // 静的ファイルの場合は、ダミーデータを返す
      const dummyResponses = [
        'これからの時代には、AIと人間の協働が重要になります。',
        '文章作成の効率を飛躍的に高めることができるでしょう。',
        '日本語の自然な文脈を理解し、適切な予測を提供します。',
        'この技術によって、執筆作業が大幅に効率化されます。'
      ];
      const randomIndex = Math.floor(Math.random() * dummyResponses.length);
      return dummyResponses[randomIndex];
    }
  } catch (error) {
    console.error('Prediction error:', error);
    return '';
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

  // 予測テキスト取得関数
  const getPrediction = async (text: string) => {
    if (text.trim() === '' || isIMEComposing) return;

    try {
      setIsLoading(true);
      
      // APIコールを遅延させてスロットリングする
      const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
      await delay(300); // 300ms間隔でAPIを呼び出す

      const fullPredictionText = await fetchPrediction(text);
      // 予測テキストを短縮してからセットする
      const truncatedPrediction = truncatePrediction(fullPredictionText);
      
      // 現在のコンテンツの末尾と予測が同じ場合は表示しない
      if (content.endsWith(truncatedPrediction.trim())) {
        setPrediction('');
      } else {
        setPrediction(truncatedPrediction);
      }
    } catch (error) {
      console.error('Prediction error:', error);
    } finally {
      setIsLoading(false);
    }
  };

  // 内容が変更されたときに予測を取得
  useEffect(() => {
    const timer = setTimeout(() => {
      // 末尾が改行、半角スペース、全角スペースの場合は予測しない
      const lastChar = content.slice(-1);
      const shouldPreventPrediction = lastChar === '\n' || lastChar === ' ' || lastChar === '　';

      // 予測を受け入れた直後でなく、コンテンツがあり、IME入力中でない場合に予測取得
      if (!predictionAcceptedRef.current && content && !isIMEComposing && !shouldPreventPrediction) {
        getPrediction(content);
      } else if (predictionAcceptedRef.current) {
        // フラグが立っていたら、ここでリセットする
        predictionAcceptedRef.current = false;
      } else {
        // 内容が空 or IME入力中 or 末尾が改行/スペースの場合も予測をクリア
        setPrediction('');
      }
    }, 500); // デバウンス処理

    return () => clearTimeout(timer);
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