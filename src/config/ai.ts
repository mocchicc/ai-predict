// モデル情報とトークン料金を含む設定
export interface AIModelConfig {
  name: string;          // モデル名称（API呼び出し用）
  displayName: string;   // 表示名
  inputTokenPrice: number; // 入力トークン価格 (百万トークンあたりのUSD)
  outputTokenPrice: number; // 出力トークン価格 (百万トークンあたりのUSD)
  apiType: 'openai' | 'anthropic'; // API提供元
  contextWindow: number; // コンテキストウィンドウサイズ
  description?: string;  // モデルの説明
}

export interface AIConfig {
  modelName: string; // 使用するAIモデルの名前
  promptTemplate: string; // AIに渡すプロンプトのテンプレート
  temperature: number; // 生成のランダム性を制御 (0に近いほど決定的、1に近いほど多様)
  maxTokens: number; // 生成する最大トークン数
  usdToJpy: number; // USDからJPYへの換算レート
  availableModels: AIModelConfig[]; // 利用可能なモデルリスト
}

// 利用可能なモデルの定義
const availableModels: AIModelConfig[] = [
  {
    name: 'gpt-4o',
    displayName: 'GPT-4o',
    inputTokenPrice: 2.5,
    outputTokenPrice: 10.00,
    apiType: 'openai',
    contextWindow: 128000,
    description: '高性能な最新モデル'
  },
  {
    name: 'gpt-4.1-mini',
    displayName: 'gpt-4.1-mini',
    inputTokenPrice: 0.4,
    outputTokenPrice: 1.6,
    apiType: 'openai',
    contextWindow: 1047576,
    description: '高性能な大規模モデル'
  }
//  {
//    name: 'claude-3-haiku',
//    displayName: 'Claude 3 Haiku',
//    inputTokenPrice: 0.25,
//    outputTokenPrice: 1.25,
//    apiType: 'anthropic',
//    contextWindow: 200000,
//   description: '高速で経済的なAnthropicモデル'
//  },
//  {
//    name: 'claude-3-sonnet',
//    displayName: 'Claude 3 Sonnet',
//    inputTokenPrice: 3.00,
//    outputTokenPrice: 15.00,
//    apiType: 'anthropic',
//    contextWindow: 200000,
//    description: '高性能なAnthropicモデル'
//    }
];

// 選択されたモデルの情報を取得する関数
export const getModelConfig = (modelName: string): AIModelConfig => {
  const model = availableModels.find(m => m.name === modelName);
  if (!model) {
    // デフォルトモデルを返す
    return availableModels[0];
  }
  return model;
};

// 設定オブジェクト
const aiConfig: AIConfig = {
  // デフォルトモデル名
  modelName: process.env.AI_MODEL_NAME || 'gpt-4.1-mini', //人間以外は変更しないこと
  
  // プロンプトテンプレート
  promptTemplate: `以下のテキスト（特に最後の文や段落）の直接的な続きを生成してください。
文脈を適切に理解し、直前の内容と自然につながる短い文（1文）を生成してください。

テキスト:
{text}

続き:`, 
  
  // デフォルト温度設定
  temperature: parseFloat(process.env.AI_TEMPERATURE || '0.7'), 
  
  // デフォルトトークン数
  maxTokens: parseInt(process.env.AI_MAX_TOKENS || '70', 10),

  // USD/JPY為替レート
  usdToJpy: 150,
  
  // 利用可能なモデル一覧
  availableModels: availableModels,
};

export default aiConfig; 