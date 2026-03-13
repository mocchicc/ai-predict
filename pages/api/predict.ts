import type { NextApiRequest, NextApiResponse } from 'next';
import OpenAI from 'openai';
import { Anthropic } from '@anthropic-ai/sdk';
// 設定ファイルをインポート
import aiConfig, { getModelConfig } from '../../src/config/ai'; 

type Data = {
  prediction: string;
  error?: string;
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
};

// OpenAI APIクライアントの初期化
// 注：実際の実装では、環境変数からAPIキーを取得するべきです
const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

// Anthropic APIクライアントの初期化
const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY || '',
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<Data>
) {
  if (req.method !== 'POST') {
    return res.status(405).json({ prediction: '', error: 'Method not allowed' });
  }

  const { text, modelName, temperature } = req.body;

  if (!text || typeof text !== 'string') {
    return res.status(400).json({ prediction: '', error: 'Text is required' });
  }

  // 使用するモデル名とパラメータを設定
  const model = modelName || aiConfig.modelName;
  const temp = temperature !== undefined ? temperature : aiConfig.temperature;
  const maxTokens = aiConfig.maxTokens;
  
  // モデルの設定を取得
  const modelConfig = getModelConfig(model);

  try {
    let prediction = '';
    let usage = undefined;

    // モデルのAPIタイプに応じて処理を分岐
    if (modelConfig.apiType === 'openai') {
      // OpenAI APIを使用
      const completion = await openai.chat.completions.create({
        model: model,
        messages: [
          {
            "role": "user",
            "content": aiConfig.promptTemplate.replace('{text}', text)
          }
        ],
        temperature: temp,
        max_tokens: maxTokens,
        top_p: 1,
      });

      prediction = completion.choices[0]?.message.content?.trim() || '';
      // usage情報を取得
      usage = completion.usage ? {
        prompt_tokens: completion.usage.prompt_tokens,
        completion_tokens: completion.usage.completion_tokens,
        total_tokens: completion.usage.prompt_tokens + completion.usage.completion_tokens
      } : undefined;
      
    } else if (modelConfig.apiType === 'anthropic') {
      // Anthropic APIを使用
      const prompt = aiConfig.promptTemplate.replace('{text}', text);
      
      const completion = await anthropic.messages.create({
        model: model,
        max_tokens: maxTokens,
        temperature: temp,
        messages: [
          {
            role: 'user',
            content: prompt
          }
        ]
      });

      const firstBlock = completion.content[0];
      prediction = (firstBlock && 'text' in firstBlock ? firstBlock.text : '').trim();
      // Anthropic APIからのusage情報を抽出
      usage = {
        prompt_tokens: completion.usage?.input_tokens || 0,
        completion_tokens: completion.usage?.output_tokens || 0,
        total_tokens: (completion.usage?.input_tokens || 0) + (completion.usage?.output_tokens || 0)
      };
    }

    res.status(200).json({ prediction, usage });
  } catch (error) {
    console.error('AI API error:', error);
    res.status(500).json({ prediction: '', error: '予測生成中にエラーが発生しました' });
  }
} 