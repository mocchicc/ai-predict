import React, { useState, useEffect, useRef } from 'react';

interface PredictiveEditorProps {
  initialContent?: string;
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

export function PredictiveEditor({ initialContent = '' }: PredictiveEditorProps) {
  const [content, setContent] = useState(initialContent);
  const [prediction, setPrediction] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isIMEComposing, setIsIMEComposing] = useState(false);
  const editorRef = useRef<HTMLDivElement>(null);
  const [markdown, setMarkdown] = useState(false);

  // 予測テキスト取得関数
  const getPrediction = async (text: string) => {
    if (text.trim() === '' || isIMEComposing) return;

    try {
      setIsLoading(true);
      
      // APIコールを遅延させてスロットリングする
      const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
      await delay(300); // 300ms間隔でAPIを呼び出す

      const predictionText = await fetchPrediction(text);
      setPrediction(predictionText);
    } catch (error) {
      console.error('Prediction error:', error);
    } finally {
      setIsLoading(false);
    }
  };

  // 内容が変更されたときに予測を取得
  useEffect(() => {
    const timer = setTimeout(() => {
      if (content && !isIMEComposing) {
        getPrediction(content);
      } else {
        setPrediction('');
      }
    }, 500); // デバウンス処理

    return () => clearTimeout(timer);
  }, [content, isIMEComposing]);

  // テキスト入力ハンドラー
  const handleInput = (e: React.FormEvent<HTMLDivElement>) => {
    if (!isIMEComposing) {
      setContent(e.currentTarget.innerText);
    }
  };

  // キー押下ハンドラー
  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if ((e.key === 'Tab' || e.key === 'Enter') && prediction && !isIMEComposing) {
      e.preventDefault();
      setContent(content + prediction);
      setPrediction('');
      
      // カーソルを末尾に移動
      if (editorRef.current) {
        const range = document.createRange();
        const sel = window.getSelection();
        range.selectNodeContents(editorRef.current);
        range.collapse(false);
        sel?.removeAllRanges();
        sel?.addRange(range);
      }
    }
  };

  // IME 入力検出ハンドラー
  const handleCompositionStart = () => setIsIMEComposing(true);
  const handleCompositionEnd = (e: React.CompositionEvent) => {
    setIsIMEComposing(false);
    setContent(e.currentTarget.innerText);
  };

  return (
    <div className="editor-container">
      <div className="flex justify-between items-center mb-4">
        <h2 className="text-xl font-semibold">AIPredict エディタ</h2>
        <div className="flex items-center gap-4">
          <div className="flex items-center">
            <div className={`w-3 h-3 rounded-full mr-2 ${isLoading ? 'bg-yellow-400' : 'bg-green-500'}`}></div>
            <span className="text-sm">{isLoading ? '予測中...' : '準備完了'}</span>
          </div>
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
        </div>
      </div>

      <div className="relative mb-4">
        <div
          ref={editorRef}
          className="editor"
          contentEditable
          suppressContentEditableWarning
          onInput={handleInput}
          onKeyDown={handleKeyDown}
          onCompositionStart={handleCompositionStart}
          onCompositionEnd={handleCompositionEnd}
        ></div>
        {prediction && !isIMEComposing && (
          <div className="absolute bottom-4 left-4 text-sm text-gray-500">
            <span>Tab/Enterキーで "{prediction}" を入力</span>
          </div>
        )}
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