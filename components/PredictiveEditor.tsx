import React, { useState, useEffect, useRef } from 'react';
import { MarkdownPreview } from './MarkdownPreview';
import { useState as useLocalState } from 'react';
import aiConfig, { getModelConfig } from '../src/config/ai';

interface PredictiveEditorProps {
  initialContent?: string;
}

// ローカルストレージ関連の関数
const LOCAL_STORAGE_KEY = 'aipredict-content';
const SETTINGS_STORAGE_KEY = 'aipredict-settings';

// ローカル保存設定情報
interface EditorSettings {
  modelName: string;
  temperature: number;
}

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

function saveSettingsToLocalStorage(settings: EditorSettings) {
  if (typeof window !== 'undefined') {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  }
}

function getSettingsFromLocalStorage(): EditorSettings {
  if (typeof window !== 'undefined') {
    const savedSettings = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (savedSettings) {
      return JSON.parse(savedSettings);
    }
  }
  // デフォルト設定を返す
  return {
    modelName: aiConfig.modelName,
    temperature: aiConfig.temperature
  };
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

async function fetchPrediction(text: string, signal: AbortSignal, modelName: string, temperature: number): Promise<FetchPredictionResult> {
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
        body: JSON.stringify({ 
          text,
          modelName,
          temperature
        }),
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
      return { 
        prediction: dummyResponses[randomIndex],
        usage: {
          prompt_tokens: Math.floor(Math.random() * 50) + 10,
          completion_tokens: Math.floor(Math.random() * 20) + 5,
          total_tokens: Math.floor(Math.random() * 70) + 15
        }
      };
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
  
  // 複数の文末記号に対応
  const sentenceEndings = /[.。!?！？]/;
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
  modelName: string; // 使用したモデル名を追加
};

// USD/JPY為替レート
const USD_TO_JPY = aiConfig.usdToJpy;

function toJPY(usd: number): string {
  return `¥${(usd * USD_TO_JPY).toFixed(4)}`;
}
function toUSD(usd: number): string {
  return `$${usd.toFixed(8)}`;
}

export function PredictiveEditor({ initialContent = '' }: PredictiveEditorProps) {
  // ローカルストレージから初期コンテンツと設定を取得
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
  // 最後のリクエストテキストを記憶
  const lastRequestTextRef = useRef('');
  // カーソル位置
  const [cursorPosition, setCursorPosition] = useState<number | null>(null);
  // 設定パネル
  const [showSettings, setShowSettings] = useState(false);
  // モデル設定
  const [modelName, setModelName] = useState(aiConfig.modelName);
  const [temperature, setTemperature] = useState(aiConfig.temperature);
  
  // 現在選択されているモデルの設定を取得
  const currentModelConfig = getModelConfig(modelName);
  const inputTokenPrice = currentModelConfig.inputTokenPrice / 1_000_000;
  const outputTokenPrice = currentModelConfig.outputTokenPrice / 1_000_000;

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
    
    // 設定の読み込み
    const savedSettings = getSettingsFromLocalStorage();
    setModelName(savedSettings.modelName);
    setTemperature(savedSettings.temperature);
  }, []); // Mount時に一度だけ実行

  // コンテンツが変更されたらローカルストレージに保存
  useEffect(() => {
    if (content) {
      saveToLocalStorage(content);
    }
  }, [content]);
  
  // 設定が変更されたらローカルストレージに保存
  useEffect(() => {
    saveSettingsToLocalStorage({
      modelName,
      temperature
    });
  }, [modelName, temperature]);

  // カーソル位置を追跡する関数
  const trackCursorPosition = () => {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;
    
    const range = selection.getRangeAt(0);
    const preCaretRange = range.cloneRange();
    if (editorRef.current) {
      preCaretRange.selectNodeContents(editorRef.current);
      preCaretRange.setEnd(range.endContainer, range.endOffset);
      const position = preCaretRange.toString().length;
      setCursorPosition(position);
    }
  };

  // キャレット直前までのテキストで予測
  const getPrediction = async (requestText: string, signal: AbortSignal) => {
    // リクエスト開始前にAbortされていないか確認
    if (signal.aborted) return;

    try {
      setIsLoading(true);
      // 元の安定方式：content全体をAPIに送る
      if (!content || content.trim() === '') {
        setPrediction('');
        setUsage(undefined);
        return;
      }
      
      // リクエストテキストを保存
      lastRequestTextRef.current = content;
      
      // 最後の数文字を強調するために、最後の段落か文を取得する
      let contextText = content;
      // 最後の数行（最大3行）を抽出して強調
      const lines = content.split('\n');
      const recentLines = lines.slice(-3).join('\n');
      
      // 文脈重視のリクエスト文を作成
      const enhancedText = content + "\n\n[直前の文脈: " + recentLines.slice(-150) + "]";
      
      const result = await fetchPrediction(enhancedText, signal, modelName, temperature);
      const fullPredictionText = result.prediction;
      setUsage(result.usage);

      // レスポンス取得後にもAbortされていないか確認
      if (signal.aborted || !fullPredictionText) {
        setPrediction('');
        setUsage(undefined);
        return;
      }

      // 関連性チェック: 現在のcontentがリクエスト時のテキストと一致するか確認
      if (content !== lastRequestTextRef.current) {
        setPrediction(''); // 関連性がなければ表示しない
        setUsage(undefined);
        return;
      }

      const truncatedPrediction = truncatePrediction(fullPredictionText);

      // 予測テキストが入力の末尾と重複していないか確認
      // 重複がある場合は重複部分を削除して表示する
      let cleanedPrediction = truncatedPrediction;
      if (truncatedPrediction && content) {
        // 入力テキストの末尾が予測テキストの先頭部分と一致するかチェック
        let maxMatchLength = Math.min(content.length, truncatedPrediction.length);
        let matchLength = 0;
        
        // 末尾から一致する最大の長さを見つける
        for (let i = 1; i <= maxMatchLength; i++) {
          if (content.endsWith(truncatedPrediction.substring(0, i))) {
            matchLength = i;
          }
        }
        
        // 重複部分を削除
        if (matchLength > 0) {
          cleanedPrediction = truncatedPrediction.substring(matchLength);
        }
      }

      // 繰り返しチェック (既存)
      if (content.endsWith(cleanedPrediction.trim())) {
        setPrediction('');
        setUsage(undefined);
      } else {
        setPrediction(cleanedPrediction);
        // usage履歴に追加
        if (result.usage) {
          setUsageLog(prev => [
            ...prev,
            {
              prompt_tokens: result.usage?.prompt_tokens ?? 0,
              completion_tokens: result.usage?.completion_tokens ?? 0,
              total_tokens: result.usage?.total_tokens ?? 0,
              prompt: content,
              modelName: modelName // 使用したモデル名を記録
            }
          ]);
          
          // 積算に加算
          setUsageTotal(prev => ({
            prompt: prev.prompt + (result.usage?.prompt_tokens ?? 0),
            completion: prev.completion + (result.usage?.completion_tokens ?? 0),
            total: prev.total + (result.usage?.total_tokens ?? 0)
          }));
        }
      }
    } catch (error) {
      console.error('Prediction error:', error);
      setPrediction('');
      setUsage(undefined);
    } finally {
      setIsLoading(false);
    }
  };

  // テキスト入力に応じて予測を取得
  useEffect(() => {
    if (isIMEComposing || predictionAcceptedRef.current) {
      predictionAcceptedRef.current = false; // 次のタイミングのために戻す
      return;
    }

    const timer = setTimeout(() => {
      // 以下の場合は予測しない:
      // - コンテンツが空の場合
      // - IME変換中の場合
      // - 改行で終わる場合
      // - 文末記号で終わる場合（「、」と「,」は除外）
      const endsWithNewline = content.endsWith('\n');
      const endsWithSentenceEnd = /[.。!?！？]$/.test(content); // 「、」と「,」を除外
      
      if (content && !isIMEComposing && !endsWithNewline && !endsWithSentenceEnd) {
        // 前のリクエストがあればキャンセル
        abortControllerRef.current?.abort();
        // 新しいAbortControllerを作成
        const controller = new AbortController();
        abortControllerRef.current = controller;
        
        // 予測を取得
        getPrediction(content, controller.signal);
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
    
    // カーソル位置を追跡
    trackCursorPosition();
  };

  // キー押下ハンドラー
  const handleKeyDown = (e: any) => {
    // Tabキーで予測適用、Enterキーは改行(Shift+Enterの場合のみ予測採用)
    if ((e.key === 'Tab' || (e.key === 'Enter' && e.shiftKey)) && prediction && !isIMEComposing) {
      e.preventDefault();
      // 予測テキストを挿入
      let newContent = content;
      
      // 英語入力時、末尾がスペースでない場合はスペースを追加
      const isEnglishInput = /[a-zA-Z]$/.test(content); // 最後の文字が英字かどうか
      const endsWithSpace = content.endsWith(' ');
      
      if (isEnglishInput && !endsWithSpace) {
        newContent = content + ' '; // スペースを追加
      }
      
      newContent = newContent + prediction;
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
        
        // カーソル位置を更新
        trackCursorPosition();
      }
      return;
    }
    
    // 上下左右キーでのカーソル移動を追跡
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
      // 非同期で実行しないとSelectionの更新が反映されない
      setTimeout(() => {
        trackCursorPosition();
      }, 0);
    }
  };

  // クリックハンドラーでカーソル位置を追跡
  const handleClick = () => {
    trackCursorPosition();
  };

  // IME 入力検出ハンドラー
  const handleCompositionStart = () => setIsIMEComposing(true);
  const handleCompositionEnd = (e: any) => {
    predictionAcceptedRef.current = false; // ユーザー入力(確定)があったらフラグをリセット
    setIsIMEComposing(false);
    // IME入力完了後、最終的なテキストでコンテンツを更新 (DOM -> State)
    setContent(e.currentTarget.innerText);
    
    // カーソル位置を追跡
    trackCursorPosition();
  };

  // スクロール時にオーバーレイも同期させる
  const handleScroll = () => {
    // 予測オーバーレイを強制的に再レンダリングさせるため、
    // ステートを更新せず直接DOMを操作
    const overlay = document.querySelector('.prediction-overlay');
    if (overlay && editorRef.current) {
      (overlay as HTMLElement).style.top = `${editorRef.current.scrollTop}px`;
    }
  };

  // スクロールイベントの登録と解除
  useEffect(() => {
    const editor = editorRef.current;
    if (editor) {
      editor.addEventListener('scroll', handleScroll);
    }
    
    return () => {
      if (editor) {
        editor.removeEventListener('scroll', handleScroll);
      }
    };
  }, []);

  // エディタの内容変更を監視し、予測オーバーレイの位置を調整
  useEffect(() => {
    if (!editorRef.current) return;
    
    // MutationObserverを設定してDOM変更を監視
    const observer = new MutationObserver(() => {
      // 予測オーバーレイを更新
      const overlay = document.querySelector('.prediction-overlay');
      if (overlay && prediction && !isIMEComposing) {
        // 強制的に再レンダリング
        forceUpdate();
      }
    });
    
    // 監視設定
    observer.observe(editorRef.current, {
      childList: true,
      subtree: true,
      characterData: true
    });
    
    return () => {
      observer.disconnect();
    };
  }, [prediction, isIMEComposing]);
  
  // 強制再レンダリング用
  const forceUpdateRef = useRef(0);
  const forceUpdate = () => {
    forceUpdateRef.current = forceUpdateRef.current + 1;
    // ステートを更新して再レンダリングを強制
    setContent(prev => prev);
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

  // 温度値を変更するハンドラー
  const handleTemperatureChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = parseFloat(e.target.value);
    setTemperature(value);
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
          line-height: 1.5;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
          overflow: auto;
          max-height: 50vh;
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
          overflow: hidden;
          line-height: 1.5;
          z-index: 10;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
          box-sizing: border-box;
        }
        .invisible-content {
          visibility: hidden;
          white-space: pre-wrap;
          word-break: break-word;
          line-height: 1.5;
          display: inline;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
          min-width: 1px; /* 空の場合にも最小幅を確保 */
        }
        .prediction-container {
          display: inline;
          position: relative;
          white-space: pre-wrap;
          word-break: break-word;
        }
        .settings-panel {
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          border-radius: 0.5rem;
          padding: 1rem;
          margin-bottom: 1rem;
        }
        .temperature-slider {
          width: 100%;
          margin: 0.5rem 0;
        }
        .temperature-value {
          font-size: 0.875rem;
          font-weight: 500;
          display: inline-block;
          width: 3rem;
          text-align: center;
        }
        .help-toast {
          position: absolute;
          bottom: 0.5rem;
          right: 0.5rem;
          background-color: rgba(255, 255, 255, 0.9);
          padding: 0.25rem 0.5rem;
          border-radius: 0.25rem;
          box-shadow: 0 1px 3px rgba(0,0,0,0.1);
          font-size: 0.75rem;
          color: #4b5563;
          z-index: 30;
        }
        kbd {
          background-color: #f1f5f9;
          border-radius: 0.25rem;
          padding: 0.125rem 0.25rem;
          font-size: 0.7rem;
          border: 1px solid #cbd5e1;
        }
      `}</style>

      <div className="flex justify-between items-center mb-4">
        <h2 className="text-xl font-semibold">AIPredict エディタ</h2>
        <div className="flex items-center gap-4">
          <div className="flex items-center">
            <div className={`w-3 h-3 rounded-full mr-2 ${isLoading ? 'bg-yellow-400' : 'bg-green-500'}`}></div>
            <span className="text-sm">{isLoading ? '予測中...' : '準備完了'}</span>
          </div>
          <button 
            onClick={() => setShowSettings(!showSettings)} 
            className="text-sm bg-gray-100 hover:bg-gray-200 px-2 py-1 rounded"
          >
            ⚙️ 設定
          </button>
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
      
      {showSettings && (
        <div className="settings-panel mb-4">
          <h3 className="text-sm font-semibold mb-2">AIモデル設定</h3>
          
          <div className="mb-3">
            <label className="block text-sm mb-1">モデル:</label>
            <select 
              value={modelName} 
              onChange={(e) => setModelName(e.target.value)}
              className="w-full p-2 border rounded"
            >
              {aiConfig.availableModels.map(model => (
                <option key={model.name} value={model.name}>
                  {model.displayName} - {model.description}
                </option>
              ))}
            </select>
          </div>
          
          <div className="mb-2">
            <label className="block text-sm mb-1">
              Temperature (多様性): <span className="temperature-value">{temperature.toFixed(1)}</span>
            </label>
            <input 
              type="range" 
              min="0" 
              max="1" 
              step="0.1"
              value={temperature}
              onChange={handleTemperatureChange}
              className="temperature-slider"
            />
            <div className="flex justify-between text-xs text-gray-500">
              <span>精確 (0.0)</span>
              <span>バランス (0.5)</span>
              <span>創造的 (1.0)</span>
            </div>
          </div>
          
          <div className="mt-3 pt-2 border-t text-xs text-gray-500">
            <p>現在のモデル: <strong>{currentModelConfig.displayName}</strong></p>
            <p>入力トークン単価: ${currentModelConfig.inputTokenPrice}/百万トークン</p>
            <p>出力トークン単価: ${currentModelConfig.outputTokenPrice}/百万トークン</p>
          </div>
        </div>
      )}

      <div className={`${showPreview && markdown ? 'flex gap-4' : ''}`}>
        <div className={`relative mb-4 ${showPreview && markdown ? 'w-1/2' : 'w-full'}`}>
          <div
            ref={editorRef}
            className="editor"
            contentEditable
            suppressContentEditableWarning
            onInput={handleInput}
            onKeyDown={handleKeyDown}
            onClick={handleClick}
            onCompositionStart={handleCompositionStart}
            onCompositionEnd={handleCompositionEnd}
          />
          {prediction && !isIMEComposing && (
            <div className="prediction-overlay" style={{ 
              top: `${editorRef.current?.scrollTop || 0}px`,
              maxHeight: `${editorRef.current?.clientHeight || 0}px`,
              overflow: 'hidden'
            }}>
              <div className="invisible-content">{content}</div>
              <span className="prediction-container">
                <span className="prediction-text">{prediction}</span>
              </span>
            </div>
          )}
          {prediction && !isIMEComposing && (
            <div className="help-toast">
              <span><kbd>Tab</kbd>キーで予測を採用 / <kbd>Shift</kbd>+<kbd>Enter</kbd>でも採用可能</span>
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
        <div>
          {content && (
            <span className="text-xs text-gray-500">
              文字数: {content.length} 文字
            </span>
          )}
        </div>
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
            <div>🔎 <strong>トークン使用量（直近）- {currentModelConfig.displayName}</strong></div>
            <div>
              入力: {usage.prompt_tokens} トークン <span style={{fontSize:'11px',color:'#888'}}>（{toJPY(usage.prompt_tokens * inputTokenPrice)} / {toUSD(usage.prompt_tokens * inputTokenPrice)}）</span><br />
              出力: {usage.completion_tokens} トークン <span style={{fontSize:'11px',color:'#888'}}>（{toJPY(usage.completion_tokens * outputTokenPrice)} / {toUSD(usage.completion_tokens * outputTokenPrice)}）</span><br />
              合計: {usage.total_tokens} トークン <span style={{fontSize:'11px',color:'#888'}}>（{toJPY(usage.prompt_tokens * inputTokenPrice + usage.completion_tokens * outputTokenPrice)} / {toUSD(usage.prompt_tokens * inputTokenPrice + usage.completion_tokens * outputTokenPrice)}）</span>
            </div>
          </div>
        )}
        {usageLog.length > 0 && (
          <div className="mt-2 p-2 bg-gray-50 dark:bg-gray-800 rounded border text-xs">
            <div style={{display:'flex',alignItems:'center',cursor:'pointer'}} onClick={()=>setShowUsageTotal(v=>!v)}>
              <span style={{fontWeight:'bold',marginRight:8}}>{showUsageTotal ? '▼' : '▶'}</span>🔎 <strong>トークン使用量（積算）</strong>
            </div>
            {showUsageTotal && (
              <>
                <div style={{margin:'8px 0'}}>
                  合計: 入力 {usageTotal.prompt} トークン / 出力 {usageTotal.completion} トークン / 合計 {usageTotal.total} トークン
                  <div style={{fontSize:'12px',color:'#666',marginTop:'4px'}}>
                    <strong>総料金: </strong>
                    {(() => {
                      // 全ログのトークン料金を合計
                      let totalJPY = 0;
                      usageLog.forEach(u => {
                        const modelConfig = getModelConfig(u.modelName);
                        const inputPrice = modelConfig.inputTokenPrice / 1_000_000; // 百万トークンあたりの価格を1トークンあたりに変換
                        const outputPrice = modelConfig.outputTokenPrice / 1_000_000;
                        totalJPY += u.prompt_tokens * inputPrice * USD_TO_JPY; // 入力トークン料金
                        totalJPY += u.completion_tokens * outputPrice * USD_TO_JPY; // 出力トークン料金
                      });
                      return `¥${totalJPY.toFixed(4)}`;
                    })()}
                  </div>
                </div>
                <div className="mt-2">
                  {usageLog.map((u, i) => {
                    const modelConfig = getModelConfig(u.modelName);
                    const inputPrice = modelConfig.inputTokenPrice / 1_000_000;
                    const outputPrice = modelConfig.outputTokenPrice / 1_000_000;
                    return (
                      <div key={i} style={{marginBottom: 8}}>
                        <div>
                          #{i+1} {modelConfig.displayName} - 入力: {u.prompt_tokens} / 出力: {u.completion_tokens} / 合計: {u.total_tokens}
                          <span style={{marginLeft:8,fontSize:'11px',color:'#888'}}>
                            （{toJPY(u.prompt_tokens * inputPrice + u.completion_tokens * outputPrice)}）
                          </span>
                          <button style={{marginLeft:8,fontSize:'11px',color:'#0070f3'}} onClick={()=>setShowDetailIndex(showDetailIndex===i?null:i)}>
                            {showDetailIndex===i ? '▲ 送信テキスト非表示' : '▼ 送信テキスト表示'}
                          </button>
                        </div>
                        {showDetailIndex===i && (
                          <div style={{color:'#888', fontSize:'11px', wordBreak:'break-all',marginTop:2}}>{u.prompt}</div>
                        )}
                      </div>
                    );
                  })}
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