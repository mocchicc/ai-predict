import type { NextApiRequest, NextApiResponse } from 'next';
import OpenAI from 'openai';
// 設定ファイルをインポート
import aiConfig from '../../src/config/ai'; 

type Data = {
  prediction: string;
  error?: string;
};

// OpenAI APIクライアントの初期化
// 注：実際の実装では、環境変数からAPIキーを取得するべきです
const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<Data>
) {
  if (req.method !== 'POST') {
    return res.status(405).json({ prediction: '', error: 'Method not allowed' });
  }

  const { text } = req.body;

  if (!text || typeof text !== 'string') {
    return res.status(400).json({ prediction: '', error: 'Text is required' });
  }

  try {
    // 予測リクエストを送信
    const completion = await openai.chat.completions.create({
      // 設定ファイルからモデル名を使用
      model: aiConfig.modelName,
      messages: [
        {
          "role": "system",
          // 設定ファイルからプロンプトテンプレートを使用 (プロンプトテンプレート自体に役割指示を含めるのが良い)
          "content": aiConfig.promptTemplate.replace('{text}', '') // システムプロンプト部分 (textは空で渡す)
        },
        {
          "role": "user",
          // ユーザーの入力をプロンプトテンプレートに埋め込む
          "content": text // テンプレート側で {text} を使う前提の場合、ユーザー入力のみ渡す
          // もしテンプレートが `{text}` を含まず、単にユーザー入力を渡す形式なら下記:
          // "content": aiConfig.promptTemplate.replace('{text}', text)
        }
      ],
      // 設定ファイルからtemperatureを使用
      temperature: aiConfig.temperature,
      // 設定ファイルからmaxTokensを使用
      max_tokens: aiConfig.maxTokens,
      top_p: 1,
    });

    const prediction = completion.choices[0]?.message.content?.trim() || '';
    res.status(200).json({ prediction });
  } catch (error) {
    console.error('OpenAI API error:', error);
    res.status(500).json({ prediction: '', error: '予測生成中にエラーが発生しました' });
  }
} 