export interface AIConfig {
  modelName: string; // 使用するAIモデルの名前 (例: 'gemini-1.5-flash')
  promptTemplate: string; // AIに渡すプロンプトのテンプレート
  temperature: number; // 生成のランダム性を制御 (0に近いほど決定的、1に近いほど多様)
  maxTokens: number; // 生成する最大トークン数
}

const aiConfig: AIConfig = {
  // TODO: 適切なモデル名を設定してください
  modelName: process.env.NEXT_PUBLIC_AI_MODEL_NAME || 'default-model', 
  
  // TODO: アプリケーションに合わせたプロンプトテンプレートを調整してください
  promptTemplate: `以下のテキストの自然な続きを生成してください。続きは1文程度で、簡潔に。

テキスト:
{text}

続き:`, 
  
  // TODO: 最適なtemperature値を試してください (例: 0.5 ~ 0.8)
  temperature: parseFloat(process.env.NEXT_PUBLIC_AI_TEMPERATURE || '0.7'), 
  
  // TODO: 適切な最大トークン数を試してください (例: 50 ~ 150)
  maxTokens: parseInt(process.env.NEXT_PUBLIC_AI_MAX_TOKENS || '100', 10),
};

export default aiConfig; 