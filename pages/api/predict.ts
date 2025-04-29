import type { NextApiRequest, NextApiResponse } from 'next';
import OpenAI from 'openai';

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
      model: "gpt-3.5-turbo",
      messages: [
        {
          "role": "system",
          "content": "あなたは文章予測AIアシスタントです。ユーザーが入力した日本語の文章の続きを、自然な形で1-2センテンス予測してください。予測は具体的かつ自然な日本語で、入力の文脈を踏まえたものにしてください。余計な説明は不要です。文章の続きのみを出力してください。"
        },
        {
          "role": "user",
          "content": `次の文章の続きを予測してください: ${text}`
        }
      ],
      temperature: 0.7,
      max_tokens: 100,
      top_p: 1,
    });

    const prediction = completion.choices[0]?.message.content?.trim() || '';
    res.status(200).json({ prediction });
  } catch (error) {
    console.error('OpenAI API error:', error);
    res.status(500).json({ prediction: '', error: '予測生成中にエラーが発生しました' });
  }
} 